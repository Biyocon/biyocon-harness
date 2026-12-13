# Agent Note: Name client CSS modules by their repository-relative path

Status: implemented

English | [中文](2026-12-12-client-css-repository-relative-virtual-id.zh.md)

## Problem

The shared client preset in `packages/client/tsdown.client.ts` compiles CSS Modules through a virtual module whose id was the stylesheet's absolute path, `\0dsh-css:<absolute path>.mjs`. Rolldown prints virtual ids verbatim in the bundle's `//#region` comments, so every client archive published the checkout location of the machine that built it. A delivery candidate built from `36e1966a29` carried the path in 76 region comments across 30 client archives, including the Windows user directory. The archives were therefore not reproducible across checkouts, and repacking a candidate meant normalizing the comments by hand.

## Decision

The `dsh-css-modules-inline` plugin now spells the virtual id relative to the repository root with forward slashes, `\0dsh-css:packages/client/<package>/src/.../X.module.css.mjs`, and its `load` hook resolves the id back against the repository root before it registers the watch dependency and reads the stylesheet. The prefix and the `.mjs` suffix that keeps the id away from tsdown's own CSS pipeline are unchanged, as are the compiled class map, the injected style tag, and the source map path transform. A stylesheet outside the repository has no location-free spelling (`../` segments, or an absolute path on another Windows drive), so `resolveId` fails the build with an error naming the file; no client package imports one today.

## Alternatives considered

**Strip region comments from client bundles.** Rejected because the comments help when reading a served bundle and the leak comes from one id, not from the comments themselves.

**Post-process archives at pack time.** Rejected because it repairs the symptom after the build, leaves local builds different from packed ones, and would have to know every place an id can surface.

**Use the bare import specifier as the id.** Rejected because two packages can import stylesheets with the same relative specifier; the id must stay unique per physical file.

**Name a stylesheet outside the repository by a hash of its path.** Rejected because the hash still varies with the build location, and no client package imports such a stylesheet.

## Consequences

Client bundles built from different checkouts carry the same region comments. A rebuild of all 34 client bundles on Windows produced 72 `dsh-css` regions, all repository-relative, and no bundle or source map contained the checkout path. `scripts/client-bundle-css.spec.ts` pins the repository-relative id for a real stylesheet, checks that `load` still watches the physical file, and checks that a stylesheet outside the repository is rejected; the first test fails against the previous preset. The watch-graph test in `client-bundle-purity.spec.ts` passes unchanged. A build that imported a CSS Module from outside the repository, which previously worked, now fails and must move the stylesheet into the repository.
