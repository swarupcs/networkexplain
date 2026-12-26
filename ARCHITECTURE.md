# Architecture

The root workspace owns dependencies, build tools and the sole public npm package. Private workspace modules use relative TypeScript imports. esbuild bundles local modules into dist/cli.cjs and leaves server dependencies to npm. Vite emits dist/web with local CSS, React Flow and ELK layout.

| Module | Responsibility |
| --- | --- |
| apps/cli | Commander, consent, terminal tables, errors and cancellation |
| apps/server | Fastify, loopback policy, API validation and static files |
| apps/dashboard | React, Tailwind, shadcn-style Button, TanStack Query and topology |
| packages/shared | Zod models, resource lookup and adapter contracts |
| packages/docker | Dockerode transport, inspect allowlist and labeled demo |
| packages/compose | Offline YAML normalization and configuration warnings |
| packages/core | Evidence collectors, diagnostic rules and deterministic graph |
| packages/probes | Source exec, DNS address check, socket deadline and result decoding |
| packages/reporter | Report validation and per-pair orchestration |

Each scan is a fresh snapshot. Docker resources may change between list and inspect. Retry on a race. Nodes use prefixed Docker IDs. Membership, publication and configured dependencies describe metadata. Only successful or failed checks add observation edges. The dashboard overlays the latest diagnosis in memory. The service keeps no history.

## API v1

Use the exact loopback address printed by the CLI. GET /api/v1/health returns server readiness and demo status. GET routes under /api/v1 also include containers, containers/:id, networks, topology, issues, rules and report. Report returns the validated inventory, findings and graph. Issues are passive. Set Content-Type to application/json for the following POST routes.

- /api/v1/diagnose accepts {"source":"api","destination":"web","port":8080,"protocol":"tcp","active":false,"timeout":3000}. DNS can omit port. The response includes checks, results, findings, mode and topology.
- /api/v1/compose/analyze accepts {"content":"services: {web: {image: nginx}}"} and returns a static inventory and findings.

Requests with unexpected fields on these POST envelopes are rejected. Responses use 400 for invalid inputs, 403 for origin or request policy, 404 for missing resources and 503 for unavailable operations.
