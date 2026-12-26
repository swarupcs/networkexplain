import { parse } from "yaml";
import { z } from "zod";
import { evaluate } from "../core";
import { InputError, inventory, name, request } from "../shared";

const dict = z.record(name, z.unknown());
const links = z.union([name.array(), dict]).optional();
const service = z.object({
	network_mode: z.string().optional(),
	networks: links,
	depends_on: links,
	healthcheck: z.object({ disable: z.boolean().optional() }).optional(),
	ports: z.unknown().array().default([]),
	expose: z.unknown().array().default([]),
});
const schema = z.object({
	services: z.record(name, service),
	networks: dict.default({}),
	"x-networkexplain": z
		.array(z.object({ source: name, destination: name, port: z.number() }))
		.max(32)
		.default([]),
});
const network = z.object({
	driver: z.string().optional(),
	external: z.boolean().default(false),
	internal: z.boolean().default(false),
	name: z.string().optional(),
	ipam: z
		.object({
			config: z
				.array(
					z.object({
						subnet: z.string().optional(),
						gateway: z.string().optional(),
					}),
				)
				.optional(),
		})
		.optional(),
});
const keys = (v: z.infer<typeof links>) =>
	Array.isArray(v) ? v : Object.keys(v ?? {});
function portOf(value: unknown, expose: boolean) {
	if (typeof value === "object") {
		const p = z
			.object({
				target: z.coerce.number(),
				published: z.coerce.number().optional(),
				protocol: z.string().optional(),
			})
			.parse(value);
		return p;
	}
	const [spec, protocol] = String(value).split("/");
	const parts = spec.split(":");
	const target = Number(parts.pop());
	return {
		target,
		protocol,
		published: !expose && parts.length ? Number(parts.pop()) : undefined,
	};
}
export function analyze(
	text: string,
	env: Record<string, string | undefined> = {},
) {
	try {
		if (text.length > 524288) throw Error();
		const doc = schema.parse(
			parse(text, { maxAliasCount: 50, merge: true, logLevel: "error" }),
		);
		if (
			Object.keys(doc.services).length > 256 ||
			Object.keys(doc.networks).length > 128
		)
			throw Error();
		if (!Object.keys(doc.services).length) throw Error();
		const warnings: string[] = [];
		function expand(v: string, path: string) {
			return v.replace(
				/\$\{([\w]+)(?::-([^}]*))?\}|\$(\w+)/g,
				(_, key, fallback, simple) => {
					const k = key ?? simple;
					const val = Object.hasOwn(env, k) ? env[k] : undefined;
					if (val) return val;
					if (fallback !== undefined) return fallback;
					warnings.push(`${path}: unresolved interpolation`);
					return "UNRESOLVED";
				},
			);
		}
		const nets = new Map<string, string>();
		const networks = Object.entries(doc.networks).map(([id, raw]) => {
			const n = network.parse(raw ?? {});
			if (
				n.external &&
				Object.keys(raw as object).some(
					(k) => !["external", "name"].includes(k),
				)
			)
				warnings.push(`networks.${id}: invalid external options`);
			const label = expand(n.name ?? id, `networks.${id}`);
			nets.set(id, label);
			const config = n.ipam?.config ?? [];
			return {
				id,
				name: label,
				driver: n.driver ?? (n.external ? "external" : "bridge"),
				internal: n.internal,
				external: n.external,
				subnets: config.flatMap((c) => (c.subnet ? [c.subnet] : [])),
				gateways: config.flatMap((c) => (c.gateway ? [c.gateway] : [])),
			};
		});
		const containers = Object.entries(doc.services).map(([id, s]) => {
			const path = `services.${id}`;
			const mode = expand(s.network_mode ?? "", `${path}.network_mode`);
			if (mode && s.networks)
				warnings.push(`${path}: network_mode conflicts with networks`);
			if (mode === "host" && s.ports.length)
				warnings.push(`${path}: host mode conflicts with published ports`);
			if (mode && !/^(none|host|bridge|service:.+|container:.+)$/.test(mode))
				warnings.push(`${path}: unsupported network_mode`);
			const memberships = (
				mode === "bridge"
					? ["bridge"]
					: mode
						? []
						: keys(s.networks).length
							? keys(s.networks)
							: ["default"]
			).map((k) => {
				if (!nets.has(k)) {
					if (k !== "default" && mode !== "bridge")
						warnings.push(`${path}.networks.${k}: undefined network`);
					nets.set(k, k);
					networks.push({
						id: k,
						name: k,
						driver: "bridge",
						internal: false,
						external: false,
						subnets: [],
						gateways: [],
					});
				}
				const options = Array.isArray(s.networks) ? null : s.networks?.[k];
				const aliases = z
					.object({ aliases: z.string().array().default([]) })
					.parse(options ?? {}).aliases;
				return {
					network: nets.get(k),
					aliases: [
						id,
						...aliases.map((a) => expand(a, `${path}.networks.${k}.aliases`)),
					],
				};
			});
			const dependencies = keys(s.depends_on);
			for (const dep of dependencies)
				if (!Object.hasOwn(doc.services, dep))
					warnings.push(`${path}.depends_on.${dep}: undefined service`);
			const ports = [...s.ports, ...s.expose].flatMap((v, j) => {
				const location =
					path + (j < s.ports.length ? ".ports." : ".expose.") + j;
				const before = warnings.length;
				const substitute = (x: unknown) =>
					typeof x === "string" ? expand(x, location) : x;
				const raw =
					v && typeof v === "object" && "target" in v
						? {
								...v,
								target: substitute(v.target),
								published:
									"published" in v ? substitute(v.published) : undefined,
							}
						: substitute(v);
				if (warnings.length !== before) return [];
				return [portOf(raw, j >= s.ports.length)];
			});
			return {
				id,
				name: id,
				service: id,
				mode,
				state: "configured",
				health: s.healthcheck
					? s.healthcheck.disable
						? "disabled"
						: "configured"
					: "unknown",
				memberships,
				dependencies,
				ports,
			};
		});
		for (const c of containers)
			if (c.mode.startsWith("service:")) {
				const peer = containers.find((p) => p.id === c.mode.slice(8));
				if (peer) c.memberships = peer.memberships;
				else warnings.push(`services.${c.id}.network_mode: undefined service`);
			}
		const i = inventory.parse({
			mode: "static",
			containers,
			networks,
			warnings,
		});
		const findings = evaluate({ inventory: i });
		for (const spec of doc["x-networkexplain"]) {
			if (!i.containers.some((c) => c.name === spec.source)) throw Error();
			findings.push(
				...evaluate({ inventory: i, request: request.parse(spec) }),
			);
		}
		return {
			...i,
			findings: [...new Map(findings.map((f) => [f.id, f])).values()],
		};
	} catch {
		throw new InputError(
			"Invalid Compose document. Check services, networks, aliases and port mappings.",
		);
	}
}
