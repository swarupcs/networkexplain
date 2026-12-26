import type Docker from "dockerode";
import type { Container, Probe, Request, Result } from "../shared";

// Use exit codes only. Never forward container output to the API.
const program = `
const [host,port,timeout,ips]=process.argv.slice(1)
const exit=n=>process.exit(n)
let resolved=false; setTimeout(()=>exit(resolved?14:13),Number(timeout))
require('node:dns').lookup(host,(err,address)=>{
 if(err)return exit(10)
 if(!ips.split(',').includes(address))return exit(11)
 resolved=true; if(!Number(port))return exit(0)
 require('node:net').connect(Number(port),address,()=>exit(0))
 .on('error',e=>exit(e.code==='ECONNREFUSED'?12:e.code==='ETIMEDOUT'?14:15))
})
`;
export function decode(code: number | null, r: Request): Result[] {
	const dns: Result = {
		protocol: "dns",
		status: "success",
		detail: "resolved",
	};
	const tcp = (status: Result["status"], detail: string): Result => ({
		protocol: "tcp",
		status,
		detail,
	});
	const both = (d: Result) =>
		r.protocol === "tcp" ? [d, tcp("skipped", "DNS prerequisite unmet")] : [d];
	if (code === 10 || code === 11)
		return both({
			protocol: "dns",
			status: "failed",
			detail: code === 10 ? "dns-error" : "address mismatch",
		});
	if (code === 13)
		return both({
			protocol: "dns",
			status: "failed",
			detail: "lookup deadline exceeded",
		});
	if (code === 0)
		return r.protocol === "tcp" ? [dns, tcp("success", "connected")] : [dns];
	if (code === 12 || code === 14 || code === 15)
		return [
			dns,
			tcp(
				"failed",
				code === 12 ? "refused" : code === 14 ? "timeout" : "connection error",
			),
		];
	return [
		{
			protocol: r.protocol,
			status: "unsupported",
			detail: "Docker exec or Node unavailable",
		},
	];
}
export function bounded<T>(task: Promise<T>, ms: number, signal: AbortSignal) {
	return new Promise<T>((resolve, reject) => {
		const stop = () => reject(new Error("Cancelled or deadline exceeded"));
		const timer = setTimeout(stop, ms);
		signal.addEventListener("abort", stop, { once: true });
		if (signal.aborted) {
			clean();
			stop();
		}
		task.then(resolve, reject).finally(clean);
		function clean() {
			clearTimeout(timer);
			signal.removeEventListener("abort", stop);
			signal.removeEventListener("abort", clean);
		}
		signal.addEventListener("abort", clean, { once: true });
	});
}
export class DockerProbe implements Probe {
	constructor(
		private docker: Docker,
		private target: Container,
	) {}
	async run(
		source: Container,
		r: Request,
		signal = new AbortController().signal,
	) {
		const ips = this.target.memberships.map((m) => m.ip).filter(Boolean);
		if (
			!r.active ||
			source.state !== "running" ||
			!ips.length ||
			signal.aborted
		)
			return [
				{
					protocol: r.protocol,
					status: "skipped" as const,
					detail: "Requires approval, running source and assigned target IP",
				},
			];
		const scope = AbortSignal.any([
			signal,
			AbortSignal.timeout(r.timeout + 2500),
		]);
		const run = async () => {
			const exec = await this.docker.getContainer(source.id).exec({
				Cmd: [
					"node",
					"-e",
					program,
					r.destination,
					String(r.protocol === "tcp" ? r.port : 0),
					String(r.timeout),
					ips.join(","),
				],
				Env: ["NODE_OPTIONS=", "NODE_PATH="],
				AttachStdout: true,
				AttachStderr: true,
				Tty: false,
			});
			scope.throwIfAborted();
			const stream = await exec.start({ hijack: true, stdin: false });
			const close = () => stream.destroy();
			try {
				await new Promise<void>((resolve, reject) => {
					stream
						.once("error", reject)
						.once("end", resolve)
						.once("close", () => reject(Error("Stream closed")));
					scope.addEventListener("abort", close, { once: true });
					if (scope.aborted) close();
					stream.resume();
				});
				return decode((await exec.inspect()).ExitCode, r);
			} finally {
				scope.removeEventListener("abort", close);
				close();
			}
		};
		try {
			return await bounded(run(), r.timeout + 2500, scope);
		} catch {
			return scope.aborted
				? [
						{
							protocol: r.protocol,
							status: "skipped" as const,
							detail: "Cancelled or Docker deadline exceeded",
						},
					]
				: decode(null, r);
		}
	}
}
export class DemoProbe implements Probe {
	async run(source: Container, r: Request) {
		return decode(
			source.name === "api" && r.destination === "postgres" ? 10 : 0,
			r,
		);
	}
}
