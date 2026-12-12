# Agent Note: Anchor Windows JSONL storage at a provisioned root

Status: implemented

English | [中文](2026-12-11-jsonl-windows-provisioned-storage-root.zh.md)

## Problem

On Windows the JSONL backend creates the storage root, project, and session directories durably by probing every path component from the drive root before publishing each missing directory with `MoveFileExW(..., MOVEFILE_WRITE_THROUGH)`. A host that runs Node under the permission model with read access limited to its own installation cannot read the drive root. In the packed rc.7 acceptance run in an offline Windows guest, the first session write therefore failed with `ERR_ACCESS_DENIED` and no session was saved. Granting read access to `C:\` is not a fix: Node 24 treats a granted directory as access to its contents, so the process could list the whole drive.

## Decision

`session-persistence-jsonl` accepts `windowsRequireExistingRoot` (default `false`, ignored on other platforms). With it set on Windows, a trusted launcher provisions and validates the storage root and its ancestors before Node starts, and the backend inspects only the root and its descendants. At plugin load the root must be an existing, listable directory that is not itself a directory link; a missing root fails with `ENOENT` and is not created. Materialization uses `lstat`, rejects a target outside the root, and rejects a directory link at or below the root with `ENOTDIR` before any staging directory is created. Staging siblings and write-through publication are unchanged. With the option off, directory creation, including following directory links, behaves exactly as before.

## Alternatives considered

**Grant Node read access to the drive root.** Rejected because Node's directory grant also permits listing and reading the drive, which defeats the restricted profile.

**Create directories with recursive `mkdir`.** Rejected because Windows offers no parent-directory fsync through Node; the staging-and-`MoveFileExW` path is what makes a new directory entry durable.

**Follow directory links below the provisioned root.** Rejected because the launcher validates only the fixed ancestor chain; a junction below the root could redirect session writes outside that validated tree.

**Enable the behavior by default.** Rejected because an ordinary first run creates an absent root; requiring a launcher would break every existing Windows installation.

## Consequences

A launcher that sets the option owns creating the root and validating its ancestors and must do so before the process starts; a missing root fails at load instead of on the first write. Junctions inside the root are refused for new materialization, so an alias project directory created as a junction stays readable but cannot receive a new session. `win32.spec.ts` covers on every host the provisioned path, ancestor-free probing, a missing root, links at and below the root, the unchanged default path that follows links, targets outside the root, root validation, and propagated inspection errors. A native-Windows block in `jsonl.spec.ts` covers load failure, persistence and reload in a fresh backend, and junction refusal. The packed rc.7 acceptance in an offline Hyper-V guest passed analysis, readback after restart, and refusal without the Conductor bundle with `compression: none`; the option has not yet been exercised with the default `zstd` compression.
