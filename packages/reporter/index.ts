import { z } from "zod";
import { evaluate, rules } from "../core";
import { graph, topology } from "../core/graph";
import {
	type Container,
	finding,
	InputError,
	type Inventory,
	inventory,
	lookup,
	type Probe,
	type Request,
	type Result,
	request,
	result,
} from "../shared";
export const catalog = z
	.array(
		z.object({
			id: z.string(),
			title: z.string(),
			explanation: z.string(),
			limitations: z.string(),
		}),
	)
	.parse(rules);
export const reportSchema = inventory.extend({
	schemaVersion: z.literal(1),
	findings: finding.array(),
	topology,
});
export const diagnosis = z.object({
	mode: inventory.shape.mode,
	request,
	results: result.array(),
	checks: z.string().array(),
	findings: finding.array(),
	topology,
});
export interface Reporter {
	report(i: Inventory): z.infer<typeof reportSchema>;
}
export const reporter: Reporter = {
	report: (i) =>
		reportSchema.parse({
			...i,
			schemaVersion: 1,
			findings: evaluate({ inventory: i }),
			topology: graph(i),
		}),
};
export async function diagnose(
	i: Inventory,
	r: Request,
	probe: (target: Container) => Probe,
	signal?: AbortSignal,
) {
	const a = lookup(i, r.source),
		b = lookup(i, r.destination);
	if (!a)
		throw new InputError("Unknown or ambiguous source. Use a container name.");
	const checks = [a, b].map((c) =>
		c
			? c.name +
				" • " +
				c.state +
				" • " +
				c.health +
				" • " +
				(c.memberships.map((m) => m.network).join(", ") || "no network")
			: "Destination not identified",
	);
	if (b)
		checks.push(
			"Shared networks • " +
				(a.memberships
					.filter((m) => b.memberships.some((n) => n.network === m.network))
					.map((m) => m.network)
					.join(", ") || "none"),
		);
	const results: Result[] =
		r.active && b
			? await probe(b).run(a, r, signal)
			: [
					{
						protocol: r.protocol,
						status: "skipped",
						detail: r.active
							? "Select a unique discovered destination"
							: "Passive inspection",
					},
				];
	const findings = evaluate({ inventory: i, request: r, results }).filter((f) =>
		f.affectedResources.some((id) =>
			[a.name, b?.name, r.source, r.destination].includes(id),
		),
	);
	return diagnosis.parse({
		mode: i.mode,
		request: r,
		checks,
		results,
		findings,
		topology: graph(i, r, results),
	});
}
