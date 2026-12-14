# Agent Note: Conductor rc.8 process descriptions as engine exports

Status: proposed

English | [中文](2026-12-14-conductor-rc8-process-exports.zh.md)

## Problem

Applications that host Conductor need to show its process: which roles exist, in which order they run for a given admission, which gate each one answers, what each one delivers and where rework returns. Today that knowledge lives in engine functions, preset prose and the `conductor` tool description. An application can only copy it by hand, and a copy drifts as soon as the engine changes. Super-Desktop already embeds a fixed starting stage because the rule that lets The Conductor choose the entry exists only in the tool description.

The [shared process view roadmap](../architecture/2026-11-13-conductor-shared-process-view-and-rollout.md) plans one versioned projection of run records for both applications. That projection interprets live run state. It still needs a static description of the process to project onto, and that description is useful before the projection lands.

## Proposal

rc.8 adds read-only, versioned data exports to `packages/conductor/conductor`, derived from the engine's own tables and functions. They describe the process; they never decide a gate, grant authority or change a run. Record format 5 is unchanged, and no existing export changes meaning.

### Process profiles

The process depends on the admission, not on the stage alone. Every export is therefore keyed by process profile: one admitted combination of purpose, entry and deliverable. There are nine profiles, three for implementation and six for analysis. Each profile is built from a synthetic admission with `admittedRoute` and `reportProducer`, so the set of profiles and their routes come from the engine.

### Process graph (D7)

One exported process description with its own `processModel` version. For each profile it lists the gated stages in canonical order with the gate each stage answers, the admitted route, the stages recorded as explicit skips, the report producer for analysis, and Devil's Advocate as producer or critic where the analysis mode differs. Ralph appears only as the Headsman's subordinate loop, not as a gated stage.

The rework edges come from the driver, not from a defect-to-stage table. For each stage on a profile's route and each defect class the stage can report, the export applies the driver's own rules to a synthetic run in that state and records the outcome. Implementation steps go through `routeGate` and then `transitionRoute`. Analysis records its gates without `routeGate`, so analysis steps go through the shared validity rules for specialist envelopes and critics, `analysisReworkTarget` and then `transitionRoute`. The outcome is a target stage with the repair returns the driver pushes, or an escalation to the owner. A Gate G defect other than a report defect is therefore an escalation, and an analysis defect at Auditor or Arbiter targets the profile's report producer. A combination the driver rejects, such as an execution defect in analysis, has no edge. The analysis rework target, the defect class of an implementation stage and the analysis validity rules are shared functions that the driver, gate recording, the durable-history parser and the export all call.

### Deliverable type, step 1 (D3)

One exported table names the kind of deliverable for each profile, stage and analysis mode. In analysis, the report producer delivers a `ReportCandidate`, Devil's Advocate as critic delivers an `AnalysisChallenge`, and Auditor and Arbiter deliver decisions on the current candidate. Step 1 only names the type for display and report labels. Validating a report's content against its type is a later step and is not part of rc.8.

### Gate questions as data (D4)

One exported table holds, for each gate and purpose, the owning stage, the question the gate answers and the expected deliverable, in English, Danish and Chinese. A gate whose meaning depends on purpose has one row per purpose. A gate outside every analysis route has no analysis row. Harness rendering and other applications read this table instead of keeping their own wording. A missing translation is a test failure, not a fallback.

### Emperor portrait (D5)

The presets gain a ninth portrait profile for the owner, the Emperor, next to the eight role portraits. It carries no skill, dispatch path or authority, and it never appears in a child catalog as a worker. The image is shipped only after the owner confirms that it is theirs or free to use; without that confirmation this part is dropped.

### Conductor intake contract (D8)

The engine exports the contract that The Conductor uses to start a run, in two parts.

- Intake selection: the instruction text for choosing purpose, entry and deliverable, and the schema of exactly the fields `admitIntake` accepts: purpose, entry, deliverable, rationale, scope sources, plan and plan sources.
- Run request: the schema of the complete new-run input that the `conductor` tool accepts, which adds objective, constraints, acceptance criteria and material files to the selection. One exported validator runs the checks the tool runs today before `createRun`. It checks fields and material references, applies `admitIntake` to the captured materials and applies `requireAnalysisCriteria`, so an analysis without measurable acceptance criteria is rejected before a run exists.

The tool's new-run validation moves into this validator, and the tool builds its description and new-run parameters from the export, so there is one rule. Resuming a run stays specific to the tool. An application that cannot call the tool can ask The Conductor with the same contract and must still pass the result through the validator before a run exists.

### Historical runs

rc.8 does not persist a process version. A run's record format selects its process description. Each `processModel` version names the record format it describes, and the engine keeps the description for every record format it can still open. A routing change that would alter how an existing run is read needs a new record format, as the v6 track plans. rc.8 describes record format 5 only.

## Relation to other proposals

These exports are the static input that the shared projection will use; they do not replace it and add no run interpretation. Owner-question presentation, the NO-GO owner question and size-based Ralph belong to the [v6 design](2026-11-05-conductor-analysis-claim-verification.md) and its single new record version. Applications receive the exports only through a pinned, qualified engine delivery.

## Alternatives considered

**Keep application copies.** Each copy is cheap at first and diverges on the next engine change; nothing would detect the drift.

**Wait for the full shared projection.** It solves run state but blocks a correct process view and the intake rule on unrelated milestones.

**Describe the process in documentation only.** Prose cannot be compared with the driver in a test.

## Acceptance criteria

- Tests enumerate all nine profiles, every stage on each route and every defect class, and derive each rework edge through the driver's rules and `transitionRoute`. The described skips match driven analysis runs and `createRun`. They cover Gate G escalations and analysis defects that target the report producer.
- The deliverable and gate tables have a row for every profile stage, analysis mode and gate a purpose uses.
- The run-request validator and the `conductor` tool accept and reject the same new-run inputs on shared cases, including an analysis without acceptance criteria.
- A golden of each exported structure, with its version, changes only together with a version decision.
- The process description names record format 5, and a test fails if the record format changes without a matching description.
- The `conductor` tool's description and new-run parameters equal the export.
- All gate-question rows are present in English, Danish and Chinese.
- The Emperor profile never enters dispatch, child catalogs or authority checks.
- The packed rc.8 candidate passes the offline delivery trial, including rollback to rc.7.

## Risks

The v6 design uses the label D1 for a different decision than this plan; references must name the topic, not only the label. The Emperor image depends on the owner's confirmation. Translation quality for the gate questions needs owner review in Danish. Moving the new-run validation and the analysis revision target into shared functions touches the driver and the tool; both moves must keep the existing tests unchanged and must not change behaviour.