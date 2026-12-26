# Diagnostic rules

Confidence describes the evidence behind the observation. It cannot establish causality. Scan uses Compose dependency labels when available. Diagnose supplies an explicit pair. TCP port findings require a requested port and at least one declared TCP target.

## CTR-001 · Container stopped

The container cannot accept new connections in its current state. One-shot jobs may have finished normally.

## CTR-002 · Unhealthy container

Docker reports a failing health check. Health checks can fail independently of networking.

## CTR-003 · Container restarting

Repeated starts can interrupt connections. The underlying reason is unknown.

## NET-001 · No shared network

Direct service discovery may fail across separate networks. Published ports or other routes may work.

## CMP-001 · Compose network mismatch

Dependent services have no common configured network. Dependencies do not imply traffic. Overrides may change membership.

## NET-002 · Missing network alias

The service name is absent from the reported network aliases. Container names and custom DNS may still resolve.

## NET-003 · Overlapping subnets

Overlapping address ranges can make routing ambiguous. Separate routing domains may be intentional.

## NET-004 · Internal networks only

Internal networks restrict external access. Local peers may still communicate.

## DNS-002 · Unknown destination hostname

The name does not identify a unique discovered resource. External records and scaled services may resolve.

## DNS-001 · Name lookup failed

The source resolver could not resolve this name. Transient resolver failures are possible.

## TCP-001 · Connection refused

A TCP connection was explicitly refused. A policy may actively reject connections.

## TCP-002 · Connection timed out

The connection did not complete in time. A timeout alone cannot identify a firewall.

## TCP-003 · Possible incorrect port

The requested port differs from declared targets. Undeclared ports can be open.

## CMP-003 · Host port used for a peer

The port matches a host publication instead of a declared target. Additional listeners may exist.

## CMP-002 · Invalid external network

External networks cannot define local driver or IPAM options. Existence is not checked offline.
