import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import Fastify from "fastify";
import { z } from "zod";
import { analyze } from "../../packages/compose";
import { Engine, Mock } from "../../packages/docker";
import { DemoProbe, DockerProbe } from "../../packages/probes";
import { catalog, diagnose, reporter } from "../../packages/reporter";
import {
	finding,
	InputError,
	inventory,
	lookup,
	name,
	request,
} from "../../packages/shared";

export function server(
	d: Engine | Mock,
	port: number,
	root?: string,
	signal?: AbortSignal,
) {
	const app = Fastify({ bodyLimit: 524288 });
	const host = `127.0.0.1:${port}`;
	app.addHook("onRequest", async (req, reply) => {
		reply
			.header("Cache-Control", "no-store")
			.header("X-Content-Type-Options", "nosniff")
			.header(
				"Content-Security-Policy",
				"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
			);
		const h = req.headers;
		if (
			h.host !== host ||
			(h.origin !== undefined && h.origin !== `http://${host}`) ||
			(h["sec-fetch-site"] &&
				!["none", "same-origin"].includes(h["sec-fetch-site"])) ||
			(req.method === "POST" &&
				h["content-type"]?.split(";")[0] !== "application/json")
		)
			return reply.code(403).send({ error: "Local requests only" });
		if (req.url.startsWith("/api/") && Object.keys(req.query as object).length)
			return reply.code(400).send({ error: "Unexpected query" });
	});
	app.setErrorHandler((err, _, reply) => {
		const invalid =
			err instanceof z.ZodError ||
			err instanceof InputError ||
			(err instanceof Error &&
				"statusCode" in err &&
				Number(err.statusCode) < 500);
		reply.code(invalid ? 400 : 503).send({
			error:
				err instanceof InputError
					? err.message
					: invalid
						? "Invalid request or unsupported resource"
						: "Docker unavailable. Check your socket or restart with --demo.",
		});
	});
	const api = "/api/v1/";
	app.get(`${api}health`, async () =>
		z
			.object({ ok: z.boolean(), demo: z.boolean() })
			.parse({ ok: true, demo: d instanceof Mock }),
	);
	app.get(`${api}rules`, async () => catalog);
	for (const key of [
		"containers",
		"networks",
		"topology",
		"issues",
		"report",
	] as const)
		app.get(api + key, async () => {
			const report = reporter.report(await d.discover());
			return key === "report"
				? report
				: key === "issues"
					? report.findings
					: report[key];
		});
	app.get(`${api}containers/:id`, async (req, reply) => {
		const { id } = z.strictObject({ id: name }).parse(req.params);
		const c = lookup(await d.discover(), id);
		return (
			c ?? reply.code(404).send({ error: "Container missing or ambiguous" })
		);
	});
	app.post(`${api}compose/analyze`, async (req) => {
		const { content } = z.strictObject({ content: z.string() }).parse(req.body);
		return inventory
			.extend({ findings: finding.array() })
			.parse(analyze(content));
	});
	app.post(`${api}diagnose`, async (req, reply) => {
		const r = request.parse(req.body);
		const controller = new AbortController();
		reply.raw.once("close", () => controller.abort());
		return diagnose(
			await d.discover(),
			r,
			(t) =>
				d instanceof Engine ? new DockerProbe(d.docker, t) : new DemoProbe(),
			signal ? AbortSignal.any([signal, controller.signal]) : controller.signal,
		);
	});
	if (root) {
		// Register exact build artifacts. Request paths never become filesystem paths.
		const register = (route: string, file: string, mime: string) => {
			const body = readFileSync(join(root, file));
			app.get(route, async (_, reply) => reply.type(mime).send(body));
		};
		register("/", "index.html", "text/html; charset=utf-8");
		for (const file of readdirSync(join(root, "assets"))) {
			if (!/^[a-zA-Z0-9_-]+\.(css|js)$/.test(file)) continue;
			register(
				`/assets/${file}`,
				`assets/${file}`,
				file.endsWith(".css") ? "text/css" : "text/javascript",
			);
		}
	}
	return app;
}
