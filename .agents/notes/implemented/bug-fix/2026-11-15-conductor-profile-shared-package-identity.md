# Agent Note: Share host packages with an installed Conductor profile

Status: implemented

English | [中文](2026-11-15-conductor-profile-shared-package-identity.zh.md)

## Problem

Installing the rc.7 Conductor host bundle with `dsh plugin --profile web add` placed second physical copies of host packages under the profile. The profile's hoisted linker deduplicated packages within that installation but could not share module instances with the installed CLI. A profile-local `dsh-scope` used a different private scope symbol, so session creation rejected the host agent's scope. Sharing only that module exposed the same problem in `dsh-tools`: its private scheduler symbol was absent from the host registry during a Conductor tool call. Read-only history replay did not exercise either path.

## Decision

The [host bundle](../../../../packages/conductor/conductor-host-rc7/README.md) directly installs only `dsh-conductor`, `dsh-tool-conductor` and `dsh-conductor-presets`. Packages already supplied by the host are peer dependencies, including the preset package's `dsh-scope`, `dsh-skill-filesystem` and `schemastery` imports and the tool package's `schemastery` import. The generated profile keeps `autoInstallPeers: false`; Node resolves these peers through the installation's existing `profiles/node_modules` fallback, which points to the host's package instances. A host missing a compatible peer cannot provide this bundle's runtime.

## Alternatives considered

**Rewrite profile `node_modules` after installation.** Replacing package-manager output with junctions made a diagnostic run pass, but a later `pnpm` operation would recreate the copies and the repair would depend on filesystem privileges and mutation order.

**Make private symbols global.** Changing `dsh-scope` and `dsh-tools` symbols would treat two module instances as one while leaving their other process-local state separate. The same package-identity problem could recur in another service.

**Install every host capability as a direct bundle dependency.** This gave the profile its own complete dependency tree, but the running app already owns those services. Pnpm's per-profile deduplication does not join them to the app's module cache.

## Consequences

The Conductor package requires compatible rc.7 host peers and a profile that does not auto-install them. Pnpm can warn about peers because its isolated profile project does not model the runtime fallback; that warning alone does not establish whether the host supplies them. A missing or incompatible host capability must be rejected by composition and the pinned-upstream compatibility gate, not silently replaced by another copy. The top-level `verify-conductor-pack` gate rejects direct dependencies on shared host packages in the host bundle and its three Conductor packages.

A clean tarball rehearsal installed the bundle and its three Conductor dependencies into a fresh profile, with no profile-local copies of shared `@deepseek-ai` packages. Its keyless Web run created a Conductor session, completed a Gate A owner question, retained the accepted answer after reload, and read the same six session files after a cold restart without changing their hashes or re-dispatching the run. This validates the rc.7 packed owner-answer path; a newer upstream host still needs its separate pinned compatibility test.
