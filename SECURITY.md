# Security model

Docker daemon privileges can grant control of the host. Run as an authorized user on a trusted single-user machine. Do not expose the local server through a reverse proxy, SSH tunnel or public port. Any local process that can reach it can use the API, including requesting an active probe. Stop the server when done.

The client selects the macOS user socket if present, /var/run/docker.sock on Unix, or the Windows Docker Desktop pipe. NETWORKEXPLAIN_HOST explicitly selects a unix:// or npipe:// path, or an authorized https://host:port endpoint (default 2376). Use a trusted certificate and a properly restricted endpoint. Plain HTTP and credentials in URLs are rejected. Docker contexts and custom mTLS key handling are outside this release.

The browser talks to Fastify on 127.0.0.1 only. Exact Host, Origin when present, fetch metadata and JSON checks reduce cross-site requests and DNS rebinding. There is no generic Docker proxy or browser filesystem endpoint. POST Compose accepts content up to 512 KiB. Only analyze trusted projects. Complex YAML can consume CPU and memory.

Inspection is passive. Docker inspect includes sensitive data in its response to the local process. The adapter immediately selects only identifiers, lifecycle, network and relevant Compose metadata. It never exports raw inspect, environment, logs, commands or arbitrary labels. CLI Compose interpolation reads only explicitly selected names. Never put credentials in resource names or interpolation inputs. Reports include IPs, host ports, aliases, service names and subnet details. Redact those before public posting.

Active requests require --active, a checked consent box or active=true in the local API. They run a fixed argument array via Docker exec under the source container's configured user. Only use trusted containers with a trustworthy Node binary and resolver. A compromised source can falsify exit codes or run its own code. DNS queries can leave the network. The first returned IP must match the discovered target before TCP. Address reuse or overlapping networks may affect attribution. The probe does not authenticate the destination.

The application never pulls images, creates temporary containers, applies recommendations or sends analytics. Docker exec has no portable kill operation. Cancellation stops waiting and closes the stream. A started program may continue until its own deadline, with extra time for Docker transport. Tests use disposable containers only when a fixture image exists.

Report vulnerabilities privately through GitHub security advisories when enabled, or request a private contact from the maintainer without posting exploit details or credentials.
