import type Docker from "dockerode";
import { expect, test } from "vitest";
import { client, Engine, Mock, normalize } from "../packages/docker";

test("allowlist inspect data", () => {
	const c = normalize({
		Id: "abc",
		Name: "/db",
		State: { Status: "running" },
		Config: { Env: ["SECRET=hunter2"], Labels: { token: "hunter2" } },
		HostConfig: {},
		NetworkSettings: {
			Networks: { app: { Aliases: null } },
			Ports: { "80/tcp": [{ HostPort: "8080" }] },
		},
	} as unknown as Docker.ContainerInspectInfo);
	expect(c.ports[0].published).toBe(8080);
	expect(JSON.stringify(c)).not.toContain("hunter2");
});
test("demo", async () =>
	expect((await new Mock().discover()).containers).toHaveLength(6));
test("docker inventory", async (ctx) => {
	const d = client();
	try {
		await d.ping();
	} catch {
		ctx.skip("Docker unavailable");
	}
	expect((await new Engine(d).discover()).mode).toBe("runtime");
});
