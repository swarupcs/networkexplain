import { expect, test } from "vitest";
import { client, Engine } from "../packages/docker";
import { bounded, DockerProbe, decode } from "../packages/probes";
import { request } from "../packages/shared";

const r = request.parse({
	source: "ne-test",
	destination: "ne-test",
	port: 19331,
	active: true,
});
test("deadline, refusal, unsupported and cancellation", async () => {
	expect(decode(14, r)[1].detail).toBe("timeout");
	expect(decode(12, r)[1].detail).toBe("refused");
	expect(decode(null, r)[0].status).toBe("unsupported");
	const never = new Promise(() => {});
	await expect(
		bounded(never, 5, new AbortController().signal),
	).rejects.toThrow();
	await expect(bounded(never, 3000, AbortSignal.abort())).rejects.toThrow();
});
test("live source DNS and TCP against disposable fixture", async (ctx) => {
	const d = client();
	try {
		await d.getImage("node:22-alpine").inspect();
	} catch {
		ctx.skip("Requires Docker with cached node:22-alpine");
	}
	const c = await d.createContainer({
		Image: "node:22-alpine",
		Hostname: "ne-test",
		Cmd: ["node", "-e", 'require("net").createServer().listen(19331)'],
	});
	try {
		await c.start();
		const i = await new Engine(d).discover();
		const source = i.containers.find((s) => s.id === c.id);
		if (!source) throw Error("Fixture missing");
		const probe = new DockerProbe(d, source);
		expect((await probe.run(source, r))[1]?.status).toBe("success");
		expect((await probe.run(source, { ...r, port: 19332 }))[1]?.detail).toBe(
			"refused",
		);
	} finally {
		await c.remove({ force: true });
	}
}, 30000);
