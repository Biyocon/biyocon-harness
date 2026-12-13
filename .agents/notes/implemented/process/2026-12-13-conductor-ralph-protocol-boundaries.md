# Agent Note: Bound the Conductor Ralph protocol to what the host enforces

Status: implemented

English | [中文](2026-12-13-conductor-ralph-protocol-boundaries.zh.md)

## Problem

The [`conductor-ralph`](../../../skills/conductor-ralph/SKILL.md) protocol is read both by Headsman inside a Biyocon Harness host and by agents that reuse the skill in another repository without a host, such as Iqra RAG. An update written for the second case added a same-session fallback, a `failed` round status with handoff, stop rules for an exhausted budget and repeated failures, a wider list of prohibited actions, and guidance for running quality commands without `conductor_quality_check`. Review against the host showed three promises the runtime does not keep. `runRalphWorkflow` rejects any subagent provider that is not fresh, so a host cannot fall back to the same session. A round that fails before a structured report surfaces as a thrown dispatch error, so there is no round record that could carry `failed`. And the out-of-host guidance let Headsman run a dispatch-named command with whatever filesystem and network access the agent had.

## Decision

The protocol keeps the update's stop and safety rules: the prohibited actions `scope_change`, `commit`, `push`, `merge`, `release`, `publish` and `deploy`; a skipped or unrun check is not a pass; an exhausted budget records `max_rounds` and the remaining work without restarting or raising the budget; and a repeated identical failure without new evidence returns to Conductor. It now states the host boundary explicitly. In a host, Ralph requires a fresh structured-output provider and the dispatch fails without one; rounds report only `continue`, `complete` or `blocked`; an exhausted budget is the host's `budget-limited`, which corresponds to `max_rounds`; and a round that fails before a report is a fatal dispatch error. The same-session fallback and the `failed` status apply only outside a host. Outside a host, a quality command may run only when the environment enforces a network ban and confines filesystem access to the working directory; otherwise the command is recorded as not run, which is not a pass, and the round returns `blocked`.

## Alternatives considered

**Implement a same-session fallback in the host.** Rejected because the fresh-provider requirement is deliberate: a provider that inherits parent context would turn each round into an unreviewed continuation of the same conversation, which the [fresh-agent Ralph workflow tool](../feature/2026-07-19-fresh-agent-ralph-workflow-tool.md) exists to prevent.

**Return a structured failed round from `runRalphWorkflow`.** Not adopted in this change because it alters the tool's result contract and the [Conductor runtime layer](../feature/2026-09-11-conductor-runtime-layer.md) dispatch path; the protocol instead documents the current fatal behavior.

**Allow out-of-host commands without confinement when the dispatch names them.** Rejected because a dispatch or a repository test script can be attacker-controlled, and the host path already refuses quality execution without a network ban and full sandbox enforcement.

## Consequences

Headsman in a host no longer reads the protocol as permission to continue in the same session or to report a `failed` round the runtime cannot produce. An agent outside a host blocks instead of running an unconfined command. The rc.7 host package ships a byte-identical copy of the skill, so the copy under `packages/conductor/conductor-host-rc7/presets/conductor/skills/protocols/conductor-ralph/` and its SHA-256 in `assets.manifest.json` change with it; `verify-conductor-resources` and the Conductor preset tests cover the match.
