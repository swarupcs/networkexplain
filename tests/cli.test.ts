import { expect, test, vi } from "vitest";
import { main } from "../apps/cli/commands";

test("CLI JSON and exit codes", async () => {
	const run = (...args: string[]) =>
		main(
			["--demo", "--json", ...args],
			async () => {},
			new AbortController().signal,
		);
	const log = vi.spyOn(console, "log").mockImplementation(() => {});
	const err = vi.spyOn(console, "error").mockImplementation(() => {});
	try {
		expect(await run("diagnose", "api", "postgres:5432")).toBe(0);
		expect(JSON.parse(log.mock.calls[0][0]).data.results[0].status).toBe(
			"skipped",
		);
		expect(await run("diagnose", "api", "db:0")).toBe(2);
		expect(await run("inspect", "missing")).toBe(2);
		expect(await run("compose")).toBe(2);
	} finally {
		log.mockRestore();
		err.mockRestore();
	}
});
test("Compose never expands ambient secrets by default", async () => {
	const log = vi.spyOn(console, "log").mockImplementation(() => {});
	const { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } = await import(
		"node:fs"
	);
	const root = mkdtempSync("compose-test-");
	const file = `${root}/compose.yml`;
	vi.stubEnv("NE_PRIVATE_TEST", "never-disclose");
	try {
		writeFileSync(
			file,
			'services: {api: {}}\nnetworks: {default: {name: "$NE_PRIVATE_TEST"}}',
		);
		expect(
			await main(
				["compose", "-f", file, "--json"],
				async () => {},
				new AbortController().signal,
			),
		).toBe(0);
		expect(log.mock.calls[0][0]).not.toContain("never-disclose");
	} finally {
		vi.unstubAllEnvs();
		log.mockRestore();
		unlinkSync(file);
		rmdirSync(root);
	}
});
