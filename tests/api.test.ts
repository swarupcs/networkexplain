import { expect, test } from "vitest";
import { server } from "../apps/server";
import { Mock } from "../packages/docker";

test("versioned API, validation and origin checks", async () => {
	const app = server(new Mock(), 4789);
	const headers = { host: "127.0.0.1:4789" };
	const url = "/api/v1/diagnose";
	for (const path of [
		"health",
		"rules",
		"containers",
		"containers/api",
		"networks",
		"topology",
		"issues",
		"report",
	])
		expect(
			(await app.inject({ url: `/api/v1/${path}`, headers })).statusCode,
		).toBe(200);
	for (const h of [
		{ host: "attacker.test" },
		{ ...headers, origin: "null" },
		{ ...headers, origin: "https://example.com" },
	])
		expect(
			(await app.inject({ url, headers: h, method: "POST" })).statusCode,
		).toBe(403);
	const payload = {
		source: "api",
		destination: "postgres",
		port: 5432,
		active: true,
	};
	const post = (body: object, path = url) =>
		app.inject({ url: path, method: "POST", headers, payload: body });
	expect((await post({ ...payload, cmd: "anything" })).statusCode).toBe(400);
	expect((await post(payload)).json().results[0].status).toBe("failed");
	expect(
		(
			await post({ content: "services: {api: {}}" }, "/api/v1/compose/analyze")
		).json().mode,
	).toBe("static");
	await app.close();
});
