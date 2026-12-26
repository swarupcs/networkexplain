import { expect, test } from "vitest";
import { graph } from "../packages/core/graph";
import { Mock } from "../packages/docker";

test("deterministic passive edges", async () => {
	const i = await new Mock().discover();
	const g = graph(i);
	expect(g.edges.some((e) => e.kind === "membership")).toBe(true);
	expect(
		g.edges.every((e) => ["membership", "dependency"].includes(e.kind)),
	).toBe(true);
	i.containers.reverse();
	expect(graph(i)).toEqual(g);
});

import { diagnose } from "../packages/reporter";
import { request } from "../packages/shared";

test("opt-in edges keep successful DNS distinct from refused TCP", async () => {
	const data = await new Mock().discover();
	const r = request.parse({ source: "api", destination: "redis", port: 123 });
	const passive = await diagnose(data, r, () => {
		throw Error("unexpected probe");
	});
	expect(passive.results[0].status).toBe("skipped");
	const active = await diagnose(data, { ...r, active: true }, () => ({
		run: async () => [
			{ protocol: "dns", status: "success", detail: "resolved" },
			{ protocol: "tcp", status: "failed", detail: "refused" },
		],
	}));
	expect(
		active.topology.edges
			.filter((e) => e.label)
			.map((e) => e.label)
			.sort(),
	).toEqual(["DNS", "TCP 123"]);
	expect(active.findings.map((f) => f.ruleId).sort()).toEqual([
		"TCP-001",
		"TCP-003",
	]);
});
