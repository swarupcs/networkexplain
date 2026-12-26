import { existsSync } from "node:fs";
import { homedir } from "node:os";
import Docker from "dockerode";
import { type Adapter, container, type Inventory, inventory } from "../shared";

export function client(endpoint = process.env.NETWORKEXPLAIN_HOST) {
	const mac = `${homedir()}/.docker/run/docker.sock`;
	const socketPath =
		process.platform === "win32"
			? "//./pipe/docker_engine"
			: existsSync(mac)
				? mac
				: "/var/run/docker.sock";
	if (!endpoint) return new Docker({ socketPath, timeout: 35000 });
	if (/^(unix|npipe):\/\//.test(endpoint))
		return new Docker({
			timeout: 35000,
			socketPath: endpoint.replace(/^\w+:\/\//, ""),
		});
	const url = new URL(endpoint);
	if (url.protocol !== "https:" || url.username || url.password)
		throw Error("Invalid endpoint");
	return new Docker({
		timeout: 35000,
		protocol: "https",
		host: url.hostname,
		port: Number(url.port || 2376),
	});
}
export function normalize(c: Docker.ContainerInspectInfo) {
	const labels = c.Config.Labels ?? {};
	const bindings = { ...c.HostConfig.PortBindings };
	for (const [key, value] of Object.entries(c.NetworkSettings.Ports)) {
		if (value?.length) bindings[key] = value;
	}
	return container.parse({
		id: c.Id,
		name: c.Name.replace(/^\//, ""),
		state: c.State.Status,
		health: c.State.Health?.Status,
		mode: c.HostConfig.NetworkMode,
		service: labels["com.docker.compose.service"],
		project: labels["com.docker.compose.project"],
		dependencies: labels["com.docker.compose.depends_on"]
			?.split(",")
			.filter(Boolean)
			.map((s) => s.split(":")[0]),
		memberships: Object.entries(c.NetworkSettings.Networks).map(
			([network, m]) => ({
				network,
				ip: m.IPAddress || m.GlobalIPv6Address,
				aliases: m.Aliases ?? [],
			}),
		),
		ports: Object.keys({ ...c.Config.ExposedPorts, ...bindings }).flatMap(
			(key) => {
				const [target, protocol] = key.split("/");
				const published = bindings[key]
					?.map((b: { HostPort: string }) => Number(b.HostPort))
					.filter(Boolean);
				return Array.from(
					new Set(published?.length ? published : [undefined]),
				).map((published) => ({ target: Number(target), published, protocol }));
			},
		),
	});
}
export class Engine implements Adapter {
	constructor(readonly docker = client()) {}
	async discover() {
		const networks = await Promise.all(
			(await this.docker.listNetworks()).map(async (n) => {
				const d = await this.docker.getNetwork(n.Id).inspect();
				const config = d.IPAM?.Config ?? [];
				return {
					id: d.Id,
					name: d.Name,
					driver: d.Driver,
					internal: d.Internal,
					subnets: config.map((v) => v.Subnet).filter(Boolean),
					gateways: config.map((v) => v.Gateway).filter(Boolean),
				};
			}),
		);
		const containers = [];
		for (const c of await this.docker.listContainers({ all: true }))
			containers.push(
				normalize(await this.docker.getContainer(c.Id).inspect()),
			);
		return inventory.parse({ mode: "runtime", containers, networks });
	}
}
export class Mock implements Adapter {
	constructor(private data: Inventory = demo) {}
	async discover() {
		return inventory.parse(this.data);
	}
}
const demo = inventory.parse({
	mode: "demo",
	networks: ["frontend", "backend", "storage"].map((name, i) => ({
		id: name,
		name,
		driver: "bridge",
		subnets: [`172.${18 + i}.0.0/16`],
		gateways: [`172.${18 + i}.0.1`],
	})),
	containers: [
		["api", 8080, [0, 1], ["postgres", "redis"]],
		["postgres", 5432, [2], []],
		["web", 3000, [0], ["api"]],
		["redis", 6379, [1], []],
		["worker", 9000, [1, 2], ["redis"]],
		["scheduler", 9090, [1], []],
	].map((row) => {
		const [name, target, groups, dependencies] = row as [
			string,
			number,
			number[],
			string[],
		];
		return {
			id: name,
			name,
			service: name,
			project: "shop",
			dependencies,
			state: name === "scheduler" ? "exited" : "running",
			health: name === "scheduler" ? "unknown" : "healthy",
			ports: [{ target, published: name === "postgres" ? 5433 : undefined }],
			memberships: groups.map((i) => ({
				network: ["frontend", "backend", "storage"][i],
				aliases: [name],
				ip: `172.${18 + i}.0.${groups.length + (target % 100) + 2}`,
			})),
		};
	}),
});
