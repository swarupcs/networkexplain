import ip from "ipaddr.js";
import {
	type Container,
	type Finding,
	type Inventory,
	lookup,
	type Request,
	type Result,
} from "../shared";

export interface Context {
	inventory: Inventory;
	request?: Request;
	results?: Result[];
}
type Evidence = { resources: string[]; detail: string; command?: string };
export interface Collector {
	(ctx: Context): Evidence[];
}
export interface DiagnosticRule {
	id: string;
	title: string;
	explanation: string;
	limitations: string;
	evaluate(ctx: Context): Finding[];
}
function rule(
	id: string,
	title: string,
	explanation: string,
	fix: string,
	limitations: string,
	collect: Collector,
	confidence: Finding["confidence"] = "medium",
	severity: Finding["severity"] = "warning",
): DiagnosticRule {
	return {
		id,
		title,
		explanation,
		limitations,
		evaluate(ctx) {
			return collect(ctx).map(({ resources, detail, command }) => ({
				id: [id, ...resources, detail].join("/"),
				ruleId: id,
				title,
				explanation,
				confidence,
				severity,
				limitations,
				affectedResources: resources,
				evidence: [detail],
				recommendations: [fix],
				command,
			}));
		},
	};
}
const state =
	(test: (c: Container) => boolean): Collector =>
	({ inventory: i }) =>
		i.containers.filter(test).map((c) => ({
			resources: [c.name],
			detail: `${c.name} • ${c.state} / ${c.health}`,
			command: `networkexplain inspect ${c.name}`,
		}));
function pairs({ inventory: i, request: r }: Context) {
	if (r) {
		const a = lookup(i, r.source),
			b = lookup(i, r.destination);
		return a && b ? [[a, b]] : [];
	}
	return i.containers.flatMap((a) =>
		i.containers
			.filter(
				(b) =>
					a.dependencies.includes(b.service ?? b.name) &&
					a.project === b.project,
			)
			.map((b) => [a, b]),
	);
}
const shared = (a: Container, b: Container) =>
	a.memberships.filter((m) =>
		b.memberships.some((n) => n.network === m.network),
	);
const nets = (a: Container) =>
	a.memberships.map((m) => m.network).join(", ") || a.mode || "none";
const isolated: Collector = (ctx) =>
	pairs(ctx)
		.filter(
			([a, b]) =>
				a !== b &&
				!shared(a, b).length &&
				![a, b].some((c) => /^(host|container:|service:)/.test(c.mode)),
		)
		.map(([a, b]) => ({
			resources: [a.name, b.name],
			detail: `${a.name} (${nets(a)}) → ${b.name} (${nets(b)})`,
			command: `networkexplain inspect ${b.name}`,
		}));
const probe =
	(detail: string): Collector =>
	({ results, request: r }) =>
		r && results?.some((p) => p.status === "failed" && p.detail === detail)
			? [
					{
						resources: [r.source, r.destination],
						detail:
							r.destination +
							(detail === "dns-error" ? "" : `:${r.port}`) +
							" • " +
							detail,
					},
				]
			: [];
const ports =
	(published: boolean): Collector =>
	(ctx) =>
		pairs(ctx).flatMap(([a, b]) => {
			const tcp = b.ports.filter((p) => p.protocol === "tcp");
			const port = ctx.request?.port;
			if (
				!port ||
				ctx.request?.protocol !== "tcp" ||
				!tcp.length ||
				tcp.some((p) => p.target === port) ||
				tcp.some((p) => p.published === port) !== published
			)
				return [];
			return [
				{
					resources: [a.name, b.name],
					detail:
						"Requested " +
						port +
						", declared TCP targets " +
						tcp
							.map(
								(p) => p.target + (p.published ? ` (host ${p.published})` : ""),
							)
							.join(", "),
				},
			];
		});
