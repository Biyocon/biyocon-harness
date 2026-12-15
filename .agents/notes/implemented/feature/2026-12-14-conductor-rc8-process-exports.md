# Agent Note: Conductor rc.8 process descriptions as engine exports

Status: implemented

English | [中文](2026-12-14-conductor-rc8-process-exports.zh.md)

## Problem

Applications that host Conductor need to show its process: which roles exist, in which order they run for a given admission, which gate each one answers, what each one delivers and where rework returns. Today that knowledge lives in engine functions, preset prose and the `conductor` tool description. An application can only copy it by hand, and a copy drifts as soon as the engine changes. Super-Desktop already embeds a fixed starting stage because the rule that lets The Conductor choose the entry exists only in the tool description.

The [shared process view roadmap](../../proposed/architecture/2026-11-13-conductor-shared-process-view-and-rollout.md) plans one versioned projection of run records for both applications. That projection interprets live run state. It still needs a static description of the process to project onto, and that description is useful before the projection lands.

## Decision

`packages/conductor/conductor` exports read-only, versioned descriptions of the process, derived from the engine's own tables and functions. They describe the process; they never decide a gate, grant authority or change a run. Record format 5 is unchanged, and no earlier export changed meaning. Conductor plugin 0.1.0-rc.8 ships them.

### Process profiles

The process depends on the admission, not on the stage alone, so every export is keyed by process profile: one admitted combination of purpose, entry and deliverable. `conductorProcessProfiles()` lists the nine profiles, three for implementation and six for analysis. Each profile comes from a synthetic admission through `admittedRoute` and `reportProducer`.

### Process model (D7)

`conductorProcessModel()` returns the description with its own `processModel` version. For each profile it lists the gated steps in run order with the gate each answers, the admitted route, the stages recorded as explicit skips with their reason, the report producer for analysis, and Devil's Advocate as producer or critic where the analysis mode differs. Ralph appears only as the Headsman's subordinate loop.

Rework edges come from the driver's rules. For each step and each defect class the step can report, the export applies those rules to a synthetic run in that state and records the outcome: a target stage with the repair returns the driver pushes, or an escalation to the owner. Implementation steps go through `stageDefectClass`, `routeGate` and `transitionRoute`, so a Gate G defect other than a report defect is an escalation. Analysis records its gates without `routeGate`; analysis steps go through `analysisDefectProblem` and `criticDefectProblem`, `analysisReworkTarget` and `transitionRoute`, so an analysis defect at Auditor or Arbiter targets the profile's report producer. The driver, gate recording, the durable-history parser and the export call these same shared functions. A structurally invalid output returns to its own stage as a report defect, and an exhausted per-gate rework limit or a critical critic finding escalates instead of following an edge; the model states both once for all profiles.

### Deliverable kinds (D3 step 1)

Each step names the kind of deliverable it produces, keyed by profile, stage and analysis mode. In analysis the report producer delivers a report candidate, Devil's Advocate as critic an analysis challenge, and Auditor and Arbiter decisions on the current candidate. The kind is a display label; checking a report's content against it is a later step.

### Gate questions (D4)

`conductorGateQuestions()` returns, for each gate and purpose that a profile uses, the owning stage, the question the gate answers and the expected deliverable in English, Danish and Chinese. Gates outside every analysis route have no analysis row. The owner reviewed the Danish wording.

### Owner portrait (D5)

The presets map a ninth profile, the run owner displayed as The Emperor, to its own portrait. It has no skill file, so it has no dispatch path, child-catalog entry or authority. The owner confirmed that the image may be distributed.

### Intake contract (D8)

`conductorIntakeContract()` returns the instruction text for choosing purpose, entry and deliverable, the selection fields `admitIntake` accepts, and the complete new-run parameters. The `conductor` tool builds its description and new-run parameters from it, and the model-facing text is unchanged. `prepareRunRequest` and `admitRunRequest` hold the tool's new-run checks, including `requireAnalysisCriteria`, so any host rejects an analysis without acceptance criteria before a run exists. The validator checks that the criteria are present, normalized and distinct; the intake instruction asks for measurable criteria, and no code judges measurability. Resuming a run stays specific to the tool.

### Historical runs

No process version is persisted. A run's record format selects its process description: the model names record format 5, and a routing change that would alter how an existing run is read needs a new record format, as the v6 track plans.

## Relation to other proposals

These exports are the static input for the [shared process view](../../proposed/architecture/2026-11-13-conductor-shared-process-view-and-rollout.md); they add no run interpretation. Owner-question presentation, the NO-GO owner question and size-based Ralph belong to the [v6 design](../../proposed/feature/2026-11-05-conductor-analysis-claim-verification.md) and its single new record version. Applications receive the exports only through a pinned, qualified engine delivery.

## Alternatives considered

**Keep application copies.** Each copy is cheap at first and diverges on the next engine change; nothing would detect the drift.

**Wait for the full shared projection.** It solves run state but blocks a correct process view and the intake rule on unrelated milestones.

**Describe the process in documentation only.** Prose cannot be compared with the driver in a test.

## Testing

Engine tests enumerate the nine profiles and derive every rework edge through the driver's rules. The described skips equal those of driven analysis runs and of `createRun`, and a snapshot pins the whole model. Gate-question tests require a row for exactly the gates each purpose uses and all three languages for every text. Intake-contract tests check the selection fields against `admitIntake`, the complete request against the shared validators, and the reviewed instruction clauses; the tool test compares the tool's complete JSON schema with the contract. A preset test pins that the filesystem provider exposes no skill for the owner profile. The packed 0.1.0-rc.8 candidate passed the offline delivery acceptance in an isolated Windows guest, including rollback to the rc.7 installation; the [release kit note](../process/2026-12-13-conductor-plugin-release-kit.md) records it.

## Consequences

Hosts draw the process, gate wording and intake rule from one engine export, so a pinned engine update changes them together. The v6 design uses the label D1 for a different decision than this note; references name the topic, not only the label.