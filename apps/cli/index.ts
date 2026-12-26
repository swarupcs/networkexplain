#!/usr/bin/env node
import { join } from "node:path";
import { Engine, Mock } from "../../packages/docker";
import { server } from "../server";
import { main } from "./commands";

const controller = new AbortController();
for (const event of ["SIGTERM", "SIGINT"])
	process.once(event, () => {
		process.exitCode = 130;
		controller.abort();
	});
main(
	process.argv.slice(2),
	async (demo, port, signal) => {
		const app = server(
			demo ? new Mock() : new Engine(),
			port,
			join(__dirname, "web"),
			signal,
		);
		const url = await app.listen({ host: "127.0.0.1", port });
		if (signal.aborted) return app.close();
		signal.addEventListener("abort", () => void app.close());
		console.log(demo ? "NetworkExplain demo" : "NetworkExplain", url);
	},
	controller.signal,
).then((code) => {
	process.exitCode = controller.signal.aborted ? 130 : code;
});
