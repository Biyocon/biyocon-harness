# Agent Note: Release the Conductor plugin as a private installer kit

Status: implemented

English | [中文](2026-12-13-conductor-plugin-release-kit.zh.md)

## Problem

The Conductor plugin passed stopgate 4a of the [portable-bundle proposal](../../proposed/architecture/2026-11-11-portable-conductor-bundle.md) and the offline delivery acceptance of a clean candidate built from `e7f3918e214e509a9e8e453e751bd9e085407c2d`, but it had no distribution. Its four packages depend on 27 Harness core packages, every package carries an `@deepseek-ai/*` name that Biyocon does not own on npm, and its Windows storage, read-only profile boot, client build-path and `conductor-ralph` protocol fixes exist only in this fork. The owner decided that the plugin is released on its own, from a separate plugin repository rather than upstream to deepseek-harness, and that other projects such as CustomAgents adapt to Conductor's public interfaces rather than the reverse.

## Decision

Conductor 0.1.0-rc.7 is published as a prerelease in the private repository [Biyocon/conductor-plugin](https://github.com/Biyocon/conductor-plugin). Source, tests and CI stay in this repository under `packages/conductor/`; the release repository holds only the README, release notes, license, installer, kit builder and acceptance record.

The release asset is one Windows x64 kit that reproduces the accepted installation byte for byte. It carries the 539 archives of the accepted candidate (200 rebuilt from the merged commit, 339 external archives unchanged), the loopback registry index and server, the bundled pnpm 11.7.0, and the installation and profile lockfiles as templates in which only the install root and the registry address are placeholders. The installer verifies every kit file against `SHA256SUMS.txt`, serves the archives through a loopback-only registry, installs with frozen lockfiles and `--ignore-scripts`, provisions the `conductor-4a` profile with the packed CLI, and writes a launcher that sets the plugin's own `DSH_HOME` and disables telemetry. It downloads nothing and never touches the default `~/.dsh`. The plugin's dsh home lives in the install folder's `dsh-home` subfolder, because the accepted profile lockfile refers to the kit archives by a path relative to it.

Windows x64 is supported. Linux is experimental and covered by CI only: it has not been accepted end to end, and the Landlock sandbox path for quality commands has not been exercised in an isolated machine. macOS is not supported. The [Council advice-receipt proposal](../../proposed/feature/2026-12-06-conductor-atomic-council-advice-receipts.md) is not part of the release. Relative to the 4a presets, exactly two preset files differ, the bounded `conductor-ralph` protocol and its asset manifest; the delivery receiver accepts only those two files with their committed hashes.

Conductor 0.1.0-rc.8 is published the same way from master `3756a4953d074f2f39ccd02a7884b827128a7a46`, with the [process exports](../feature/2026-12-14-conductor-rc8-process-exports.md) and the owner portrait. Its packages keep version 0.1.0-rc.7: they are never published to a registry, and the kit identifies every archive by SHA-256 and SHA-512 integrity. All 200 local archives are rebuilt from that commit and the 339 external archives are unchanged. The candidate passed the offline delivery acceptance on its first attempt, with rollback to the rc.7 installation, which reread its own zstd data unchanged; exactly the reviewed preset files differ, including the new owner portrait. The published zip has SHA-256 `3810b364b59b39659a2f7c42fe24b8b0c53c2cd716a92131ccf59f5ef185039f`, and an install from it reproduced the accepted installation.

## Alternatives considered

**Release upstream through deepseek-harness.** Rejected by the owner: the plugin must be releasable on its own and usable by other hosts.

**Publish the packages to npm under their current names.** Not possible. The repository's release workflow, inherited from upstream, publishes the `@deepseek-ai/*` names to the public npm registry with an `NPM_TOKEN`; this fork has no such secret and no publish rights to that DeepSeek-owned scope, and the fork-only fixes would not match the upstream versions published there.

**Rename every package to an owned scope and publish to npm.** Deferred. It touches more than 30 packages and needs a new acceptance, and the portable-bundle proposal ties a public release to owned names, license, provenance and secret audits and a host compatibility matrix.

**Move the Conductor source into its own repository.** Blocked until the Harness core it depends on is published under names Biyocon owns.

## Consequences

Users install from the kit instead of `npm install`, and each candidate needs a rebuilt kit from its accepted receiver with the release repository's `scripts/build-release-kit.py`. An install from the published zip into an empty folder reproduced the accepted 540 package-store directories, a byte-identical CLI and the same loopback registry request pattern, and the launcher ran with exit 0; the downloaded asset matched the tested zip (SHA-256 `ef8ef00b42d32a96f79d4c0415854fbc414310cd9367d290bbdf0e896453406b`). This is a private prerelease, not the public release the portable-bundle proposal describes: stopgate 4b, owned package names, the audits and the compatibility matrix remain open, and that proposal stays proposed.
