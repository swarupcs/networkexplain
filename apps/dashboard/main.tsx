import {
	QueryClient,
	QueryClientProvider,
	useMutation,
	useQuery,
} from "@tanstack/react-query";
import {
	Activity,
	ArrowRight,
	ArrowUpRight,
	Box,
	CircleCheck,
	Copy,
	Download,
	Layers,
	LayoutDashboard,
	Monitor,
	Moon,
	Network,
	RefreshCw,
	Sun,
	TriangleAlert,
	Workflow,
} from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import type { z } from "zod";
import type { diagnosis, reportSchema } from "../../packages/reporter";
import type { Finding } from "../../packages/shared";
import { Button } from "./button";
import { MapView } from "./graph";
import "./style.css";
export type Report = z.infer<typeof reportSchema>;
export type Diagnosis = z.infer<typeof diagnosis>;
const nav = {
	Overview: LayoutDashboard,
	Topology: Workflow,
	Containers: Box,
	Networks: Network,
	Diagnostics: Activity,
	Issues: TriangleAlert,
	Reports: Download,
};
type Page = keyof typeof nav;
async function api<T>(path: string, body?: object): Promise<T> {
	const response = await fetch(
		`/api/v1/${path}`,
		body
			? {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(body),
				}
			: {},
	);
	const data = await response.json();
	if (!response.ok) throw Error(data.error);
	return data;
}
function Findings({ items }: { items: Finding[] }) {
	const [message, set] = useState("");
	if (!items.length)
		return (
			<p>
				No matching issues found. Passive checks cannot confirm reachability.
			</p>
		);
	return (
		<>
			{items.map((f) => (
				<details key={f.id}>
					<summary>
						<TriangleAlert size={18} className={f.severity} />
						<strong>{f.title}</strong>
						<small>{f.affectedResources.join(" → ")}</small>
						<span className={`badge ${f.severity}`}>{f.severity}</span>
					</summary>
					<article>
						<small>
							{f.ruleId} · {f.confidence} confidence
						</small>
						<p>{f.explanation}</p>
						<b>Evidence</b>
						<p>{f.evidence.join(" · ")}</p>
						<b>Recommendation</b>
						<p>{f.recommendations.join(" ")}</p>
						<p>{f.limitations}</p>
						{f.command && (
							<Button
								variant="outline"
								onClick={() =>
									navigator.clipboard
										.writeText(f.command ?? "")
										.then(() => set(`Copied ${f.command}`))
										.catch(() => set("Copy unavailable"))
								}
							>
								<Copy size={15} />
								{f.command}
							</Button>
						)}
					</article>
				</details>
			))}
			<small role="status">{message}</small>
		</>
	);
}
function Diagnostics({
	data,
	last,
	save,
}: {
	data: Report;
	last?: Diagnosis;
	save: (d: Diagnosis) => void;
}) {
	const [protocol, set] = useState("tcp");
	const mutation = useMutation({
		mutationFn: (body: object) => api<Diagnosis>("diagnose", body),
		onSuccess: save,
	});
	return (
		<>
			<section>
				<h2>Check a connection</h2>
				<form
					onSubmit={(e) => {
						e.preventDefault();
						const fields = new FormData(e.currentTarget);
						const consent =
							e.currentTarget.querySelector<HTMLInputElement>(
								"input[name=active]",
							);
						if (consent) consent.checked = false;
						mutation.mutate({
							source: fields.get("Source"),
							destination: fields.get("Destination"),
							protocol,
							port: protocol === "tcp" ? Number(fields.get("Port")) : undefined,
							active: fields.has("active"),
						});
					}}
				>
					<div className="filters">
						{["Source", "Destination"].map((k, i) => (
							<label key={k}>
								{k}
								<select
									name={k}
									defaultValue={data.containers[i]?.name}
									required
								>
									{data.containers.map((c) => (
										<option key={c.id}>{c.name}</option>
									))}
								</select>
							</label>
						))}
						<label>
							Protocol
							<select value={protocol} onChange={(e) => set(e.target.value)}>
								<option value="tcp">TCP</option>
								<option value="dns">DNS</option>
							</select>
						</label>
						{protocol === "tcp" && (
							<label>
								Port
								<input
									type="number"
									name="Port"
									required
									min={1}
									max={65535}
									defaultValue="5432"
								/>
							</label>
						)}
					</div>
					<label>
						<input type="checkbox" name="active" />{" "}
						{data.mode === "demo"
							? "Simulate active probes"
							: "Authorize Docker exec to run Node DNS and optional TCP checks in this source container"}
					</label>
					<Button disabled={mutation.isPending || !data.containers.length}>
						{mutation.isPending ? "Checking…" : "Run diagnostics"}
						<ArrowRight size={16} />
					</Button>
				</form>
				{mutation.error && <p role="alert">{mutation.error.message}</p>}
			</section>
			{last && (
				<section>
					<h2>
						{last.request.source} → {last.request.destination} ·{" "}
						{last.request.protocol.toUpperCase()} {last.request.port}
					</h2>
					<article>
						{last.checks.map((s, i) => (
							<p key={i.toString() + s}>{s}</p>
						))}
						{last.results.map((p) => (
							<p key={p.protocol}>
								<b>
									{p.protocol.toUpperCase()} · {p.status}
								</b>{" "}
								— {p.detail}
							</p>
						))}
					</article>
					<Findings items={last.findings} />
				</section>
			)}
		</>
	);
}
function App() {
	const [page, go] = useState<Page>("Overview");
	const [dark, toggle] = useState(localStorage.theme === "dark");
	const [last, save] = useState<Diagnosis>();
	const {
		data: d,
		error,
		isFetching,
		refetch,
	} = useQuery({
		queryKey: ["report"],
		queryFn: () => api<Report>("report"),
		retry: false,
		refetchOnWindowFocus: false,
	});
	const overview = page === "Overview";
	const metrics = d
		? [
				{
					name: "Containers",
					value: d.containers.length,
					detail:
						d.containers.filter((c) => c.state === "running").length +
						" running",
					icon: Box,
				},
				{
					name: "Networks",
					value: d.networks.length,
					detail: `${d.networks.filter((n) => n.driver === "bridge").length} bridge`,
					icon: Network,
				},
				{
					name: "Healthy",
					value: d.containers.filter((c) => c.health === "healthy").length,
					detail: "Passing health checks",
					icon: CircleCheck,
				},
				{
					name: "Issues",
					value: d.findings.length,
					detail:
						d.findings.filter((f) => f.severity === "critical").length +
						" critical",
					icon: TriangleAlert,
				},
			]
		: [];
	return (
		<div className={dark ? "shell dark" : "shell"}>
			<nav>
				<div className="brand">
					<Layers size={27} />
					NetworkExplain
				</div>
				<small>WORKSPACE</small>
				{Object.entries(nav).map(([label, Icon]) => (
					<button
						key={label}
						type="button"
						aria-current={page === label ? "page" : undefined}
						onClick={() => go(label as Page)}
					>
						<Icon size={18} />
						{label}
						{label === "Issues" && !!d?.findings.length && (
							<b>{d.findings.length}</b>
						)}
					</button>
				))}
				<footer>
					<Monitor size={18} />
					Local workspace<small>NetworkExplain v0.1.0</small>
				</footer>
			</nav>
			<main>
				<header>
					<span>
						<Monitor size={16} /> Local workspace <small>/</small> {page}
					</span>
					<span>
						{d && (
							<span className="mode">
								<i className="good" />
								{d.mode === "demo"
									? "Demo mode · fixtures"
									: "Docker connected"}
							</span>
						)}
						<button
							aria-label="Toggle theme"
							type="button"
							onClick={() => {
								localStorage.theme = dark ? "light" : "dark";
								toggle(!dark);
							}}
						>
							{dark ? <Sun /> : <Moon />}
						</button>
					</span>
				</header>
				<div className="content">
					<div className="row">
						<h1>{page}</h1>
						<div className="actions">
							<Button
								variant="outline"
								disabled={isFetching}
								onClick={() => {
									save(undefined);
									refetch();
								}}
							>
								<RefreshCw size={15} />
								Refresh
							</Button>
							{overview && (
								<Button onClick={() => go("Diagnostics")}>
									<Activity size={16} />
									Run diagnostics
								</Button>
							)}
						</div>
					</div>
					{error ? (
						<section role="alert">
							<p>{error.message}</p>
						</section>
					) : !d ? (
						<p>Discovering resources…</p>
					) : (
						<>
							{overview && (
								<div className="cards">
									{metrics.map(({ name, value, detail, icon: Icon }) => (
										<section key={name}>
											<Icon size={21} />
											<b>{name}</b>
											<h1>{value}</h1>
											<small>{detail}</small>
										</section>
									))}
								</div>
							)}
							{(overview || page === "Topology") && (
								<section>
									<h2>
										Network topology
										{overview && (
											<button type="button" onClick={() => go("Topology")}>
												Open topology <ArrowUpRight size={16} />
											</button>
										)}
									</h2>
									<MapView data={d} last={last} full={!overview} />
								</section>
							)}
							{(overview || page === "Issues") && (
								<section>
									<h2>
										Detected issues <small>{d.findings.length}</small>
									</h2>
									<Findings items={d.findings} />
								</section>
							)}
							{page === "Diagnostics" && (
								<Diagnostics data={d} last={last} save={save} />
							)}
							{(page === "Containers" || page === "Networks") && (
								<section>
									{(page === "Containers" ? d.containers : d.networks).map(
										(item) => (
											<details key={item.id}>
												<summary>
													<Box size={18} />
													<strong>{item.name}</strong>
													{"state" in item ? item.state : item.driver}
												</summary>
												<article>
													{"driver" in item && (
														<p>
															Members ·{" "}
															{d.containers
																.filter((c) =>
																	c.memberships.some(
																		(m) => m.network === item.name,
																	),
																)
																.map((c) => c.name)
																.join(", ") || "None"}
														</p>
													)}
													<pre>{JSON.stringify(item, null, 2)}</pre>
												</article>
											</details>
										),
									)}
									{!(page === "Containers" ? d.containers : d.networks)
										.length && <p>No resources found.</p>}
								</section>
							)}
							{page === "Reports" && (
								<section>
									<article>
										<p>
											Includes names, addresses, network configuration and the
											last diagnostic session. Review before sharing.
										</p>
										<Button asChild>
											<a
												download="networkexplain.json"
												href={
													"data:application/json;charset=utf-8," +
													encodeURIComponent(
														JSON.stringify({ ...d, last }, null, 2),
													)
												}
											>
												<Download size={16} />
												Download JSON
											</a>
										</Button>
									</article>
								</section>
							)}
						</>
					)}
				</div>
			</main>
		</div>
	);
}
createRoot(document.getElementById("root") as HTMLElement).render(
	<QueryClientProvider client={new QueryClient()}>
		<App />
	</QueryClientProvider>,
);
