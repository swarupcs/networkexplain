import { readFile } from "node:fs/promises";
import chalk from "chalk";
import Table from "cli-table3";
import { Command, CommanderError } from "commander";
import { ZodError } from "zod";
import { analyze } from "../../packages/compose";
import { graph } from "../../packages/core/graph";
import { Engine, Mock } from "../../packages/docker";
import { DemoProbe, DockerProbe } from "../../packages/probes";
import { catalog, diagnose, reporter } from "../../packages/reporter";
import { InputError, lookup, name, port, request } from "../../packages/shared";

export async function main(
	args: string[],
	serve: (demo: boolean, port: number, signal: AbortSignal) => Promise<void>,
	signal: AbortSignal,
) {
	const cli = new Command()
		.name("networkexplain")
		.version("0.1.0")
		.exitOverride()
		.configureOutput({ writeErr: () => {} })
		.option("--demo", "Use labeled fixtures")
		.option("--json")
		.option("--format <format>", "json or text", "text")
		.option("--no-color")
		.option("--non-interactive")
		.option("--debug");
	const json = () => cli.opts().json || cli.opts().format === "json";
	function output(data: unknown, mode: string) {
		if (json()) {
			console.log(JSON.stringify({ schemaVersion: 1, mode, data }, null, 2));
			return;
		}
		const color = cli.opts().color && process.stdout.isTTY;
		console.log(
			color ? chalk.cyan.bold("NetworkExplain") : "NetworkExplain",
			"·",
			mode,
		);
		const table = new Table({
			style: { head: [], border: [] },
			wordWrap: true,
			colWidths: [
				20,
				Math.max(35, Math.min(110, (process.stdout.columns || 100) - 24)),
			],
		});
		for (const [k, v] of Object.entries(data as object)) {
			if (v === undefined || (k === "topology" && cli.args.includes("scan")))
				continue;
			for (const item of Array.isArray(v) ? v : [v]) {
				if (item && typeof item === "object") {
					const {
						title,
						ruleId,
						confidence,
						explanation,
						evidence,
						recommendations,
						limitations,
						command,
					} = item;
					table.push([
						ruleId || item.name || item.id || k,
						title
							? [
									title,
									item.severity,
									confidence,
									explanation,
									evidence,
									recommendations,
									limitations,
									command,
								]
									.filter(Boolean)
									.join("\n")
							: JSON.stringify(item, null, 2),
					]);
				} else table.push([k, String(item)]);
			}
		}
		console.log(table.toString());
	}
	const adapter = () => (cli.opts().demo ? new Mock() : new Engine());
	for (const cmd of [
		"doctor",
		"scan",
		"report",
		"topology",
		"inspect <container>",
		"diagnose <source> <destination>",
		"rules",
		"compose",
		"ui",
	]) {
		const c = cli.command(cmd);
		if (cmd.startsWith("diagnose"))
			c.option("--active", "Authorize Docker exec for DNS and optional TCP")
				.option("--timeout <ms>", "100–30000", "3000")
				.option("--protocol <protocol>", "dns or tcp", "tcp")
				.option("--port <port>");
		if (cmd === "compose")
			c.requiredOption("-f, --file <path>").option(
				"--env <names>",
				"Comma-separated non-secret interpolation variable names",
			);
		if (cmd === "ui") c.option("--port <port>", "Loopback port", "4789");
		if (cmd === "topology") c.option("--host");
		c.action(async () => {
			signal.throwIfAborted();
			if (!["json", "text"].includes(cli.opts().format))
				throw new InputError("Choose json or text.");
			if (cli.opts().debug) console.error("Running", c.name());
			const o = c.opts();
			if (cmd === "rules") return output(catalog, "catalog");
			if (cmd === "compose") {
				const body = await readFile(o.file, "utf8").catch(() => {
					throw new InputError("Cannot read Compose file.");
				});
				return output(
					analyze(
						body,
						Object.fromEntries(
							(o.env?.split(",") ?? []).map((k: string) => [k, process.env[k]]),
						),
					),
					"static",
				);
			}
			if (cmd === "ui")
				return serve(
					Boolean(cli.opts().demo),
					port.parse(Number(o.port)),
					signal,
				);
			const d = adapter();
			const i = await d.discover();
			const show = (v: unknown) => output(v, i.mode);
			switch (c.name()) {
				case "doctor":
					return show({
						connected: d instanceof Engine,
						containers: i.containers.length,
						networks: i.networks.length,
					});
				case "topology":
					return show(graph(i, undefined, [], o.host));
				case "inspect": {
					const item = lookup(i, name.parse(c.args[0]));
					if (!item) throw new InputError("Container missing or ambiguous.");
					return show(item);
				}
				case "diagnose": {
					const [destination, p, extra] = c.args[1].split(":");
					if (extra !== undefined || (p !== undefined && o.port))
						throw new InputError("Use one destination port.");
					const r = request.parse({
						source: c.args[0],
						destination,
						port: p !== undefined || o.port ? Number(p ?? o.port) : undefined,
						active: o.active,
						protocol: o.protocol,
						timeout: Number(o.timeout),
					});
					const data = await diagnose(
						i,
						r,
						(t) =>
							d instanceof Engine
								? new DockerProbe(d.docker, t)
								: new DemoProbe(),
						signal,
					);
					return show(
						json()
							? data
							: { ...data, topology: undefined, findings: data.findings },
					);
				}
				default:
					return show(reporter.report(i));
			}
		});
	}
	try {
		await cli.parseAsync(args, { from: "user" });
		return 0;
	} catch (e) {
		if (signal.aborted) return 130;
		if (e instanceof CommanderError && !e.exitCode) return 0;
		const bad =
			e instanceof CommanderError ||
			e instanceof ZodError ||
			e instanceof InputError;
		const error =
			e instanceof InputError
				? e.message
				: bad
					? "Invalid arguments. Check --help, protocol and port."
					: "Cannot access Docker or start server. Check socket permissions and port availability.";
		console.error(
			json() || args.includes("--json")
				? JSON.stringify({ schemaVersion: 1, error })
				: error,
		);
		return bad ? 2 : 1;
	}
}