function overlaps(x: string, y: string) {
	try {
		const [a, m] = ip.parseCIDR(x),
			[b, n] = ip.parseCIDR(y);
		return a.kind() === b.kind() && a.match(b, Math.min(m, n));
	} catch {
		return false;
	}
}
export const rules: DiagnosticRule[] = [
	rule(
		"CTR-001",
		"Container stopped",
		"The container cannot accept new connections in its current state.",
		"Check logs and intended lifecycle.",
		"One-shot jobs may have finished normally.",
		state((c) => ["created", "exited", "dead", "paused"].includes(c.state)),
		"high",
		"critical",
	),
	rule(
		"CTR-002",
		"Unhealthy container",
		"Docker reports a failing health check.",
		"Inspect the health check and application logs.",
		"Health checks can fail independently of networking.",
		state((c) => c.health === "unhealthy"),
		"high",
		"critical",
	),
	rule(
		"CTR-003",
		"Container restarting",
		"Repeated starts can interrupt connections.",
		"Review startup logs and restart policy.",
		"The underlying reason is unknown.",
		state((c) => c.state === "restarting"),
		"high",
	),
	rule(
		"NET-001",
		"No shared network",
		"Direct service discovery may fail across separate networks.",
		"Attach both services to an appropriate shared network.",
		"Published ports or other routes may work.",
		(ctx) => (ctx.inventory.mode === "static" ? [] : isolated(ctx)),
		"high",
	),
	rule(
		"CMP-001",
		"Compose network mismatch",
		"Dependent services have no common configured network.",
		"Review services.<name>.networks on both services.",
		"Dependencies do not imply traffic. Overrides may change membership.",
		(ctx) => (ctx.inventory.mode === "static" ? isolated(ctx) : []),
	),
	rule(
		"NET-002",
		"Missing network alias",
		"The service name is absent from the reported network aliases.",
		"Check aliases on the intended network.",
		"Container names and custom DNS may still resolve.",
		({ inventory: i }) =>
			i.containers.flatMap((c) =>
				c.memberships
					.filter(
						(m) =>
							c.service &&
							c.name !== c.service &&
							!m.aliases.includes(c.service),
					)
					.map((m) => ({
						resources: [c.name, m.network],
						detail: `Expected ${c.service} on ${m.network}`,
					})),
			),
	),
	rule(
		"NET-003",
		"Overlapping subnets",
		"Overlapping address ranges can make routing ambiguous.",
		"Choose disjoint IPAM ranges.",
		"Separate routing domains may be intentional.",
		({ inventory: i }) =>
			i.networks.flatMap((a, k) =>
				i.networks.slice(k + 1).flatMap((b) =>
					a.subnets.flatMap((x) =>
						b.subnets
							.filter((y) => overlaps(x, y))
							.map((y) => ({
								resources: [a.name, b.name],
								detail: `${x} overlaps ${y}`,
							})),
					),
				),
			),
	),
	rule(
		"NET-004",
		"Internal networks only",
		"Internal networks restrict external access.",
		"Review egress needs before adding an external route.",
		"Local peers may still communicate.",
		({ inventory: i }) =>
			i.containers
				.filter(
					(c) =>
						c.memberships.length &&
						c.memberships.every((m) =>
							i.networks.some((n) => n.name === m.network && n.internal),
						),
				)
				.map((c) => ({ resources: [c.name], detail: nets(c) })),
		"medium",
		"info",
	),
	rule(
		"DNS-002",
		"Unknown destination hostname",
		"The name does not identify a unique discovered resource.",
		"Check service names and network aliases.",
		"External records and scaled services may resolve.",
		({ inventory: i, request: r }) =>
			r && !lookup(i, r.destination)
				? [
						{
							resources: [r.source, r.destination],
							detail: `Unmatched name: ${r.destination}`,
						},
					]
				: [],
		"low",
	),
	rule(
		"DNS-001",
		"Name lookup failed",
		"The source resolver could not resolve this name.",
		"Verify the network and DNS alias.",
		"Transient resolver failures are possible.",
		probe("dns-error"),
		"high",
		"critical",
	),
	rule(
		"TCP-001",
		"Connection refused",
		"A TCP connection was explicitly refused.",
		"Verify listener address and destination port.",
		"A policy may actively reject connections.",
		probe("refused"),
		"high",
		"critical",
	),
	rule(
		"TCP-002",
		"Connection timed out",
		"The connection did not complete in time.",
		"Check routing, policy and service load.",
		"A timeout alone cannot identify a firewall.",
		probe("timeout"),
		"high",
	),
	rule(
		"TCP-003",
		"Possible incorrect port",
		"The requested port differs from declared targets.",
		"Verify the actual listener port.",
		"Undeclared ports can be open.",
		ports(false),
		"low",
	),
	rule(
		"CMP-003",
		"Host port used for a peer",
		"The port matches a host publication instead of a declared target.",
		"Use the container port for direct peer traffic.",
		"Additional listeners may exist.",
		ports(true),
	),
	rule(
		"CMP-002",
		"Invalid external network",
		"External networks cannot define local driver or IPAM options.",
		"Keep only name and external.",
		"Existence is not checked offline.",
		({ inventory: i }) =>
			i.warnings
				.filter((w) => w.endsWith("invalid external options"))
				.map((detail) => ({ resources: [detail.split(":")[0]], detail })),
	),
];
export const evaluate = (ctx: Context) =>
	rules.flatMap((rule) => rule.evaluate(ctx));
