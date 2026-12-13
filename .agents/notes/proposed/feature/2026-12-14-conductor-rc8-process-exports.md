# Agent Note: Conductor rc.8 process descriptions as engine exports

Status: proposed

English | [中文](2026-12-14-conductor-rc8-process-exports.zh.md)

## Problem

Applications that host Conductor need to show its process: which roles exist, in which order they run for a given admission, which gate each one answers, what each one delivers and where rework returns. Today that knowledge lives in engine functions, preset prose and the `conductor` tool description. An application can only copy it by hand, and a copy drifts as soon as the engine changes. Super-Desktop already embeds a fixed starting stage because the rule that lets The Conductor choose the entry exists only in the tool description.

The [shared process view roadmap](../architecture/2026-11-13-conductor-shared-process-view-and-rollout.md) plans one versioned projection of run records for both applications. That projection interprets live run state. It still needs a static description of the process to project onto, and that description is useful before the projection lands.

## Proposal

rc.8 adds read-only, versioned data exports to `packages/conductor/conductor`, derived from the engine's own tables and functions. They describe the process; they never decide a gate, grant authority or change a run. Record format 5 is unchanged, and no existing export changes meaning.

### Process graph (D7)

One exported process description with its own `processModel` version. It lists the gated stages in canonical order with the gate each stage answers, the admitted route for every combination of purpose, entry and deliverable, the rework target for every defect class at every stage, and the stages each route records as explicit skips. Every field is computed from `GATED_STAGES`, `admittedRoute`, `routeGate` and `reworkTarget`, so the graph cannot disagree with the driver. Ralph appears only as the Headsman's subordinate loop, not as a gated stage.

### Deliverable type per stage, step 1 (D3)

One exported table maps each gated stage to the kind of deliverable it produces, derived from the stage alone. Step 1 only names the type for display and report labels. Validating a report's content against its type is a later step and is not part of rc.8.

### Gate questions as data (D4)

One exported table holds, for each gate, its owning stage, the question the gate answers and the expected deliverable, in English, Danish and Chinese. Harness rendering and other applications read this table instead of keeping their own wording. A missing translation is a test failure, not a fallback.

### Emperor portrait (D5)

The presets gain a ninth portrait profile for the owner, the Emperor, next to the eight role portraits. It carries no skill, dispatch path or authority, and it never appears in a child catalog as a worker. The image is shipped only after the owner confirms that it is theirs or free to use; without that confirmation this part is dropped.

### Conductor intake contract (D8)

The engine exports the intake contract that The Conductor uses to start a run: the instruction text for choosing purpose, entry and deliverable, the parameter schema for purpose, entry, deliverable, rationale, material files, scope sources, plan and plan sources, and a validator that delegates to `admitIntake`. The `conductor` tool builds its description and parameters from this export, so there is one rule. An application that cannot call the tool can ask The Conductor with the same contract and must still pass the result through the validator before a run exists.

## Relation to other proposals

These exports are the static input that the shared projection will use; they do not replace it and add no run interpretation. Owner-question presentation, the NO-GO owner question and size-based Ralph belong to the [v6 design](2026-11-05-conductor-analysis-claim-verification.md) and its single new record version. Applications receive the exports only through a pinned, qualified engine delivery.

## Alternatives considered

**Keep application copies.** Each copy is cheap at first and diverges on the next engine change; nothing would detect the drift.

**Wait for the full shared projection.** It solves run state but blocks a correct process view and the intake rule on unrelated milestones.

**Describe the process in documentation only.** Prose cannot be compared with the driver in a test.

## Acceptance criteria

- Tests derive every process-graph field from the engine functions and fail on any mismatch, including every admitted route and rework target.
- A golden of each exported structure, with its version, changes only together with a version decision.
- The `conductor` tool's parameter schema and description equal the intake export.
- All gate-question rows are present in English, Danish and Chinese.
- The Emperor profile never enters dispatch, child catalogs or authority checks.
- The packed rc.8 candidate passes the offline delivery trial, including rollback to rc.7.

## Risks

The v6 design uses the label D1 for a different decision than this plan; references must name the topic, not only the label. The Emperor image depends on the owner's confirmation. Translation quality for the gate questions needs owner review in Danish.