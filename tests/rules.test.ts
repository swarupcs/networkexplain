import { expect, test } from "vitest";
import { evaluate, rules } from "../packages/core";
import { Mock } from "../packages/docker";
import { request } from "../packages/shared";

test("exercise every rule with evidence", async () => {
	const i = await new Mock().discover();
	expect(
		evaluate({ inventory: i })
			.map((f) => f.ruleId)
			.sort(),
	).toEqual(["CTR-001", "NET-001"]);
	i.containers[2].health = "unhealthy";
	i.containers[3].state = "restarting";
	i.containers[4].service = "other";
	i.networks[2].internal = true;
	i.networks[1].subnets = ["172.18.1.0/24"];
	const findings = evaluate({ inventory: i });
	for (const [destination, port, detail] of [
		["postgres", 5433, "timeout"],
		["postgres", 90, "refused"],
		["bad", 90, "dns-error"],
	] as const) {
		findings.push(
			...evaluate({
				inventory: i,
				request: request.parse({ source: "api", destination, port }),
				results: [
					{
						protocol: detail === "dns-error" ? "dns" : "tcp",
						status: "failed",
						detail,
					},
				],
			}),
		);
	}
	i.mode = "static";
	i.warnings = ["networks.app: invalid external options"];
	findings.push(...evaluate({ inventory: i }));
	for (const rule of rules)
		expect(
			findings.find((f) => f.ruleId === rule.id)?.evidence.length,
			rule.id,
		).toBeTruthy();
});
