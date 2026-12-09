# Agent Note: Conductor core dependency inventory

Status: proposed

English | [中文](2026-11-05-conductor-core-dependencies.zh.md)

## Problem

Biyocon Harness stays on its rc.7 foundation; the owner has dropped the upstream-sync track of [#68](https://github.com/Biyocon/biyocon-harness/issues/68). A later extraction should package Conductor as an independent DSH plugin for a newer DeepSeek Harness. Existing Conductor-driven changes outside `packages/conductor/*` and the separate `ui-conductor-subagent` package make that extraction non-trivial. The inventory below records the merged source dependencies at `c1a6877f9215b3fc973aaed5247d07d6e8f6dab5`, rather than promising compatibility with an unknown newer host.

## Proposal

Keep new Conductor code in `packages/conductor/*` and separate UI plugin packages. Avoid editing agent-loop, subagent, workflow, llm, system-prompt, tools, client-runtime and other shared packages. When a shared change is necessary, make it small and generally useful, record each changed source file, purpose and PR number in this inventory, and keep the dependency direction one-way: core never imports Conductor. A new core change must have an explicit general extension-point rationale and focused tests. The inventory is an extraction checklist, not a mandate to retrofit existing code or to sync upstream.

### Merged dependencies and planned extension

Entries enumerate non-Conductor source files in the relevant merged PR diffs. Generated catalogs, READMEs, tests, fixtures, snapshots and example wiring follow their owning source change; runtime-consumed catalogs and direct manifest or TypeScript project bindings are recorded below. Biyocon-wide branding/localization and unrelated fixes are excluded. A future extraction must inspect current target APIs and the full PR diffs before carrying any entry across.

| PR | Files outside Conductor packages | Purpose / extraction concern |
|---|---|---|
| [#5](https://github.com/Biyocon/biyocon-harness/pull/5) | `packages/core/session/src/known-event-types.ts`; `packages/subagent/subagent/src/child-agent.ts`; `packages/subagent/subagent/src/index.ts`; `packages/subagent/subagent/src/types.ts`; `packages/subagent/subagent-acp/src/index.ts`; `packages/subagent/subagent-fork-in-process/src/index.ts`; `packages/subagent/subagent-in-process-driver/src/index.ts`; `packages/subagent/subagent-spawn-in-process/src/index.ts`; `packages/workflow/workflow/src/runtime-types.ts`; `packages/workflow/workflow-worker-thread/src/host.ts`; `packages/workflow/workflow-worker-thread/src/index.ts`; `packages/workflow/tool-ralph/src/index.ts` | Initial Conductor checkpoint recognition; trusted child tool guard and workflow-to-child composition; Ralph integration. Preserve these as generic extension points or replace them in the target harness. |
| [#6](https://github.com/Biyocon/biyocon-harness/pull/6) | `packages/sandbox/sandbox/src/classification.ts`; `packages/sandbox/sandbox/src/index.ts`; `packages/sandbox/sandbox-local/src/index.ts`; `packages/sandbox/sandbox-local/src/profiles.ts`; `packages/shell/bash-sandbox/src/helpers.ts`; `packages/shell/bash-sandbox/src/index.ts`; `packages/shell/pwsh-sandbox/src/helpers.ts`; `packages/shell/pwsh-sandbox/src/index.ts`; `packages/terminal/terminal-bash/src/index.ts`; `packages/subagent/subagent/src/index.ts`; `packages/subagent/subagent/src/types.ts`; `packages/subagent/subagent/src/out-of-process.ts`; `packages/subagent/subagent-acp/src/index.ts`; `packages/subagent/subagent-fork-in-process/src/index.ts`; `packages/subagent/subagent-in-process-driver/src/index.ts`; `packages/subagent/subagent-spawn-in-process/src/index.ts`; `packages/workflow/workflow/src/runtime-types.ts`; `packages/workflow/workflow-worker-thread/src/host.ts`; `packages/workflow/workflow-worker-thread/src/index.ts`; `packages/workflow/tool-ralph/src/index.ts` | Generic quality-command confinement, network/file enforcement reporting, child and workflow capability propagation. Check target-harness sandbox semantics before extraction. |
| [#20](https://github.com/Biyocon/biyocon-harness/pull/20) | `packages/client/ui-agent-preset/src/client/locales.ts` | Hard-codes the `conductor` preset key and EN/DA display copy. Move its localized name and description into plugin-owned preset metadata and let the generic preset UI consume optional entries. |
| [#45](https://github.com/Biyocon/biyocon-harness/pull/45) | `packages/core/session/src/known-event-types.ts`; `packages/client/ui-subagent/src/client/index.ts`; `packages/client/ui-subagent/src/client/SubagentCatalogAction.tsx`; `packages/workflow/tool-ralph/src/index.ts` | Generated projection of `conductor/child`; generic child-catalog presentation slot used by the separate Conductor UI plugin; Ralph observer lifecycle. Regenerate the event catalog when extracting Conductor. |
| [#53](https://github.com/Biyocon/biyocon-harness/pull/53) | `packages/core/session/src/known-event-types.ts` | Generated projection of `conductor/owner-continuation-consumed`, `conductor/owner-question-created`, `conductor/owner-response-recorded`, and `conductor/owner-terminal-rejection` from the merged event declarations. |
| [#54](https://github.com/Biyocon/biyocon-harness/pull/54) | `packages/interaction/user-questions/src/index.ts`; `packages/interaction/user-questions/src/types.ts`; `packages/host/apiproxy/src/api-proxy.ts`; `packages/host/apiproxy/src/api/events.schema.ts`; `packages/host/apiproxy/src/api/questions.schema.ts`; `packages/host/apiproxy/src/question-requests.ts`; `packages/client/ui-user-questions/src/client/ConductorOwnerPanel.tsx`; `packages/client/ui-user-questions/src/client/ConductorOwnerPanel.module.css`; `packages/client/ui-user-questions/src/client/ConductorOwnerReceipt.tsx`; `packages/client/ui-user-questions/src/client/QuestionComposer.tsx`; `packages/client/ui-user-questions/src/client/QuestionTakeover.tsx`; `packages/client/ui-user-questions/src/client/conductor-owner-history.ts`; `packages/client/ui-user-questions/src/client/contract/slots.ts`; `packages/client/ui-user-questions/src/client/index.ts`; `packages/client/ui-user-questions/src/client/locales.ts`; `packages/core/session/src/known-event-types.ts` | Typed owner intent/answer, durable acceptance and RPC validation, owner panel/receipt, and generated projection of `conductor/owner-response-acknowledged`. This is the largest domain-specific host/UI coupling; extract UI into its own plugin and retain only generic question extension points. |
| [#64](https://github.com/Biyocon/biyocon-harness/pull/64) | `packages/core/agent-loop/src/agent.ts`; `packages/core/agent-loop/src/index.ts`; `packages/core/agent-loop/src/tool-calls.ts`; `packages/core/agent/src/index.ts`; `packages/llm/llm/src/index.ts`; `packages/llm/llm/src/types.ts`; `packages/llm/llm-deepseek/src/adapter.ts`; `packages/subagent/subagent/src/index.ts`; `packages/subagent/subagent/src/types.ts`; `packages/subagent/subagent-fork-in-process/src/index.ts`; `packages/subagent/subagent-in-process-driver/src/index.ts`; `packages/subagent/subagent-spawn-in-process/src/index.ts`; `packages/workflow/workflow/src/runtime-types.ts`; `packages/workflow/workflow-worker-thread/src/host.ts`; `packages/workflow/workflow-worker-thread/src/index.ts` | Generic `reservedSessionId`, cumulative `maxOutputTokens` including reasoning, provider capability checks, per-call loop enforcement, DeepSeek route guarantee, workflow child prompt and token cap. Required by critic identity/budget; do not make the core import Conductor to preserve it. See [the owning decision](../../implemented/architecture/2026-11-02-reserved-child-identity-and-output-token-limit.md). |
| [#71](https://github.com/Biyocon/biyocon-harness/pull/71) | `packages/interaction/user-questions/src/types.ts`; `packages/client/ui-user-questions/src/client/ConductorOwnerPanel.tsx` | Owner continuation metadata and panel presentation for v5 critic runs; follow the #54 extraction seam. |
| In review [#88](https://github.com/Biyocon/biyocon-harness/pull/88) | `packages/client/runtime/src/client/sessions/manager.ts` | Generic catalog refresh after a child's late `subagent` identity projection, using host-owned lineage and existing debounce/in-flight handling. Discovered through the Conductor critic scenario; applies to all descriptor-backed children, with no Conductor import. Retain equivalent membership invalidation in an extracted plugin's host. |
| Planned [#75 phase 1](../feature/2026-11-05-conductor-analysis-claim-verification.md) | `packages/core/system-prompt/src/index.ts`; `packages/core/tools/src/index.ts`; `packages/web/tool-web/src/search.ts` (proposed locations) | Generic typed `PromptSection.requiresTools` and effective tool-name view, with web guidance associated to actual capabilities. No code has shipped; separate implementation PR and owner order required after this inventory merges. |

The historical `packages/extensions/tool-cordis/src/api-catalog.ts`, `packages/extensions/cordis-client-runner/src/client/slot-catalog.ts` and `packages/core/session/src/known-event-types.ts` are generated projections, not direct registrations. `scripts/gen-persistence-catalog.ts` generates the event set from `SessionEventMap` declaration merges; extraction first needs the generator change below, then regeneration for the installed package set. The API and slot catalogs also require regeneration. #64's generic implementation remains a dependency because Conductor's critic uses its identity and budget guarantees. Existing owner UI in `ui-user-questions` should move into its own plugin.

### R1 required-event admission

The generic host extension in PR [#115](https://github.com/Biyocon/biyocon-harness/pull/115) implements the required-bundle rule without core importing Conductor. These are active extraction dependencies, not an upstream compatibility claim.

| File | Purpose |
| --- | --- |
| `packages/core/session/src/index.ts` | Config admission before activation, fiber-owned reference counts, rejection before required-event append/publication and live-history rechecks after registration changes. |
| `packages/session/session-persistence/src/coordinator.ts` | Refusal before cold reconstruction/recovery/publication and rechecks for retained/live views; `StoredSuffix.requiredPrefixEvents` prevents watermark bypass. |
| `packages/session/session-persistence-sqlite/src/index.ts` | Grouped required-prefix type/sequence witnesses for seek reads, without decoding prefix payloads. |
| `packages/boot/app-boot/src/profile.ts` | Validate/combine explicit bundle `sessionEventTypes`, exclude transitive/patch grants and supply ordinary session Config before activation; exclude only literal `disabled: true`, preserving expression rows. |
| `apps/cli/src/profile-boot.ts`; `apps/cli/src/dump-config.ts` | Apply the same bundle admission to boot/reload and configuration dumps. |
| `scripts/gen-persistence-catalog.ts` | Generic manifest flag `dsh.sessionEventRegistration` excludes optional-package events from unconditional runtime admission while preserving the documentation catalog. |
| `scripts/gen-cordis-catalog.ts` | Generate the event-registration API/docs and point non-operation projection availability at its package README. |

The [decision and supersession audit](../../implemented/architecture/2026-11-13-plugin-required-session-events.md) retain the format and unavailable-run rules. The generated `known-event-types.ts` no longer grants Conductor admission; its explicit host-bundle manifest owns all seven declarations.

### Package/bundle coupling

| Package path | Current binding | Plugin extraction |
|---|---|---|
| `packages/bundle/base/cordis.patch.yml` | The shipped base bundle mounts `@deepseek-ai/dsh-conductor` as `conductor-presentation`, registering child and unavailable-run projections independently of the agent preset. | Move this row to an optional Conductor bundle, loaded before Conductor views need these projections. |
| `packages/bundle/base/package.json` | Requires `@deepseek-ai/dsh-conductor` for that base-bundle mount. | Make the optional Conductor bundle own the dependency; keep the base bundle Conductor-free. |
| `packages/bundle/web-app/cordis.patch.yml` | The shipped Web bundle unconditionally mounts `@deepseek-ai/dsh-client-ui-conductor-subagent` as `ui-conductor-subagent` ([#45](https://github.com/Biyocon/biyocon-harness/pull/45)). | Move the UI mount to the optional Conductor bundle alongside its host presentation mount. |
| `packages/bundle/web-app/package.json` | Requires the Conductor UI plugin for that Web-bundle mount ([#45](https://github.com/Biyocon/biyocon-harness/pull/45)). | Move the dependency to the optional Conductor bundle so the generic Web bundle can load without Conductor. |
| `packages/client/ui-user-questions/package.json`; `packages/client/ui-user-questions/tsconfig.json` | The shared question UI has a Conductor peer/dev dependency and a TypeScript project reference to `packages/conductor/conductor` ([#54](https://github.com/Biyocon/biyocon-harness/pull/54)). | Move owner-specific components and their dependency/reference to a separate Conductor UI plugin; keep generic questions free of Conductor imports. |
| `tsconfig.base.json` | Source path aliases resolve Conductor types and the Conductor UI plugin; invariant and source include globs also cover `packages/conductor/*`. | Remove Conductor-specific aliases and globs from the host compiler configuration; compile the extracted packages through their own project configuration. |
| `tsconfig.client.json` | References the `ui-conductor-subagent` project in the generic client build. | Move that project reference to the optional Conductor UI build. |
| `tsconfig.host.json` | References all three Conductor projects and includes Conductor browser tests in the generic host program. | Move project references and test inclusion to the plugin integration build. |
| `examples/package.json` | Makes `dsh-conductor`, `dsh-conductor-presets` and `dsh-tool-conductor` mandatory example-workspace dependencies. | Put Conductor examples and their dependencies in an optional plugin example workspace; keep the generic examples independent. |
| `scripts/gen-persistence-catalog.ts` | `collectLogEvents()` scans only `packages/*/*/src/**/*.ts`, and `packageNameFor()` derives ownership from that in-repo path. An extracted plugin's required events would be absent from `known-event-types.ts` and rejected during replay. | Discover event declarations through explicit installed-plugin inputs, resolve ownership from their package manifests, and regenerate the strict known-event set for each assembled distribution. If plugins can be installed after host build, add a validated event registration step before session read; never silently accept unknown required events. |

### Repository tooling and examples

| Path | Current binding | Plugin extraction |
|---|---|---|
| `scripts/gen-tool-catalog.ts` | Imports and mounts `dsh-tool-conductor` to generate its tool catalog entry. | Load catalog contributors from installed plugins; remove the generic script's direct Conductor import. |
| `scripts/gen-cordis-catalog.ts` | Hard-codes descriptions for Conductor owner test composition values. | Move those descriptions with the plugin or supply them through generic catalog metadata. |
| `scripts/check-workspace-constraints.ts` | Requires Conductor's hashed persistence chunk in its published package files. | Move this package-specific packaging assertion to the Conductor release checks. |
| `knip.json`; `scripts/ui-locales.spec.ts`; `scripts/translation-pairing.manifest.json` | Name Conductor example fixtures, built-in preset metadata and generated skill assets. | Move fixture and preset checks with plugin examples; update the generic pairing exclusions when asset generation moves. |
| `scripts/type-equiv.manifest.json`; `scripts/verify-package-readme-model-experience.ts` | Pin Conductor type-to-doc mappings and Conductor README exceptions. | Move mappings and documentation checks with plugin docs; remove host-only exceptions. |
| `examples/headless-agent/conductor*.cordis.snapshot.yml` | Assemble Conductor-specific replay examples and their fixtures. | Ship them in the optional plugin integration examples alongside their dependencies. |

### App-level coupling

The `apps/` scan covers executable wiring, packaging, documentation and test evidence. These are app bindings rather than core-package imports; extraction must move or replace them without making the host depend on Conductor.

| App paths | Current binding | Plugin extraction |
|---|---|---|
| `apps/cli/scripts/source-launch.ts` | Calls `generateConductorSkills()` before CLI boot. | Let a Conductor bundle install its resources; leave generic source launch unaware of Conductor. |
| `packages/conductor/conductor-presets/scripts/prepare-assets.ts` | Copies `.agents/conductor/{README.md,roles/,templates/}` and `.agents/skills/conductor-*/` into `packages/conductor/conductor-host-rc7/presets/conductor/skills/`. | Publish the assets from the Conductor package through skill registration or a bundle-owned asset step. |
| `apps/cli/tsdown.config.ts` | Runs the same generator after CLI build. | Move the asset step to the Conductor package build/bundle. |
| `packages/conductor/conductor-presets/presets/conductor/agent.cordis.yml`; `packages/conductor/conductor-presets/presets/conductor/preset.yml` | Define the shipped composition, prompt, skill source and display metadata. | Ship a bundle entry and preset metadata in the plugin package, discovered through the generic preset loader. |
| `apps/cli/package.json` | Makes `dsh-conductor-presets` and `dsh-tool-conductor` mandatory CLI dependencies and packs `config/`. | Install an optional Conductor bundle and preset independently. |
| `apps/cli/composition.md`; `apps/cli/reference/README.md`; `apps/cli/reference/README.zh.md` | Document built-in Conductor composition and launch-time assets. | Generate composition from installed bundles and document Conductor in its package. |
| `apps/cli/tests/conductor-assets.e2e.ts`; `apps/cli/tests/conductor-source-launch.spec.ts`; `apps/cli/tests/generate-conductor-skills.spec.ts`; `apps/cli/tests/fixtures/source-launch-fixture.ts` | Assert CLI-owned asset copying and source launch; the fixture imports `conductor-presets` source. | Move asset/bundle tests with Conductor; retain generic bundle-loading coverage in CLI. |
| `apps/cli/tests/web-agent-presets.e2e.ts`; `apps/web/tests/agent-preset-authoring.e2e.ts`; `apps/web/tests/agent-preset-selection.e2e.ts` | Assume Conductor is present in the built-in preset catalog and browser UI. | Test plugin installation and optional preset discovery. |
| `apps/web/tests/conductor-owner.e2e.ts`; `apps/web/tests/conductor-critic.e2e.ts`; `apps/web/tests/snapshots/conductor-critic/*`; `apps/web/tsconfig.json` | Import Conductor types and adapters, include browser scenarios, and pin critic output. | Move Conductor browser tests, critic goldens and their TypeScript inclusion to the plugin integration suite. |
| `apps/web/tests/snapshots/agent-preset-authoring/created.expected.md`; `apps/web/tests/snapshots/agent-preset-authoring/damaged.expected.md`; `apps/web/tests/snapshots/agent-preset-authoring/section.expected.md`; `apps/web/tests/snapshots/agent-preset-selection/danish-presets.expected.md`; `apps/web/tests/snapshots/agent-preset-selection/menu.expected.md`; `apps/web/tests/snapshots/conductor-owner/da-DK-accepted-receipt.expected.md`; `apps/web/tests/snapshots/conductor-owner/da-DK-waiting.expected.md`; `apps/web/tests/snapshots/conductor-owner/en-US-accepted-receipt.expected.md`; `apps/web/tests/snapshots/conductor-owner/en-US-proposal-receipt.expected.md`; `apps/web/tests/snapshots/conductor-owner/en-US-proposal.expected.md`; `apps/web/tests/snapshots/conductor-owner/en-US-rejected-receipt.expected.md`; `apps/web/tests/snapshots/conductor-owner/en-US-waiting.expected.md` | Pin built-in preset and owner-card output. | Keep optional-plugin snapshots with its integration suite; re-record the generic app baseline. |

The scan found no Conductor reference in `apps/cli/src` or `apps/web/src`. The snapshot paths are evidence, not runtime dependencies.

## Alternatives considered

**Sync the fork first.** Rejected by the owner. A newer upstream would move the baseline while this dependency inventory is being established and could hide what is Conductor-specific.

**Treat every non-Conductor file in a PR as a core dependency.** Rejected because generated catalogs, snapshots, tests and broad localization are evidence or projections, not code that the extracted plugin must require. The source-file list still makes the runtime and host/UI couplings reviewable.

**Copy current core changes into a future host.** Rejected as a default: the target may already provide equivalent extension points. Compare capabilities and tests first, then retain only a small generic gap; never add a core-to-Conductor import.

## Acceptance criteria

The owner can locate each listed source file and merged PR, identify the generic versus Conductor-specific reason for the change, and see the planned `requiresTools` entry without treating it as shipped. A later Conductor PR updates this inventory whenever it changes a shared source file, with file, purpose and PR number; a future extraction checks the one-way import direction and maps each retained capability to the newer host.

## Risks

This is a first inventory from merged diffs, not proof that every changed line remains necessary on current master or a future host. Some files contain mixed generic and Conductor-specific behavior. The owner-card UI/RPC changes and direct session event registrations present the clearest extraction work. No upstream sync or phase-1 implementation follows from this note.

### rc.7 host-bundle implementation

Implementation [#112](https://github.com/Biyocon/biyocon-harness/pull/112): `packages/boot/app-boot/src/profile.ts` and `src/index.ts` add generic package-contained preset roots and one-time profile bundle extraction migrations; `packages/preset/agent-presets/src/discovery.ts` refuses duplicate system ids. `apps/cli/src/profile-boot.ts` combines roots and supplies Biyocon’s explicit bundle and migration identity. These shared packages import no Conductor code. The [implementation decision](../../implemented/architecture/2026-11-12-conductor-rc7-host-bundle.md) owns the behavior.
