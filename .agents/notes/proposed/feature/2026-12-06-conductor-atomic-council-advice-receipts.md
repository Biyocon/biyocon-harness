# Agent Note: Atomic Council advice receipts owned by Conductor

Status: proposed

English | [中文](2026-12-06-conductor-atomic-council-advice-receipts.zh.md)

## Problem

[CustomAgents #57](https://github.com/Biyocon/CustomAgents/issues/57) needs Council advice to be recorded against one current Conductor checkpoint before the caller receives a receipt. A concurrent rework, gate transition or cancellation can otherwise invalidate the scope between validation and persistence. A lost reply can also cause duplicate delivery when the caller cannot distinguish an uncommitted operation from a committed receipt.

The source review at Harness commit `b4797ed77c891f2e7034cadc3e1528169d78c2d5` found real atomic SQLite event appends, but no Conductor operation combining authoritative checkpoint reading, Council scope validation and receipt uniqueness in one transaction. `ConductorRunStore.save/load/delete` and `ConductorCheckpoint(run)` do not provide that operation. A live session can contain an appended event whose flush failed; reading it again is not durable readback. The CustomAgents SQLite fixture demonstrates the intended transaction, not a Harness integration.

## Proposal

Add a typed, internal Conductor operation that accepts validated advice data and returns a durable receipt. The host resolves identity, current scope and participant authority. It does not accept a Python callable, executable callback, model-supplied authority or externally supplied persistence function. No new MCP tool, model tool or host listener is part of this proposal.

Council remains an advisory subcall at an explicitly selected stage. Conductor retains every gate decision and next-stage decision. Advice grants no filesystem, command or implementation authority, consumes no owner continuation, and never constitutes Gate C, GO or closeout. Analysis remains read-only. This design does not change the active host or the three-operation adapter in #119; its T/F/R HOLD remains separate.

### Ownership and source baseline

CustomAgents owns the advice payload specification, Council call semantics and ordered participant provenance. Harness owns actual session/run/controller binding, approved participant mandate, native stage and attempt mapping, persistence, readback and model input. There is one authoritative Conductor record; no CustomAgents receipt ledger is introduced.

The review baseline is the explicitly named `b4797ed` source, not a claim about a deployed process. The frozen CustomAgents fixture manifest is SHA-256 `49CCDF11224FD21CD8BDA4D07BABDF2DAA8528A442D6CF62E592DABF9A42DB11`; its independent review is `B8CF46A756493F0052D66EA96CE181D00C640E0A94D835C2CFCAAB6DBC6732A8`. The scoped Harness review is `06ACE52BF367FC15814ACCEC13C0566DA6D46FD35E7D68B77C37C9762D3DA14B`. These identify review inputs, not runtime acceptance or permission to run tests.

### Typed operations and trusted inputs

The Conductor controller exposes four internal operations: authorize a bounded Council call, receive its advice, read its committed receipt, and consume that receipt as logged advice input. These are host operations, not additions to the model's tool catalog. Cross-process adapters transport data only. The Python fixture's `update_run` callable describes transaction placement; no callable crosses the integration.

Before Council dispatch, the host persists an approved-call record containing the call identity, current parent scope, Council source pin, exact ordered participants, payload-access scope, approving decision and policy version. The host checks a real user or policy mandate for that scope. A digest, actor name, YAML controller name or `advisory_only` flag is provenance data, never proof of authority. Failure to establish the atomic provider or approval stops before dispatch.

On receipt and readback, trusted controller context resolves the actual owner session and run. The controller checks the caller's current right to submit or read this particular call. Data from Council or a model cannot choose that identity. Private source bytes and credentials are not part of a receipt response; permission to read an advice payload is distinct from permission to execute a runtime operation.

### Logical scope and call identity

The persisted parent scope contains `runId`, `ownerSessionId`, `workflowPin`, `stage`, native `gate`, `eligibilityGeneration` and a typed `attemptKey`. The host accepts a call only in a running, available stage explicitly permitting Council advice; waiting-owner, continuation-pending and terminal states cannot receive advice. A stage without a native gate is unsupported in the first implementation. Gate A–G comes from the Conductor stage mapping, never a translated or synthetic gate name.

`eligibilityGeneration` is a new monotonic logical counter. It changes whenever gate/stage eligibility, rework, the selected specialist attempt, lifecycle state, relevant owner mandate or workflow pin changes. It does not change for advice authorization, receipt storage or input-consumption metadata alone. `attemptKey` identifies the host-selected stage attempt and its native attempt/rework counters; it is not the number of child lifecycle events or a fabricated global attempt count. Returning to the same stage after rework produces a different scope.

Neither `ownerRevision` nor `SessionPersistenceRevision` substitutes for this counter. The former counts owner-ledger entries; the latter identifies durable storage changes and may change during repair. Advice can leave the logical gate generation unchanged while legitimately advancing storage revision. Every parent mutation preserves committed advice records.

`workflowPin` is a versioned digest of the host-selected Conductor implementation, preset assets and resolved policy/configuration used for the call. Its manifest explicitly lists these inputs; a Git commit, `sourceBaseline`, profile version or record version alone is insufficient. The Council pin remains separate. Resume requires the recorded pins; mismatch parks the integration for owner review without automatic repinning or Council rerun.

The host computes `callId` from a versioned, unambiguous encoding of parent scope, Council pin, ordered participants, approving decision and policy version, agreeing with the CustomAgents call specification. Each component is UTF-8 encoded with an unsigned 32-bit big-endian byte-length prefix and an explicit domain/version prefix. A call ID is an identity digest, not a signature. Native scope mapping and this encoding require a reviewed cross-repository vector before implementation can claim compatibility with the synthetic fixture.

### Exact advice bytes and receipt data

The receive operation accepts an immutable UTF-8 JSON byte sequence under a versioned advice schema. At that parser it rejects invalid UTF-8, duplicate keys, non-finite numbers, invalid Unicode scalars, unknown fields and an invalid or incomplete synthesis. It validates Council pin, ordered participants and call binding against the approved record. A map that has already lost duplicate keys cannot establish this raw-byte validation; an adapter must prove its input path or reject the unsupported path.

Persist the exact validated bytes and a separate `adviceDigest`. Digest version 1 is SHA-256 over the UTF-8 domain `conductor-council-advice/v1`, a zero byte, the unsigned 32-bit big-endian byte length, then the original payload bytes. Do not normalize whitespace, key order or Unicode after validation. Different bytes under the same call ID are a conflict even when their parsed meaning appears equal. Versioned positive and negative byte vectors belong to the implementation acceptance work.

The typed receipt stores its ID, call ID, scope, Council pin, ordered participants, approval/policy reference, advice schema/digest versions, digest, exact bytes and input-consumption marker. The response exposes receipt ID, call ID, digest and committed outcome, not raw storage paths or a new access grant. Validated Config bounds the payload size, approved calls per scope and receipts per run. Exhaustion stops new calls explicitly; it never evicts deduplication records or silently truncates advice.

### One authoritative transaction

The proposed Conductor repository provides one atomic read/validate/update operation over the committed session/run aggregate. Its transaction reads the latest checkpoint and approved-call/receipt records, checks actual identity and mandate, pins, current logical scope and call uniqueness, and records the receipt with the unchanged gate decision. The provider commits before returning a successful receipt. Validation and write must share the same transaction or an equivalent conditional commit that proves the validated revision is still current.

A conditional provider must compare its authoritative storage token inside the append transaction and atomically append the complete event batch only on a match. A conflict rejects this attempt; the controller does not automatically retry, reuse a stale proposal or dispatch Council again. All parent checkpoint writers, including rework, gate advance, owner-mandate updates, cancellation and recovery, use the same operation. Serializing only advice writes is insufficient. No writer may overwrite a receipt by saving an older full run.

The generic session/persistence layer owns committed reads, storage revision comparison and atomic publication; it imports no Conductor types. Conductor owns domain validation and transitions. Prepared events remain private until commit; only committed events enter the live session and its observers. An ordinary memory append followed by flush is not the proposed transaction. Publishing or projecting a committed batch that failed to reach memory is recovery work, not permission to append the receipt again.

The first supported provider is SQLite with explicit revision comparison and a single atomic event batch. Its existing append transaction alone does not satisfy this proposal. JSONL and other providers report the operation unsupported until their equivalent committed-read, conditional-write, crash and ownership guarantees are implemented and accepted. There is no `load → save` fallback. Hosts without this capability keep existing non-Council behavior; a request for Council advice fails before dispatch with a precise diagnostic.

Multi-process use additionally requires enforced writer ownership/fencing for every participating parent writer. A process-local promise queue or a new working directory does not establish that property. The deployment review must resolve the [DSH_HOME locking dependency](https://github.com/Biyocon/biyocon-harness/issues/51) or demonstrate an explicitly reviewed equivalent; this design does not implement that lock or claim it exists.

### Commit outcomes, readback and cancellation

| Outcome | Required behavior |
| --- | --- |
| Rejected before commit | Return a typed identity, mandate, scope, payload, capacity, conflict or unsupported error; store no receipt and consume nothing. |
| Committed | Return the stored receipt only after durable commit; advice does not pass a gate or change the logical generation. |
| Same call ID and same digest | Check current authorization and scope, then return the existing receipt as readback; create no receipt, input delivery or Council dispatch. |
| Same call ID and different digest | Return a content conflict; never replace the first receipt. |
| Commit outcome unknown or reply lost | Park the operation and reconcile through Conductor's authoritative committed readback; neither memory state nor elapsed time decides success. |
| Scope changed or closed | Reject live payload readback and new advice input; retain a committed receipt for separately authorized audit. |

Readback distinguishes a current committed receipt, an authoritatively absent receipt, stale/forbidden access and an unavailable or uncertain durable read. Absence is asserted only after the provider has settled the original transaction and any pending write. An unresolved transaction cannot become a fresh call by changing the call ID. The host retains its in-flight call reservation until reconciliation or explicit owner disposition; callers cannot start another Council dispatch to settle uncertainty.

After restart, the host reconstructs approved calls, generations, reservations and receipts from committed state before accepting requests. If it cannot prove the original commit outcome, it parks instead of guessing. A successful readback returns the same committed data, not another application of the advice. A caller whose mandate was revoked cannot use a remembered receipt ID to recover the payload.

Cancellation, rework, gate advance and advice compete on the same authoritative checkpoint. If cancellation or transition wins, receipt submission is stale. If receipt commit wins, the later transition retains the receipt but invalidates live consumption/readback. Dispose or shutdown never resumes Council or the parent automatically. A pre-commit abort rolls back the private batch; a post-commit cancellation cannot erase the committed fact. Unknown outcomes still require reconciliation.

### Persistence version and model-visible input

Store the approved-call records, logical generation, in-flight reservation and receipts in the typed Conductor run aggregate. They are required data, not extra untyped keys in v5 or entries disguised as owner responses. This requires the next coordinated `CONDUCTOR_RECORD_FORMAT_VERSION`; v5 is rejected for continuation with a clear version diagnostic, while existing chat-history access remains intact. No automatic migration or active pilot repinning is proposed.

Do not independently allocate v6. The owner must assign one schema/version owner across this work, [#30 phase 2](https://github.com/Biyocon/biyocon-harness/issues/30), [Detective evidence-budget phase B](2026-11-05-conductor-detective-evidence-budget.md) and [claim verification](2026-11-05-conductor-analysis-claim-verification.md). One merged version has one layout. Before implementation and again before merge, that owner records the allocated numeric version against merged master; absent allocation blocks implementation. If v6 is already allocated or shipped, select the next agreed version rather than reinterpret it.

Proposed required-on-read session events are `conductor/advice-call-authorized`, `conductor/advice-received` and `conductor/advice-input-consumed`, with typed decoders, transport and replay projections. Each mutation atomically stores its facts and matching Conductor checkpoint. A committed receipt is authoritative for deduplication; no mutable Python `_received` flag participates. Old readers reject these events; none is marked ignorable. Regenerate `KNOWN_SESSION_EVENT_TYPES` through `gen-persistence-catalog`, verify it through `verify-persistence-catalog`, and update both SDK expected outputs during implementation. SQLite structural changes require the provider's monotonic schema version; new event types alone do not change session envelope format 0.

Receipt acceptance is not model delivery. A Conductor-scoped host hook revalidates the live scope and mandate, then atomically logs the single input-consumption marker for that receipt before exposing advice. The advice text, exact scope and provenance presented to the model must be reconstructable from those logged events; no unlogged return value or synthetic owner message is injected. Replay reconstructs the same input without consuming twice. An existing consumption marker cannot schedule a second continuation; uncertain dispatch remains parked under the driver's recovery rules. No general agent-loop change is part of this design.

### Implementation phases

Each phase needs separate owner approval and stops for owner/Claude review. This proposal authorizes none of them.

| Phase | Deliverable | Review condition |
| --- | --- | --- |
| 1 | Allocate record version; define native scope/pin/attempt mapping, call/digest vectors, typed records/events and internal operations using scripted data. | CustomAgents confirms payload/call compatibility; no production wiring or Council/model dispatch. |
| 2 | Implement the committed transaction in the generic persistence provider and Conductor repository; route all parent mutations through it; add authorized readback and recovery. | Demonstrate ordering, rollback, crash/unknown-commit handling and writer fencing on each claimed provider; unsupported providers fail closed. |
| 3 | Connect the approved data adapter and logged host-input path; update package docs, required-event catalog and both SDKs; add an installed-preset keyless scenario. | Prove same-run advice without gate authority or duplicate delivery; production activation and any model UAT require a separate order. |

### Relationship to existing decisions

The [owner-escalation decision](../../implemented/feature/2026-10-30-conductor-owner-escalation-resumption.md) retains its owner ledger and reservation semantics; Council must not impersonate that interaction. [Event-sourced sessions](../../implemented/architecture/2026-06-11-event-sourced-sessions.md) and the [required-event mechanism](../../implemented/architecture/2026-08-10-session-log-version-mechanism.md) remain authoritative. The [rc.7 host bundle](../../implemented/architecture/2026-11-12-conductor-rc7-host-bundle.md) retains Conductor ownership and optional installation. This proposed transaction is an additional capability, not a replacement for their shipped behavior. No existing note is fully superseded or eligible for archival by this proposal. Implementation must update affected current descriptions and cross-links if it changes their guarantees.

## Alternatives considered

**Use `load → mutate → save → flush`.** It separates validation from current-state commit and can expose a non-durable memory event. A successful SQL event append does not supply the missing domain check.

**Put the receipt in CustomAgents or reuse the owner ledger.** A second ledger cannot order advice against native gate transitions. The owner ledger represents owner answers and must not attribute Council advice to the owner.

**Expose an external callback or new MCP tool.** Advice needs a typed internal host operation. Transporting executable code or adding a model-callable operation expands access without solving persistence.

**Use storage revision as the logical scope or rerun after uncertainty.** Receipt persistence would invalidate its own scope, while owner revision alone misses rework. A rerun cannot establish whether the first receipt committed.

## Acceptance criteria

These are requirements for later implementation, not tests executed with this design.

| Area | Required observation |
| --- | --- |
| Identity and mandate | Foreign run/session/controller, revoked approval, changed ordered participants, pin or payload-access scope are rejected before receipt write or model input. |
| Native scope | Gate A–G, stage, attempt and logical generation are host-derived; owner/storage revision cannot substitute; returning after rework rejects the old scope. |
| Bytes and limits | Shared versioned vectors cover call identity and exact payload digest, parser rejection, different bytes under one call ID, capacity exhaustion and no truncation/receipt eviction. |
| Concurrency | Same-call deliveries and advice versus rework, gate advance, mandate change or cancel produce one committed order on the authoritative checkpoint; no writer loses receipts. |
| Durability | Injected failures at read, validation, conditional commit, durable commit, memory publication and reply distinguish rollback from unknown outcome; a pending memory event never proves commit. |
| Restart and lost reply | New-process committed readback returns the identical receipt; unresolved writes remain parked; stale scope denies content while authorized audit retains the fact. No automatic retry or Council rerun. |
| Consumption and lifecycle | At most one logged advice-input consumption; replay/reconnect/cancel/dispose do not add a dispatch or gate transition. Post-commit/pre-input failure is recoverable without double application. |
| Providers and ownership | Every supported backend proves the same atomic behavior and writer fencing; unsupported storage or unsafe multi-process deployment rejects before Council dispatch. |
| Assembled transcript | An installed-preset keyless scenario shows a scripted Council data submission, receipt, lost-reply readback and logged advisory input; invalid/stale cases cannot advance the gate. |
| Durable compatibility | New record version, event decoders/catalog, EN/ZH package contracts and TypeScript/Python SDK expected outputs agree; v5 continuation fails clearly without hiding chat history. |

## Risks

Every parent writer must participate; a single stale full-run save can defeat receipt preservation. The necessary generic persistence operation is broader than a Council plugin callback and must not introduce Conductor dependencies into core. SQLite-only initial support excludes unproven providers from this feature.

Exact byte digests deliberately reject harmless-looking reserialization. Logical-generation and pin derivation need shared vectors rather than guessed equivalence with synthetic fields. Schema allocation across concurrent Conductor work can delay implementation. Receipt retention and payload bounds trade storage cost for durable deduplication and audit.

The CustomAgents fixture's historical results and the read-only source review do not prove native Harness execution, production authorization or #119 isolation. This note remains proposed. Stop for owner and Claude review before implementation, tests, probes, host changes, activation or model runs.
