# Agent Note: Run a host preflight before every actual provider send

Status: implemented

English | [中文](2026-12-17-llm-attempt-preflight.zh.md)

## Problem

The [v6 design](../../proposed/feature/2026-11-11-conductor-v6-evidence-verification-and-budgets.md) reserves budget before each actual model call and must describe the exact request that was sent. The existing hooks cannot do that. The `llm/stream` waterfall sees the request before the adapter builds the final body, and dsh-llm-retry calls through it again for each retry, so nothing observed every send with its final bytes. The G0 measurement counted sends with retries off, which proves nothing about a running host. Without a hook at the adapter's transport boundary, a budget could not reserve before a send or match a logged request to a reported usage.

## Decision

Add a generic, host-only `GenerateOptions.attemptPreflight` to dsh-llm. A supporting adapter calls it once per actual provider send, after the final request body exists and immediately before transport. It passes frozen, non-secret `LlmAttemptRequest` facts: provider route, wire model, endpoint origin and path, serializer identity, body byte length and SHA-256, output cap, reasoning setting, message count and tool count. It never passes headers, credentials or request text. A rejection prevents that send; the DeepSeek adapter wraps a non-`LlmError` rejection as `ATTEMPT_REFUSED` and keeps an `LlmError`'s own code.

- **Capability.** An exact route advertises `supportsAttemptPreflight: true`. `LlmRuntime` rejects a call carrying the hook with `UNSUPPORTED_ATTEMPT_PREFLIGHT` when the route does not advertise it or its provider retry policy is `always`, before the adapter is reached.
- **DeepSeek.** The adapter advertises the capability for every endpoint, because every send passes through its one `request()` path. The digest covers the same UTF-8 bytes that `fetch` sends. A preflighted send fails on any redirect, because a followed 307 or 308 would resend the body to another endpoint without a preflight.
- **pi-ai.** The adapter refuses the hook, because its library can retry or rewrite requests below the adapter. It needs its own design and G0 before a budgeted profile may use it.
- **Retries.** A retry that reaches the adapter is a new send and calls the hook again. The hook owner assigns attempt ordinals and reservations; dsh-llm keeps no budget state.

The core imports nothing from Conductor. The [core dependency inventory](../../proposed/architecture/2026-11-05-conductor-core-dependencies.md) lists the changed files.

## Alternatives considered

- **A new `llm/stream` listener.** Rejected: it runs before serialization and above dsh-llm-retry, so it cannot see the final bytes or every retry.
- **Wrapping the global `fetch`, as the G0 harness did.** Rejected for a running host: it is process-wide and cannot tell which call a send belongs to.
- **Silently ignoring the hook on unsupported routes.** Rejected: a budget would then believe a send was reserved when it was not.

## Consequences

The next prerequisite wires the hook through the agent loop and records each attempt in the session log, with its event declaration, catalogs and both SDK projections; that change also proves retries end to end. Until then nothing in the host sets the hook, so behaviour is unchanged. Keyless tests cover the facts against the bytes a local server received, refusal before any request, one call per send, and runtime rejection of unsupported routes and unbounded retry.
