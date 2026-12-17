# Agent Note: Measure the Conductor v6 G0 gate with a guarded harness

Status: implemented

English | [中文](2026-12-17-conductor-g0-measurement-harness.zh.md)

## Problem

The [v6 design](../../proposed/feature/2026-11-11-conductor-v6-evidence-verification-and-budgets.md) does not freeze a schema or claim hard budgets until provider-feasibility gate G0 is measured on both pinned DeepSeek routes. The owner approved paid G0 calls on 15 December 2026 with a hard cap of $5 in total, off-peak only. A measurement that drifts past the cap, runs into a peak period, records request text or keys, or silently retries would break that approval and could not be trusted as evidence.

## Decision

Add [`scripts/conductor-g0.ts`](../../../../scripts/conductor-g0.ts) with its pure helpers in [`conductor-g0-lib.ts`](../../../../scripts/conductor-g0-lib.ts) and tests in [`conductor-g0.spec.ts`](../../../../scripts/conductor-g0.spec.ts). The harness drives the real `LlmRuntime` and DeepSeek adapter without the retry plugin, so each case is one send. It replaces the global `fetch` for the run only and restores it afterwards.

- **Two modes.** `keyless` uses a synthetic SSE transport and needs no key. `paid` needs an approval string, the key in `DEEPSEEK_API_KEY` and an off-peak start; the key is checked for presence only and never read into the report.
- **Cost guard.** Before each send the guard adds the worst-case price of that request (full input as cache miss, 16 output tokens, off-peak prices read on 15 December 2026). It refuses a cap above the approved $5 and stops before a send that would cross the cap. Charges are settled from the usage the provider reports.
- **Peak guard.** A paid run does not start within 15 minutes of a peak period. Each paid send also carries an absolute abort deadline one minute before the next peak start, so a slow or kept-alive stream cannot run into peak pricing.
- **Report.** The JSON report holds per-case byte counts, sends, reported usage, charges, deadlines and errors, plus a per-route byte-bound summary. It never holds request or response text, headers or keys. `g0Pass` is always `false`: the report is evidence for review, not a gate decision.

The 48 cases per route cover Unicode, escaped JSON, tool definitions, history, cache-hit repeats and six long contexts from 32 to 512 KiB, built from a seeded generator so reruns send the same requests.

## Alternatives considered

- **Running the measurement by hand with ad hoc calls.** Rejected: nothing would enforce the cap, the off-peak window or the no-text rule, and the result could not be repeated.
- **Loading `dsh-llm-retry`.** Rejected for G0: retries hide the per-send cost and byte counts G0 must observe. Retry paths are covered by the keyless tests instead.
- **A check at send time only.** Rejected after review: a send that starts off-peak can still stream into a peak period. The absolute deadline closes that gap.

## Consequences

The paid run is one command and stops at the cap or before peak with a partial report; a later run must use only the remaining cap. The report needs review before the v6 schema is frozen. Offline tokenizer comparison is reported as unavailable, so byte bounds stay conservative until a tokenizer is pinned.
