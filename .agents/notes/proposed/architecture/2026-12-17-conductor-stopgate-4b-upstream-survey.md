# Agent Note: Stopgate 4b survey against upstream dsh 0.3.0-rc.4

Status: proposed

English | [中文](2026-12-17-conductor-stopgate-4b-upstream-survey.zh.md)

## Problem

Stopgate 4b in the [portable bundle proposal](2026-11-11-portable-conductor-bundle.md) repeats the keyless installation, replay and absent-bundle checks on one pinned newer upstream Harness. Package installation alone is not compatibility evidence. Before building a thin upstream host bundle and an offline trial, the target's host services must be compared with what Conductor uses today, listed in the [core dependency inventory](2026-11-05-conductor-core-dependencies.md).

## Proposal

Pin upstream tag `dsh-v0.3.0-rc.4` at [`22a53e17f6`](https://github.com/deepseek-ai/deepseek-harness/tree/22a53e17f6b4c38096bfa655da76c46f2f9887b3), released on 17 December 2026. It is 19,648 commits beyond the fork base `99f6f02fec`, the 0.1.0-rc.7 release merge. The survey below read the pinned source only; it built, installed and ran nothing, and made no model calls.

| Conductor need | Biyocon rc.7 host | Upstream 0.3.0-rc.4 | Result |
|---|---|---|---|
| Package identities for the four Conductor packages | All dependencies resolve in the workspace. | 25 of 27 first-party dependencies exist, at 0.3.0-rc.4 or as vendored packages. `dsh-client-runtime` and `dsh-invariants` do not exist. `dsh-tool-ralph` moved to `packages/experimental`. Vendored Cordis is 4.2.1 instead of 4.0.1. | Gap |
| Session log format and required Conductor events (#115) | Session format 0. A bundle-scoped admission registers the seven `conductor/*` events before replay. | Session format 4 with an adjacent migration chain from 0. The [storage contract](https://github.com/deepseek-ai/deepseek-harness/tree/22a53e17f6b4c38096bfa655da76c46f2f9887b3/packages/session/session-persistence/src) (`storage-contract.ts`) refuses any event type outside a static known set unless it is marked ignorable. Plugin records use a separate `plugin:` namespace ([`PluginRecordMap`](https://github.com/deepseek-ai/deepseek-harness/blob/22a53e17f6b4c38096bfa655da76c46f2f9887b3/packages/core/session/src/types.ts)) outside the released schemas, with no bundle-scoped admission. | Gap: Conductor events would be refused |
| Reserved child identity and cumulative output limit (#64) | `reservedSessionId` before activation; output limit across calls, reasoning included. | [`SubagentStartRequest`](https://github.com/deepseek-ai/deepseek-harness/blob/22a53e17f6b4c38096bfa655da76c46f2f9887b3/packages/subagent/subagent/src/types.ts) offers `agentPreset`, `agentOptions` (model and output-token override), `outputSchema` and `maxDepth`. A local child can take a reserved identity through `SubagentActivationSpec.childId` and [`SubagentRuntime.startActivation`](https://github.com/deepseek-ai/deepseek-harness/blob/22a53e17f6b4c38096bfa655da76c46f2f9887b3/packages/subagent/subagent/src/index.ts). No limit across calls that includes reasoning was found. | Identity present; cumulative limit is a gap |
| Trusted child tool guard and workflow-to-child composition (#5, #6) | Child tool guard and capability propagation through the workflow worker host. | Not found by identifier search in the subagent, workflow and agent packages. The workflow packages are restructured, with no worker-thread host. | Likely gap; confirm in a trial |
| Typed owner answers (#54, #71) | Owner intent and answer with durable acceptance and RPC validation. | [User questions](https://github.com/deepseek-ai/deepseek-harness/blob/22a53e17f6b4c38096bfa655da76c46f2f9887b3/packages/interaction/user-questions/src/types.ts) have a tagged presentation `intent` that changes presentation only, never the protocol. | Partial: the owner card could use an intent, but durable owner-answer validation has no seam |
| Preset installation (#112) | Package-contained preset roots. | Declarative preset rows in `dsh.bundle.patch`; `presetRoot` is gone. | Different mechanism, expected; the thin host bundle adapts |
| Tool-dependent prompt sections (#99) | `PromptSection.requiresTools` in the system prompt. | No equivalent found in the system-prompt package. | Likely gap |
| Windows fixes (#121–#123) | Merged. | Not found by identifier; the JSONL store has its own root rules. | Unknown; check in a trial |

Conclusion: a packed install and replay trial on 0.3.0-rc.4 would fail before replay, because the session layer refuses Conductor's required events, and the critic would lose its output-budget guarantee. Stopgate 4b cannot pass on this upstream version through a thin host bundle alone. The owner has decided not to contribute Conductor upstream, so these generic seams cannot be expected from upstream. Running the offline trial now would only confirm this table.

The owner chooses one path before more 4b work:

1. **Stay on the Biyocon host line.** Conductor keeps shipping as the kit for the rc.7 platform. 4b is recorded as not passed on 0.3.0-rc.4 and rechecked on a later upstream version.
2. **Build an upstream-compatible Conductor line.** Store Conductor records as `plugin:conductor/*` records with owner validation and a migration from existing format-0 sessions, enforce the child budget and tool guard inside Conductor, and adapt the owner card to a presentation intent. This changes the record format and would join or follow v6.
3. **Pin another upstream version** once one offers the missing seams.

## Alternatives considered

**Run the full offline trial first.** Rejected: the source shows that replay would be refused, so a guest trial would spend time to confirm a known failure. A trial follows once a path is chosen.

**Copy Biyocon's core changes into an upstream checkout.** Rejected: that creates a second fork rather than proving portability, which is what the [inventory](2026-11-05-conductor-core-dependencies.md) warns against.

## Acceptance criteria

Each row names the Biyocon decision or PR and the upstream source it was compared with. The owner can see which needs are confirmed gaps and which are unconfirmed and need a trial. No upstream installation, paid call or change to the running app is part of this survey.

## Risks

An identifier search can miss a capability that upstream offers under a different name; the rows marked "likely" or "unknown" need confirmation in a trial before a path is built on them. Upstream moves fast, so the table is valid only for the pinned commit.
