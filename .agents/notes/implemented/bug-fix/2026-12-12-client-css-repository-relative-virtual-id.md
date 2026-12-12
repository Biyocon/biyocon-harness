# Agent Note: Name client CSS modules by their repository-relative path

Status: implemented

English | [中文](2026-12-12-client-css-repository-relative-virtual-id.zh.md)

## Problem

The shared client preset in `packages/client/tsdown.client.ts` compiles CSS Modules through a virtual module whose id was the stylesheet's absolute path, `\0dsh-css:<absolute path>.mjs`. Rolldown prints virtual ids verbatim in the bundle's `//#region` comments, so every client archive published the checkout location of the machine that built it. A delivery candidate built from `36e1966a29` carried the path in 76 region comments across 30 client archives, including the Windows user directory. The archives were therefore not reproducible across checkouts, and repacking a candidate meant normalizing the comments by hand.

## Decision

The `dsh-css-modules-inline` plugin now spells the virtual id relative to the repository root with forward slashes, `\0dsh-css:packages/client/<package>/src/.../X.module.css.mjs`, and its `load` hook resolves the id back against the repository root before it registers the watch dependency and reads the stylesheet. The prefix and the `.mjs` suffix that keeps the id away from tsdown's own CSS pipeline are unchanged, as are the compiled class map, the injected style tag, and the source map path transform. A stylesheet on another Windows drive has no relative form and keeps its absolute spelling.

## Alternatives considered

**Strip region comments from client bundles.** Rejected because the comments help when reading a served bundle and the leak comes from one id, not from the comments themselves.

**Post-process archives at pack time.** Rejected because it repairs the symptom after the build, leaves local builds different from packed ones, and would have to know every place an id can surface.

**Use the bare import specifier as the id.** Rejected because two packages can import stylesheets with the same relative specifier; the id must stay unique per physical file.

## Consequences

Client bundles built from different checkouts carry the same region comments. A rebuild of all 34 client bundles on Windows produced 72 `dsh-css` regions, all repository-relative, and no bundle or source map contained the checkout path. `scripts/client-bundle-css.spec.ts` pins the repository-relative id for a real stylesheet and checks that `load` still watches the physical file; the test fails against the previous preset. The existing watch-graph tests in `client-bundle-css.spec.ts` and `client-bundle-purity.spec.ts` pass unchanged, including the case of a stylesheet outside the repository.
