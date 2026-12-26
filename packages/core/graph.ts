import { z } from "zod";
import { type Inventory, lookup, type Request, type Result } from "../shared";
export const topology = z.object({
	nodes: z.array(
		z.object({
			id: z.string(),
			label: z.string(),
			kind: z.enum(["container", "network", "host"]),
		}),
	),
	edges: z.array(
		z.object({
			id: z.string(),
			source: z.string(),
			target: z.string(),
			kind: z.enum([
				"membership",
				"dependency",
				"success",
				"failed",
				"publish",
			]),
			label: z.string(),
		}),
	),
});
export function graph(
	i: Inventory,
	r?: Request,
	results: Result[] = [],
	host = false,
) {
	const nodes = [
		...i.networks.map((n) => ({
			id: `n:${n.id}`,
			label: n.name,
			kind: "network",
		})),
		...i.containers.map((c) => ({
			id: `c:${c.id}`,
			label: c.name,
			kind: "container",
		})),
	];
	if (host) nodes.push({ id: "host", label: "Host", kind: "host" });
	const edges = new Map<string, z.infer<typeof topology>["edges"][number]>();
	function add(
		source: string,
		target: string,
		kind: z.infer<typeof topology>["edges"][number]["kind"],
		label = "",
	) {
		const id = [source, target, kind, label].join("/");
		edges.set(id, { id, source, target, kind, label });
	}
	for (const c of i.containers) {
		const id = `c:${c.id}`;
		for (const m of c.memberships) {
			const n = i.networks.find((n) => n.name === m.network);
			if (n) add(id, `n:${n.id}`, "membership");
		}
		for (const dep of c.dependencies)
			for (const d of i.containers.filter(
				(d) => d.project === c.project && (d.service ?? d.name) === dep,
			))
				add(id, `c:${d.id}`, "dependency");
		if (host)
			for (const p of c.ports)
				if (p.published)
					add("host", id, "publish", `${p.published}→${p.target}`);
	}
	if (r) {
		const a = lookup(i, r.source),
			b = lookup(i, r.destination);
		if (a && b)
			for (const p of results)
				if (p.status === "success" || p.status === "failed")
					add(
						`c:${a.id}`,
						`c:${b.id}`,
						p.status,
						p.protocol === "tcp" ? `TCP ${r.port}` : "DNS",
					);
	}
	const sort = (a: { id: string }, b: { id: string }) =>
		a.id.localeCompare(b.id, "en");
	return topology.parse({
		nodes: nodes.sort(sort),
		edges: [...edges.values()].sort(sort),
	});
}
