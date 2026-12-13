# Agent Note: Atomic Council advice receipts owned by Conductor

Status: proposed

English | [中文](2026-12-06-conductor-atomic-council-advice-receipts.zh.md)

## Problem

[CustomAgents #57](https://github.com/Biyocon/CustomAgents/issues/57) needs Council advice to be recorded against one current Conductor checkpoint before the caller receives a receipt. A concurrent rework, gate transition or cancellation can otherwise invalidate the scope between validation and persistence. A lost reply can also cause duplicate delivery when the caller cannot distinguish an uncommitted operation from a committed receipt.

The source review at Harness commit `b4797ed77c891f2e7034cadc3e1528169d78c2d5` found real atomic SQLite event appends, but no Conductor operation combining authoritative checkpoint reading, Council scope validation and receipt uniqueness in one transaction. `ConductorRunStore.save/load/delete` and `ConductorCheckpoint(run)` do not provide that operation. A live session can contain an appended event whose flush failed; reading it again is not durable readback. The CustomAgents SQLite fixture demonstrates the intended transaction, not a Harness integration.

## Proposal

**Release scope.** This proposal is an optional integration requested by [CustomAgents #57](https://github.com/Biyocon/CustomAgents/issues/57). It is not part of the Conductor plugin release: the rc.7 plugin ships, and was accepted offline, without any Council capability and without any dependency on CustomAgents. If the capability is pursued later, Conductor defines a generic, Conductor-owned advice-input contract that any external advisor can target, and CustomAgents adapts to that contract; the ownership split below, in which CustomAgents owns the payload specification, must be revised accordingly before any implementation phase is approved.

Add a typed, internal Conductor operation that accepts validated advice data and returns a durable receipt. The host resolves identity, current scope and participant authority. It does not accept a Python callable, executable callback, model-supplied authority or externally supplied persistence function. No new MCP tool, model tool or host listener is part of this proposal.

Council remains an advisory subcall at an explicitly selected stage. Conductor retains every gate decision and next-stage decision. Advice grants no filesystem, command or implementation authority, consumes no owner continuation, and never constitutes Gate C, GO or closeout. Analysis remains read-only. This design does not change the active host or the three-operation adapter in #119; its T/F/R HOLD remains separate.

<a id="council-source-baseline"></a>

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

<a id="council-advice-bytes"></a>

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

Do not independently allocate v6. Shared schema coordination follows [PR #109](https://github.com/Biyocon/biyocon-harness/pull/109): Codex maintains the schema and version allocation, Claude reviews, and the owner approves merging. Its v6 label is a working name; G0 and combined review precede any format freeze or numeric allocation. This work supplies proposed schema impact alongside [#30 phase 2](https://github.com/Biyocon/biyocon-harness/issues/30), [Detective evidence-budget phase B](2026-11-05-conductor-detective-evidence-budget.md) and [claim verification](2026-11-05-conductor-analysis-claim-verification.md). One merged version has one layout. Before implementation and again before merge, the schema owner records the agreed numeric version against merged master; absent allocation blocks implementation. If that version is already allocated or shipped, choose the next jointly agreed version rather than reinterpret it. This proposal authorizes no G0 work or paid measurement.

Proposed required-on-read session events are `conductor/advice-call-authorized`, `conductor/advice-received` and `conductor/advice-input-consumed`, with typed decoders, transport and replay projections. Each mutation atomically stores its facts and matching Conductor checkpoint. A committed receipt is authoritative for deduplication; no mutable Python `_received` flag participates. Old readers reject these events; none is marked ignorable. Regenerate `KNOWN_SESSION_EVENT_TYPES` through `gen-persistence-catalog`, verify it through `verify-persistence-catalog`, and update both SDK expected outputs during implementation. SQLite structural changes require the provider's monotonic schema version; new event types alone do not change session envelope format 0.

Receipt acceptance is not model delivery. A Conductor-scoped host hook revalidates the live scope and mandate, then atomically logs the single input-consumption marker for that receipt before exposing advice. The advice text, exact scope and provenance presented to the model must be reconstructable from those logged events; no unlogged return value or synthetic owner message is injected. Replay reconstructs the same input without consuming twice. An existing consumption marker cannot schedule a second continuation; uncertain dispatch remains parked under the driver's recovery rules. No general agent-loop change is part of this design.

<a id="council-p1a-contract"></a>

### P1-A contract addendum

P1-A is a documentation proposal against master `21b908421501e18e8b077d6f79226bf27fd384ed`. It refines the future phase 1 input to #109 without allocating a record version, freezing a runtime format, changing its G0 requirements or implementing an operation. The candidate labels below identify proposed encodings, not installed protocols. CustomAgents reviews payload/call compatibility; the Harness coordinator reviews schema impact. Neither review grants runtime access or removes the #57 integration or #119 T/F/R HOLD.

#### Authority and native scope

| Data | Authoritative producer and proposed mapping | Caller restriction |
| --- | --- | --- |
| `runId`, `ownerSessionId`, `controllerId` | Conductor resolves the actual owner session, its run and the registered controller from trusted host context. | A caller cannot select a different owner/run/controller by supplying these values. |
| `stage`, `gate` | Current committed Conductor stage and its native A–G mapping; only an explicitly authorized running stage is eligible. | A role name, translated label or Council gate is not a native mapping. |
| `eligibilityGeneration` | New persisted Conductor counter, initially 0; increment on each eligibility-changing transition described above, with no wraparound. | Neither caller revision, `ownerRevision` nor storage revision supplies it. |
| `stageAttemptId`, `attemptOrdinal`, `gateReworkCount` | Proposed `attemptKey`: host-reserved parent-specialist attempt ID; ordinal starts at 1 per native gate and increases for each new selected attempt; rework count comes from that gate's recorded reworks. Reserve before authorizing Council and link to the actual specialist dispatch. | Council calls and repeated child lifecycle events do not increment the parent attempt. These are proposed mappings, not claims that v5 already stores the tuple. |
| `workflowPin` | SHA-256 of exact, retained host manifest bytes identifying Conductor implementation, preset assets and resolved policy/configuration. Manifest references include content hashes and package-relative identifiers; a Git commit alone is insufficient. | CustomAgents may echo the pin, but cannot create or repin the host manifest. |
| Council pin, participant IDs/profile digests, advice schema digest | CustomAgents supplies source provenance; the host resolves it against the approved, exact ordered selection and pinned payload schema. | Supplied hashes/names do not approve themselves. No implicit interpretation of a legacy fixture field as a new native field. |
| `approvalDecisionId`, `policyVersion`, `mandateDigest`, `payloadAccessDigest`, `callInputDigest` | The trusted host approval record binds the bounded question/request bytes, permitted material, participants and applicable policy. Digests identify exact retained records. | Council/model text, an actor label or Config value cannot issue a mandate or change the approved request. |
| Advice bytes and `adviceDigest` | Council supplies advice data; the host validates raw bytes and derives the digest before storage. | Advice is never a grant, parent transition or executable callback. |

Initial admission stores generation 0; each later eligibility change advances it in the same authoritative mutation as the changed parent state. Multiple changes in one mutation advance it once. Advice-only metadata does not advance it. Counter overflow rejects the mutation rather than wrapping. A return to a gate after rework has a new attempt identity and generation even when its visible gate label is unchanged. The Conductor scope includes a trusted registration identity, not merely the string `conductor` supplied by a caller.

`workflowPin` hashes the exact retained manifest serialization, not a reconstruction that might reorder keys. The request, mandate, material-access and schema digests likewise identify exact retained, validated bytes under their declared schemas. The host must document these inputs and their provenance before phase 1 compatibility is accepted. P1-A provides no new source lock, active-process receipt or conversion of the frozen CustomAgents fixture.

#### Candidate call encoding

Define `E(s)` as a four-byte unsigned big-endian UTF-8 byte length followed by the exact UTF-8 bytes of scalar `s`. Every component below is framed separately. Text is non-empty, valid Unicode, at most 256 UTF-8 bytes and contains no control characters. Digest scalars are exactly 64 lowercase hexadecimal characters without an algorithm prefix. Integer scalars are ASCII decimal `0` or a non-zero digit followed by digits, within 0–9007199254740991; ordinals/counts must also satisfy their positive-count rules. Reject coercion, leading zeros, trimming, case folding, prefix stripping and Unicode normalization.

The candidate preimage is UTF-8 `conductor-council-call/v1`, then one zero byte, then `E(s)` for the following scalars in this exact order. `callId` is the lowercase SHA-256 hex of that preimage. This candidate-v1 label allocates neither a Conductor record version nor a CustomAgents schema version.

| Position | Scalar |
| --- | --- |
| 1 | `runId` |
| 2 | `ownerSessionId` |
| 3 | `controllerId` |
| 4 | `workflowPin` |
| 5 | `stage` |
| 6 | `gate` |
| 7 | `eligibilityGeneration` |
| 8 | `stageAttemptId` |
| 9 | `attemptOrdinal` |
| 10 | `gateReworkCount` |
| 11 | `councilPin` |
| 12 | `approvalDecisionId` |
| 13 | `policyVersion` |
| 14 | `mandateDigest` |
| 15 | `payloadAccessDigest` |
| 16 | `callInputDigest` |
| 17 | `adviceSchemaDigest` |
| 18 | `participantCount`, equal to the exact approved list length |
| 19 onward | For each participant, in approved order: `participantId`, then `profileDigest`; exactly two components per participant |

The encoding flattens `attemptKey` in the declared order rather than serializing an object. Participant identity must be unique even if profile digests differ. Reject missing/extra components, count mismatch, stage/gate inconsistency or any disagreement with the authoritative approval. An altered participant order requires its own valid approval; computing a new digest grants nothing. A compatibility adapter cannot silently reuse the frozen fixture's call ID for this different encoding.

#### Proposed byte vectors, not executed tests

These are synthetic candidate vectors for subsequent review. No encoder, hash calculation, test or probe was executed to create them. They do not represent real users, source pins, authorizations or accepted runtime calls. SHA-256 result values remain to be independently calculated and reviewed under a later, separately approved implementation order.

| Vector | Exact bytes or expected rejection |
| --- | --- |
| Scalar `r` | `E("r") = 00000001 72` in hex. |
| Numeric zero | `E("0") = 00000001 30`; scalar `01` is rejected as a noncanonical integer. |
| Unicode distinction | `E("é") = 00000002 c3a9`; `E("e` + U+0301 + `") = 00000003 65cc81`. Neither is normalized into the other. |
| Raw digest framing only | For bytes `7b7d`, the existing advice-digest preimage is UTF-8 `conductor-council-advice/v1`, `00`, `00000002`, `7b7d`. For `7b207d`, length is `00000003`. Both JSON objects are schema-invalid advice and must be rejected on receive; these examples specify framing only. |
| Invalid input | Reject invalid UTF-8, surrogate scalars, duplicate JSON keys, non-finite numbers, duplicate participants, count mismatch and unknown payload fields before receipt commit. |

For a complete call-preimage vector, let `D0` through `D7` mean exactly 64 repetitions of the corresponding ASCII digit, not decoded binary hashes. The 22 scalar components are, in order: `r`, `s`, `c`, `D0`, `detective`, `A`, `0`, `a`, `1`, `0`, `D1`, `d`, `p`, `D2`, `D3`, `D4`, `D7`, `2`, `p1`, `D5`, `p2`, `D6`. Apply `E` to each and prepend the 25-byte call domain plus `00`: the proposed preimage is 650 bytes. This definition expands every compound/count unambiguously without relying on JSON key order. Swapping the two participant pairs changes the preimage and fails the unchanged approval's ordered-selection check. Invalidating scope or changing advice bytes is not permission to change the call ID and dispatch again.

A schema-valid positive advice vector must bind the exact frozen CustomAgents synthesis bytes and schema digest through the approved-call record; the tiny framing objects above cannot substitute for it. No new payload schema, permissive fallback or edited CA fixture is introduced by this appendix. Cross-repository sign-off must resolve any representation difference before implementation claims compatibility.

#### Typed operation results and readback

| Internal operation | Input and required result |
| --- | --- |
| Authorize bounded call | Trusted host plan/decision reference; atomically retain approved input, scope, provenance and capacity reservation before Council dispatch. Return the computed call ID without granting runtime tools. |
| Receive advice | Trusted host context plus an untrusted call-ID echo and raw advice bytes. Resolve the host-owned approved call; return `committed` or authorized `readback` with `receiptId`, `callId`, `adviceDigest`. No caller-supplied run/session override. |
| Read committed receipt | Call-ID reference in trusted host context; check current mandate and exact live scope before revealing receipt metadata or authorized payload. Return a committed receipt, `absent_final`, `stale_scope`, `forbidden` or `unresolved`. |
| Consume logged advice | Host-owned receipt reference; atomically revalidate scope/mandate and record input consumption once before model exposure. A returned receipt never schedules continuation by itself. |

Validation errors are typed `invalid_input`, `scope_mismatch`, `content_conflict`, `capacity_exhausted` or `unsupported`; durable unavailability/unknown commit is `unresolved`, never success. Authorization checks precede existence/content disclosure. Same call ID and digest may return only the existing authorized receipt; different bytes/digest under that ID produce conflict and never replace it. Rejection, readback and reconciliation dispatch nothing.

If the parent gate/attempt moves while a commit is unresolved, current-scope readback returns `stale_scope` without exposing historical advice. That does not prove receipt absence or cancel the unresolved reservation. `absent_final` requires authoritative settlement of the original transaction and pending writes, plus a still-authorized read for that scope. Neither outcome permits redispatch. Historical receipt/existence inspection requires a separate, explicit host audit mandate; this is not supplied by the frozen fixture's live-scope readback or by this appendix. An authorized historical audit may settle the committed fact without delivering advice to the moved parent. Without that facility, keep the uncertainty parked for explicit owner disposition.

<a id="council-config-bounds"></a>

#### Proposed Config bounds and shared schema impact

These are proposed defaults/ranges for review, not installed configuration or permission to enable Council. All quantities are validated integers; byte counts are uncompressed UTF-8/serialized bytes. The field names below remain schema proposals for #109.

| Proposed Config | Default | Permitted range | Charge/retention rule |
| --- | ---: | --- | --- |
| `maxCouncilAdviceBytes` | 16384 | 1–65536 bytes | Check raw input before parsing; reserve the maximum allowed advice and bounded metadata before dispatch. |
| `maxCouncilCallsPerScope` | 2 | 1–8 | Charge each committed approved-call reservation, including cancelled/uncertain calls; identical duplicate readback adds no charge. |
| `maxCouncilReceiptsPerRun` | 16 | 1–64 | Count committed receipts plus outstanding receipt-slot reservations; atomically reserve one slot per authorized call before dispatch, then convert it to one receipt at durable commit. |
| `maxCouncilParticipants` | 8 | 1–32 | Capacity only; the exact list still needs a trusted mandate. |
| `maxCouncilLedgerBytes` | 262144 | 65536–1048576 bytes | Count retained plans, reservations, receipt metadata and exact advice bytes; reserve reconciliation/terminal metadata too. |

Receipt-slot reservation and its capacity check use the same authoritative mutation as call authorization. With 15 of 16 receipts committed and one slot reserved, reject the next dispatch. Commit converts the reserved slot without double counting; duplicate readback allocates no slot. Aborted or unknown outcomes retain their slot until authoritative proof excludes an effect and fences late delivery. A timeout, caller cancellation or new call ID cannot release it. Retain committed receipts without eviction. Slot accounting is separate from the per-scope-call quota and byte reservations; releasing a proven-unused slot does not erase its call record, refund that quota or bypass byte caps.

Every applicable count and byte bound applies simultaneously. For the same quantity, use the smaller configured or shared ceiling; include #109's eventual shared ledger, checkpoint and cumulative-log limits. None is additive budget or an exemption from shared caps. Shared-schema review must specify the stored-byte encoding; reservations include its worst-case expansion, duplicated fields/envelopes and reconciliation/terminal space. A raw advice-byte limit is not a serialized-checkpoint or log-byte limit. Reject an unrepresentable reservation before Council dispatch; do not truncate, evict, reset on rework/owner revision, silently downgrade storage, or automatically retry after conflict. Config/operator changes cannot grant filesystem/command access, pass a gate, change #119's tool list or bypass an approved participant selection.

Schema-impact review must account for the new logical generation/attempt identity, exact pin/approval/request provenance, approved calls, pending reservations, receipts/digests/raw bytes and consumption markers. Proposed required events and checkpoints must reconstruct one aggregate without a CA ledger. Council authorizations/receipts are distinct from #109's per-actual-model-attempt reservations and usage settlement; this appendix neither coalesces nor marks those as consumed, nor changes conservative handling of unknown model usage. Exact byte/count accounting, required-on-read decoders, catalog/SDK projections, storage revisions and provider support remain future implementation acceptance work. No current v5 parser, event catalog, SDK output, store or active host is changed here.

P1-A stops at owner/Claude review of this EN/ZH/pairing update, with CustomAgents payload/call review and #109 schema-coordination review. It does not satisfy G0, allocate a number, authorize tests or open a production path. Phase 1 code remains blocked until its separately approved schema/version prerequisites are met.

### P1-B compatibility and schema-impact addendum

P1-B records the compatibility questions left by [P1-A](#council-p1a-contract) against merged documentation at `7e23829ff1d87c43aec35bb299d1a4dc2576171f`. It is a pre-G0 document review, not a payload-schema definition, implemented field mapping or compatibility certification. The frozen CustomAgents fixture and Harness source review identified under [Ownership and source baseline](#council-source-baseline) remain evidence of their stated scopes only. This addendum neither revalidates current runtime code nor promotes the synthetic fixture into a native provider.

#### Evidence and ownership register

The following register separates an established responsibility from the evidence still required to implement it. A reference to the frozen fixture manifest does not identify a schema-valid raw advice document. No exact accepted schema artifact, its digest or a matching positive payload byte sequence is established by P1-A. Those references remain open; the framing-only JSON objects cannot fill them. Selecting a schema requires CustomAgents and Harness review, not a permissive schema invented by this addendum.

| Data or operation | Input owner | Harness validation and meaning | Evidence still required |
| --- | --- | --- | --- |
| `runId`, `ownerSessionId`, `controllerId` | Trusted Harness context, not the Council request. | Resolve the real session/run/controller relationship and current submission/read authority before disclosing existence or content. | Exact native identity source, registration lifetime and recovery mapping. The names alone prove no binding. |
| `stage`, `gate` | Conductor's committed parent state. | Admit only the selected running, available stage with an approved native A–G gate. | Source-bound native mapping and the complete set of parent writers that can change eligibility. A Council stage name is not that mapping. |
| `eligibilityGeneration`, `stageAttemptId`, `attemptOrdinal`, `gateReworkCount` | Proposed Conductor-owned records. | Apply P1-A's generation and attempt rules; do not substitute `ownerRevision`, persistence revision or child-event count. | Future schema representation and atomic update rules. These fields are proposals, not demonstrated current-v5 members or fixture-field aliases. |
| `workflowPin` | Harness retains and selects the implementation/preset/resolved-policy manifest. | Derive the pin from the exact declared manifest bytes; reject mismatch without repinning. | Versioned manifest schema, retained bytes and a reviewed mapping to the selected runtime inputs. No deployed-process identity is established here. |
| Council pin and ordered participant/profile references | CustomAgents supplies provenance; Harness owns the approved selection. | Validate exact ordered identity/profile pairs against the host mandate; source hashes cannot authorize themselves. | Exact CA representation, duplicate-participant rules and correspondence to host-approved participant records. |
| Approval, policy, material-access and call-input references | Trusted Harness decision records. | Bind the bounded request and permitted material to this call; a caller cannot issue or broaden approval. | Retained record schemas, exact bytes and authority/revocation mapping for the P1-A digest fields. |
| Advice schema and synthesis fields | CustomAgents owns the payload specification and advisory meaning; both sides review compatibility. | Pin the accepted schema and validate complete synthesis, provenance and call binding without treating advice as a gate decision. | Exact schema artifact/version/digest and a schema-valid positive raw payload; field names and types remain unresolved until that reference is accepted. |
| Raw advice and `adviceDigest` | CustomAgents supplies immutable advice bytes; Harness owns raw-input validation and digest derivation. | Validate and retain the same byte sequence under the pinned schema and P1-A framing. | A supported data path preserving the original bytes, plus shared vectors. A parsed map is insufficient. |
| `callId` | Harness derives it from its approved records; CA may echo it. | Compare with the host-owned approved call; an echo grants no authority. | Cross-repository sign-off on P1-A's candidate ordering/types/lengths and its difference from the frozen fixture's call identity. No implicit reuse is accepted. |
| Call quota, receipt slot and byte reservations | Conductor's authoritative aggregate. | Atomically reserve before dispatch, retain uncertain reservations and convert a slot on receipt commit without double counting. | Shared encoding/caps and a provider operation ordering every affected parent writer. CA supplies no second ledger. |
| Receipt and logged input consumption | Harness owns commit, authorized readback and logged model input. | Return only durable receipts and expose advice once through the declared logged host path after revalidation. | Native receipt/event fields, required-on-read projections, provider commit/readback and consumption fencing. A Python callable or in-memory flag proves none of them. |

Under the proposed contract, CustomAgents must validate the advice it produces against the agreed schema and preserve the original serialized bytes. That producer check does not replace Harness validation at the raw-input parser or establish host authority. Harness checks the byte limit before parsing and applies the rejection rules in [Exact advice bytes and receipt data](#council-advice-bytes). Rejected bytes produce no accepted advice digest, receipt or model input. A parse/serialize round trip cannot recover duplicate keys, original Unicode representation or whitespace already lost upstream.

Transport must carry data, never executable callbacks. A proposed byte container must specify byte length, encoding and any decoding limits before compatibility can be accepted; this addendum selects no new transport or container. If the receiver sees only a map, or cannot establish that the validated and retained bytes are the original submitted sequence, reject that integration path as unsupported. Do not silently normalize, reconstruct or fall back. Reformatting advice requires a new compatible proposal and mandate; it must not replace the first bytes under the existing call ID or trigger redispatch.

#### Capacity review submitted to #109

The proposed Config defaults/ranges remain solely in [P1-A's Config table](#council-config-bounds). P1-B does not change them or adopt numeric shared caps from [draft PR #109](https://github.com/Biyocon/biyocon-harness/pull/109). A verified source section, exact shared values and the stored-byte representation are open inputs to that review. The schema coordinator's known scope includes G0 provider feasibility, the combined claims/routing/budget review, reservation for every actual model attempt, idempotent usage settlement and conservative treatment of unknown usage. None is satisfied by this document.

| Quantity | Reservation and retained cost to include | Shared review question |
| --- | --- | --- |
| Calls per logical scope | Retained approved-call records, including cancelled/uncertain calls; readback is not a new call. | Preserve P1-A's charge and scope identity across rework/restart; do not reset from an owner/storage revision. |
| Receipt capacity | Committed receipts plus outstanding receipt-slot reservations; authorization and slot reservation are one mutation. | Prove admission of the last available slot is serialized against all competing authorizations. |
| Council retained/reserved bytes | Exact advice, plans, mandates/pin references, reservations, receipts, consumption markers and protected reconciliation/terminal metadata. | Declare disjoint accounting categories and the stored encoding; conversion from reservation to retained data must neither double count nor leave uncharged bytes. |
| Shared ledger/checkpoint | All Council contributions plus every other feature's retained/reserved contribution, duplicated fields/envelopes and worst-case byte expansion. | Fit every applicable shared limit atomically; a raw-payload limit does not bound its encoded stored representation. |
| Cumulative session log | All persisted event batches, repeated checkpoints and eventual reconciliation/terminal records. | Reserve a demonstrable upper bound before dispatch or reject unsupported/unrepresentable admission; repeated full checkpoints need their own cumulative accounting. |
| Actual model-attempt budget | #109's separate reservations and settlement for each actual model attempt, including applicable retries/adapters. | Council call/receipt accounting cannot consume, settle, refund or substitute for this budget, or add an exemption to it. |

Apply each limit in its own unit; the smaller ceiling rule applies only to the same quantity. For receipt counts, committed receipts plus outstanding slots must remain within the configured cap. Byte admission must simultaneously respect Council, shared-ledger, checkpoint and cumulative-log limits at their declared encodings, with protected reconciliation capacity remaining available. No concrete fit, arithmetic result or provider support is claimed here. Changing a Config limit grants no runtime access. Timeouts, cancellation or a different call ID cannot erase uncertain effects, refund call quota or permit another dispatch.

#### Joint vector and acceptance register

These entries specify evidence to obtain under a later explicit order; they are not computed vectors or executed tests. The schema-valid positive payload remains open. Review must bind each entry to exact source/schema revisions, immutable input bytes, authoritative host context, expected typed outcome and any expected retained/unchanged state. Independently agreed call/advice digest outputs must identify their framing and version without allocating a record version.

| Entry | Required positive and negative evidence | Owner and current gap |
| --- | --- | --- |
| B1: payload/schema | One complete schema-valid synthesis with exact original bytes, schema digest, provenance and approved-call binding; missing/unknown fields and invalid synthesis are rejected. | CA proposes the exact artifact and field semantics; Harness reviews its parser and binding. Exact schema/payload reference is open. |
| B2: call identity | Full native-scope vector with ordered participants and P1-A's flattened attempt fields; wrong order/count, noncanonical scalar or changed mandate is rejected. | Joint CA/Harness compatibility review; the frozen fixture's identity is not assumed equivalent. SHA results and native representation remain open. |
| B3: original bytes | Accepted exact bytes preserve their digest; semantically similar reserialization under the same call ID conflicts. Invalid UTF-8, duplicate keys, non-finite numbers and invalid Unicode are rejected before acceptance. | CA documents production serialization; Harness documents raw parser/transport entry. Neither an object fixture nor reserialized output proves original-byte handling. |
| B4: authority/scope | The authorized current call binds run/session/controller, pins and participants; foreign, revoked, reworked or changed-generation input is rejected without disclosing protected receipt content. | Harness owns native identity and authority proof. CA's synthetic scope checks are insufficient evidence of this binding. |
| B5: commit/readback | Same ID/digest returns only authorized readback; changed digest conflicts. Unknown commit stays parked. Scope movement yields `stale_scope`, not `absent_final` or redispatch permission; historical fact inspection requires separate audit authority. | Harness owns durable settlement/readback and current access checks. No historical-audit operation is implemented or authorized here. |
| B6: count/byte admission | The last slot cannot be authorized twice; all retained/reserved stored bytes and reconciliation space fit the applicable caps; uncertain effects retain their reservations. | Harness and #109 own shared schema/accounting. Exact encoding, shared cap references and independently reviewed size bounds are open. |
| B7: ordering/recovery | Advice, rework, gate advance, mandate changes and cancellation share one authoritative commit order; restart/lost reply never loses receipts or dispatches again. | Harness persistence owners supply provider and writer-fencing evidence, including the multi-process prerequisite. The synthetic SQLite fixture is not native-provider acceptance. |
| B8: model-visible input | Receipt acceptance alone adds no model input or gate authority; one separately authorized, committed/logged consumption reconstructs the exact allowed input and provenance. | Harness owns required events, catalog/SDK projections and the declared host path. No new event, SDK output or runtime wiring is created by P1-B. |

Document review can confirm ownership, locate existing immutable artifacts and record a justified mapping or an explicit gap. It cannot establish native parser behavior, size arithmetic, concurrency, restart, provider feasibility or deployed enforcement. Missing evidence stays open rather than being replaced with guessed fields, hashes, sample JSON or presumed provider capabilities.

P1-B stops for owner/Claude review with scoped CA compatibility and #109 schema-impact review. #109 retains G0 provider feasibility, one combined schema review and the owner's version/layout decision. Before phase 1 code, resolve the native/payload compatibility prerequisites and obtain a jointly allocated numeric version against merged master under a separate implementation order. This addendum allocates no version, freezes no format, authorizes no vector/size calculations or runtime tests/probes and changes no schema, ledger, event, SDK, host or model behavior. #57 integration and #119 T/F/R remain HOLD.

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
