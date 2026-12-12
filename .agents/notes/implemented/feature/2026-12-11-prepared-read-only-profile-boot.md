# Agent Note: Prepared read-only profile boot

Status: implemented

English | [中文](2026-12-11-prepared-read-only-profile-boot.zh.md)

## Problem

Every `dsh --profile` launch repairs its profile before composition: it heals the `$DSH_HOME/profiles/node_modules` fallback links, normalizes installation-owned bundle tuples, applies bundle migrations, rewrites the empty root `cordis.yml`, lets the Loader write the tree back, and watches the user patch files. A host that runs a packed installation with Node's permission model, read-only access to the profile and session store, and no live reload cannot allow any of those writes. In the packed rc.7 acceptance run, a restart for readback therefore failed when the CLI tried to create existing directories and rewrite `cordis.yml`.

## Decision

A trusted one-shot launcher selects the mode with `DSH_PROFILE_BOOT_MODE=prepared-read-only` in the process environment. The CLI reads the variable before `.env` layers fill `process.env`, so a `.env` file cannot select it; any other non-empty value fails before the profile is read. In this mode:

- `validateProfilesModuleFallback` requires every fallback entry to be a link to its exact target and never creates or replaces one.
- `loadProfile` with `preparedReadOnly: true` requires an existing manifest whose bundle list is a string array that needs no normalization and whose applicable migrations are recorded; otherwise it throws without rewriting the manifest.
- The CLI requires the root `cordis.yml` to equal the shipped empty root instead of rewriting it.
- `boot` and `mountRootInclude` accept `readOnly`, which mounts a root Include whose `write()` throws.
- The CLI disables an `hmr` row when the composition has one and skips the user-patch watchers.
- On Windows, bundle preset roots resolve with `realpathSync.native` so path resolution reads no ancestor of the package directory.

The ordinary boot path is unchanged. The launcher owns the process's filesystem permissions; these checks reject a profile that is not prepared but do not replace the permission model.

## Alternatives considered

**Rely on the permission model alone.** Rejected because the first denied write would surface as an unrelated `ERR_ACCESS_DENIED` late in boot, after partial composition, instead of a precise preparation error before any plugin mounts.

**Repair the profile in the launcher and boot normally.** Rejected because the ordinary boot would still attempt the same writes on every start, including Loader write-back, so a read-only profile could never boot.

**A CLI flag instead of an environment variable.** Rejected because the mode is launcher-owned process state, not a user option; keeping it out of argv leaves the launcher flags and the app-argument boundary unchanged for users.

**Use `realpathSync.native` on Windows for every boot.** Rejected for now because the native call can spell mapped and substituted drives differently, which would change ordinary preset-root containment results without a need outside the restricted host.

## Consequences

A prepared host must provision the fallback links, migrations, and root file with the same installation before launch; an installation upgrade requires preparing the profile again. Live reload and Loader persistence are unavailable in this mode by design. Tests cover the boot-mode parser, read-only root Include write-back, fallback validation for missing, foreign, and real-directory entries, every rejected manifest case without rewrites, recorded migrations, and preset-root resolution in prepared mode. The packed rc.7 acceptance in an offline Hyper-V guest booted the prepared readback and control profiles read-only, with profile files and session stores unchanged.
