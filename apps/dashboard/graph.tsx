import {
	Background,
	Controls,
	type Edge,
	type Node,
	Position,
	ReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import ELK from "elkjs/lib/elk.bundled.js";
import { Box, Network } from "lucide-react";
import { useEffect, useState } from "react";
import type { Diagnosis, Report } from "./main";

const elk = new ELK();
const colors = {
	membership: "#91a4bc",
	dependency: "#9275dc",
	success: "#089978",
	failed: "#e05352",
	publish: "#7189ba",
};
export function MapView({
	data,
	last,
	full = false,
}: {
	data: Report;
	last?: Diagnosis;
	full?: boolean;
}) {
	const [query, search] = useState(""),
		[network, filter] = useState(""),
		[state, status] = useState(""),
		[selection, select] = useState("");
	const [layout, set] = useState<{
		nodes: Node[];
		edges: Edge[];
		key: string;
	}>();
	const [error, fail] = useState(false);
	const item = [...data.containers, ...data.networks].find(
		(c) => c.id === selection,
	);
	useEffect(() => {
		let live = true;
		const graph = data.topology;
		const visible = graph.nodes.filter((n) => {
			if (n.kind === "network") return !network || network === n.label;
			const c = data.containers.find((c) => c.name === n.label);
			return (
				c &&
				(!network || c.memberships.some((m) => m.network === network)) &&
				(!state || c.state === state) &&
				n.label.toLowerCase().includes(query.toLowerCase())
			);
		});
		const ids = new Set(visible.map((n) => n.id));
		const edges = [
			...graph.edges,
			...(last?.topology.edges.filter((e) =>
				["success", "failed"].includes(e.kind),
			) ?? []),
		].filter(
			(e) =>
				ids.has(e.source) &&
				ids.has(e.target) &&
				(full || e.kind !== "dependency"),
		);
		const children = visible.map((n) => ({ id: n.id, width: 184, height: 60 }));
		// Keep networks in the middle layer and route membership from either side.
		const connections = edges
			.filter((e) => e.kind === "membership")
			.map((e) => {
				const reverse = edges.some(
					(other) =>
						other.kind === "membership" &&
						other.source === e.source &&
						other.target !== e.target,
				);
				return {
					id: e.id,
					sources: [reverse ? e.target : e.source],
					targets: [reverse ? e.source : e.target],
				};
			});
		elk
			.layout({
				id: "root",
				children,
				edges: connections,
				layoutOptions: {
					"elk.algorithm": "layered",
					"elk.direction": "RIGHT",
					"elk.spacing.nodeNode": "23",
					"elk.layered.spacing.nodeNodeBetweenLayers": "130",
					"elk.separateConnectedComponents": "false",
				},
			})
			.then((g) => {
				if (!live) return;
				const nodes = visible.map((n) => {
					const pos = g.children?.find((p) => p.id === n.id);
					const c = data.containers.find((c) => `c:${c.id}` === n.id);
					const net = data.networks.find((d) => `n:${d.id}` === n.id);
					const Icon = net ? Network : Box;
					const highlight =
						last?.request.source === n.label
							? "source"
							: last?.request.destination === n.label
								? "destination"
								: "";
					return {
						id: n.id,
						position: { x: pos?.x ?? 0, y: pos?.y ?? 0 },
						sourcePosition: Position.Right,
						targetPosition: Position.Left,
						className: highlight,
						data: {
							label: (
								<div className={`tile ${net ? "net" : ""}`}>
									<Icon size={21} />
									<div>
										<strong>{n.label}</strong>
										<small>
											{net
												? `${net.driver} network`
												: c?.memberships[0]?.ip || c?.state}
										</small>
									</div>
									{c && (
										<i
											title={`${c.state} / ${c.health}`}
											className={
												c.state === "running" && c.health !== "unhealthy"
													? "good"
													: "bad"
											}
										/>
									)}
								</div>
							),
						},
					};
				});
				set({
					nodes,
					key: JSON.stringify([
						query,
						network,
						state,
						full,
						data.containers.map((c) => c.id),
					]),
					edges: edges.map((e) => {
						const reverse =
							connections.find((c) => c.id === e.id)?.targets[0] === e.source;
						return {
							...e,
							source: reverse ? e.target : e.source,
							target: reverse ? e.source : e.target,
							type: "default",
							label: e.label,
							animated: e.kind === "success",
							style: {
								stroke: colors[e.kind],
								strokeWidth: e.kind === "membership" ? 1.8 : 2.5,
								strokeDasharray: e.kind === "dependency" ? "5 5" : undefined,
							},
						};
					}),
				});
			})
			.catch(() => fail(true));
		return () => {
			live = false;
		};
	}, [data, last, full, query, network, state]);
	return (
		<>
			{full && (
				<div className="filters">
					<input
						placeholder="Find container"
						aria-label="Find container"
						value={query}
						onChange={(e) => search(e.target.value)}
					/>
					<select
						aria-label="Network filter"
						onChange={(e) => filter(e.target.value)}
					>
						<option value="">All networks</option>
						{data.networks.map((n) => (
							<option key={n.id}>{n.name}</option>
						))}
					</select>
					<select
						aria-label="Container state"
						onChange={(e) => status(e.target.value)}
					>
						<option value="">All states</option>
						{[...new Set(data.containers.map((c) => c.state))].map((s) => (
							<option key={s}>{s}</option>
						))}
					</select>
				</div>
			)}
			<div className={`canvas ${full ? "full" : ""}`}>
				{error ? (
					"Layout unavailable"
				) : !layout ? (
					"Arranging topology…"
				) : !layout.nodes.length ? (
					"No resources found"
				) : (
					<ReactFlow
						key={layout.key}
						nodes={layout.nodes}
						edges={layout.edges}
						fitView
						fitViewOptions={{ padding: 0.14, maxZoom: 1.15 }}
						minZoom={0.05}
						nodesDraggable={false}
						nodesConnectable={false}
						onNodeClick={(_, n) => select(n.id.slice(2))}
						onPaneClick={() => select("")}
					>
						<Controls showInteractive={false} />
						<Background gap={18} size={1.1} color="var(--line)" />
					</ReactFlow>
				)}
				{item && (
					<aside>
						<button type="button" onClick={() => select("")}>
							Close ×
						</button>
						<h3>{item.name}</h3>
						<pre>{JSON.stringify(item, null, 2)}</pre>
					</aside>
				)}
			</div>
			<div className="legend">
				{Object.entries(colors)
					.filter(([k]) => k !== "publish" && (full || k !== "dependency"))
					.map(([k, color]) => (
						<span key={k}>
							<b style={{ background: color }} />
							{k === "success"
								? "Successful probe"
								: k === "failed"
									? "Failed probe"
									: k}
						</span>
					))}
				{last && (
					<span>
						Last check · {last.request.source} → {last.request.destination}
					</span>
				)}
			</div>
		</>
	);
}
