import { expect, test } from "vitest";
import { analyze } from "../packages/compose";

test("offline validation and redaction", () => {
	const i = analyze(
		// biome-ignore lint/suspicious/noTemplateCurlyInString: Compose interpolation syntax
		'services:\n  api: {environment: {PASSWORD: hunter2}, ports: ["${PORT}:80"], depends_on: [db]}\n  db: {networks: [data]}\nnetworks: {data: {external: true}}',
	);
	expect(i.findings[0].ruleId).toBe("CMP-001");
	expect(i.warnings[0]).toContain("unresolved");
	expect(JSON.stringify(i)).not.toContain("hunter2");
	expect(
		// biome-ignore lint/suspicious/noTemplateCurlyInString: Compose interpolation syntax
		analyze('services: {api: {ports: ["${PORT}:80"]}}', { PORT: "9000" })
			.containers[0].ports[0].published,
	).toBe(9000);
	expect(() => analyze("services: [bad]")).toThrow();
	expect(() => analyze("services: {db: {ports: [99999]}}")).toThrow();
});

import { readFileSync } from "node:fs";

test.each([
	["healthy", ""],
	["isolated", "CMP-001"],
	["wrong-port", "TCP-003"],
	["host-port", "CMP-003"],
	["missing-alias", "DNS-002"],
	["unhealthy", ""],
])("%s example", (key, id) => {
	const result = analyze(readFileSync(`examples/${key}.yml`, "utf8"));
	expect(result.findings.map((f) => f.ruleId)).toEqual(id ? [id] : []);
	if (key === "unhealthy")
		expect(result.containers[1].health).toBe("configured");
});
test("long ports, aliases, namespace sharing and external options", () => {
	const data = analyze(
		'services: {api: {network_mode: "service:web"}, web: {ports: [{target: 80, published: "8080"}], networks: {net: {aliases: [app]}}}}\nnetworks: {net: {external: true, driver: bridge}}',
	);
	expect(data.containers[0].memberships[0].aliases).toContain("app");
	expect(data.containers[1].ports[0].published).toBe(8080);
	expect(data.findings[0].ruleId).toBe("CMP-002");
});
