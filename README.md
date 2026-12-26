# NetworkExplain

Understand why your containers cannot communicate. Inspect Docker, check Compose files offline and trace a connection from a source container. No account, telemetry or hosted service is required.

![NetworkExplain demo showing six containers, three networks and two findings](https://raw.githubusercontent.com/swarupcs/networkexplain/main/docs/demo.png)

The screenshot shows the built-in demo. The API and PostgreSQL have no common network. Membership lines show configuration. A successful probe line appears only after an active check or a labeled simulation.

## Install from source

Use Node.js 22.13+ and pnpm 11.25.0. From a terminal with Git and npm installed, run

```sh
git clone https://github.com/swarupcs/networkexplain.git
cd networkexplain
npm install -g pnpm@11.25.0
pnpm install --frozen-lockfile
pnpm build
npm pack
npm install -g ./networkexplain-0.1.0.tgz
networkexplain ui --demo
```

Open http://127.0.0.1:4789 and select **Diagnostics**. Try api → postgres on TCP 5432, first passively and then with simulated probes. Open **Topology** to see the last result. Refresh clears that observation. Stop the server with Ctrl+C. You can also use `node dist/cli.cjs` in place of the installed command.

After an authorized npm release, the installation command will be `npm install -g networkexplain`. Check the package owner before installation.

## Investigate a project

```sh
networkexplain compose -f examples/isolated.yml
networkexplain doctor
networkexplain scan
networkexplain inspect api
networkexplain topology --host --json
networkexplain diagnose api web:8080
networkexplain rules
networkexplain report --format json > report.json
networkexplain ui --port 4789
```

Choose actual names from scan. Unique service names and aliases also work. Scan evaluates configured dependencies. Use diagnose for a particular pair. The local UI shows a snapshot until refreshed. Reports retain infrastructure identifiers, so review before sharing.

For an optional live exercise on your own Docker engine, start the example below. Docker Compose may download the Node image. Only the commands with `--active` authorize running a fixed Node program inside the trusted source container.

```sh
docker compose -p ne-demo -f examples/healthy.yml up -d
networkexplain diagnose api web --protocol dns --active
networkexplain diagnose api web:8080 --active --timeout 3000
docker compose -p ne-demo -f examples/healthy.yml down
```

Use the full container name if another project defines the same service. Probe timeouts range from 100 to 30000 ms. DNS must return an address belonging to the selected destination before TCP starts. The check opens and closes one socket without sending application data. Missing Node or unavailable exec returns unsupported. A refusal, timeout or lookup failure is separate from a skipped check.

## Compose examples

Run `networkexplain compose -f examples/<case>.yml`. The optional top-level `x-networkexplain` list specifies intended source, destination and TCP port for static checks. It never initiates traffic.

| Case | Expected observation |
| --- | --- |
| healthy | No passive finding |
| isolated | Dependent services on separate networks |
| wrong-port | TCP target differs from declared port |
| missing-alias | The requested name front differs from the configured frontend alias |
| unhealthy | Health check configured offline, Docker reports unhealthy after startup |
| host-port | Host port 18080 used instead of peer port 8080 |

Single-file analysis supports default, external and explicit networks, aliases, single short and long port mappings, depends_on, IPAM, health check presence and common network modes. Use `--env PORT,NETWORK` to explicitly expose non-sensitive shell variables for interpolation. Simple $VAR, ${VAR} and ${VAR:-fallback} syntax works in network names, aliases, network mode and port values. Missing values generate warnings. Service environment values, .env files, includes, profiles, port ranges and multi-file merges are outside this analyzer. Use Docker Compose config to validate the full spec. Static findings cannot prove runtime failure.

## Automation and limits

All commands are non-interactive. Global flags include `--non-interactive`, `--demo`, `--no-color`, `--debug`, `--json` and `--format json`. JSON output uses schemaVersion 1 and a mode and data envelope. Errors go to stderr. Exit 0 means a completed check even with findings, 1 means an operational failure, 2 means invalid input, and 130 means interruption. Check results and findings in automation.

Docker inspection requires privileged access. Use only trusted local environments. See [security](SECURITY.md) for sockets, explicit HTTPS endpoints and cancellation. Native Windows and macOS behavior needs verification. The current release targets Docker and Compose. No Kubernetes discovery, cloud service or automatic repairs are included.

## Development

The CLI embeds Fastify and a Vite-built React dashboard. Docker and Compose adapters normalize inputs for the same transport-independent rule engine. See [architecture](ARCHITECTURE.md), [rule reference](RULES.md), [contributing](CONTRIBUTING.md) and [roadmap](ROADMAP.md). Apache-2.0.
