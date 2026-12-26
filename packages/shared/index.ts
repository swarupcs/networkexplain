import { z } from "zod";
export const name = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,252}$/);
export const port = z.number().int().min(1).max(65535);
export const container = z.object({
	id: name,
	name,
	service: name.optional(),
	project: name.optional(),
	state: z.string(),
	health: z.string().default("unknown"),
	mode: z.string().default(""),
	memberships: z.array(
		z.object({
			network: name,
			ip: z.string().default(""),
			aliases: name.array().default([]),
		}),
	),
	ports: z
		.array(
			z.object({
				target: port,
				published: port.optional(),
				protocol: z.enum(["tcp", "udp", "sctp"]).default("tcp"),
			}),
		)
		.default([]),
	dependencies: name.array().default([]),
});
export const network = z.object({
	id: name,
	name,
	driver: z.string(),
	internal: z.boolean().default(false),
	external: z.boolean().default(false),
	subnets: z.string().array().default([]),
	gateways: z.string().array().default([]),
});
export const inventory = z.object({
	mode: z.enum(["runtime", "demo", "static"]),
	containers: container.array(),
	networks: network.array(),
	warnings: z.string().array().default([]),
});
export const request = z
	.strictObject({
		source: name,
		destination: name,
		protocol: z.enum(["dns", "tcp"]).default("tcp"),
		port: port.optional(),
		active: z.boolean().default(false),
		timeout: z.number().int().min(100).max(30000).default(3000),
	})
	.refine((x) => x.protocol === "dns" || x.port !== undefined);
export const result = z.object({
	protocol: z.enum(["dns", "tcp"]),
	status: z.enum(["success", "failed", "unsupported", "skipped"]),
	detail: z.string(),
});
export const finding = z.object({
	id: z.string(),
	ruleId: z.string(),
	severity: z.enum(["critical", "warning", "info"]),
	confidence: z.enum(["high", "medium", "low"]),
	title: z.string(),
	explanation: z.string(),
	evidence: z.string().array(),
	affectedResources: z.string().array(),
	recommendations: z.string().array(),
	limitations: z.string(),
	command: z.string().optional(),
});
export type Inventory = z.infer<typeof inventory>;
export type Container = z.infer<typeof container>;
export type Request = z.infer<typeof request>;
export type Result = z.infer<typeof result>;
export type Finding = z.infer<typeof finding>;
export interface Adapter {
	discover(): Promise<Inventory>;
}
export interface Probe {
	run(source: Container, r: Request, signal?: AbortSignal): Promise<Result[]>;
}
export class InputError extends Error {}
export function lookup(i: Inventory, key: string) {
	const exact = i.containers.find((c) => c.id === key || c.name === key);
	const services = i.containers.filter(
		(c) =>
			c.service === key || c.memberships.some((m) => m.aliases.includes(key)),
	);
	return exact ?? (services.length === 1 ? services[0] : undefined);
}
