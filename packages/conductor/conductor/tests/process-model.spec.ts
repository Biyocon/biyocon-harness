import { describe, expect, it } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import {
  admitIntake, captureIntakeMaterial, ConductorRunId, CONDUCTOR_PROCESS_MODEL_VERSION, CONDUCTOR_PROCESS_RECORD_FORMAT,
  CONDUCTOR_RECORD_FORMAT_VERSION, conductorProcessModel, conductorProcessProfiles, createRun, describeConductorProcess, drive,
} from '../src/index.ts'
import type { ConductorEntry, ConductorProcessDescription, ConductorRun, GateRecord, ReportDeliverable } from '../src/index.ts'
import { acceptedReport, analysisReply, analysisRun, withAnalysisDispatch } from './intake-fixtures.ts'

const skipsOf = (history: readonly GateRecord[]) => history.filter(gate => gate.kind === 'skipped')
  .map(gate => ({ gate: gate.gate, reason: gate.kind === 'skipped' ? gate.reason : undefined }))
const describedSkips = (description: ConductorProcessDescription) => description.skips.map(({ gate, reason }) => ({ gate, reason }))
const step = (description: ConductorProcessDescription, stage: string, mode?: string) =>
  description.steps.find(item => item.stage === stage && (mode === undefined || item.mode === mode))

describe('Conductor process model', () => {
  it('describes record format 5 and changes only with a version decision', () => {
    expect(CONDUCTOR_PROCESS_RECORD_FORMAT).toBe(CONDUCTOR_RECORD_FORMAT_VERSION)
    expect(CONDUCTOR_PROCESS_MODEL_VERSION).toBe(1)
    expect(conductorProcessModel()).toMatchSnapshot()
  })

  it('lists the nine admitted profiles and returns a fresh copy', () => {
    expect(conductorProcessProfiles()).toHaveLength(9)
    const first = conductorProcessModel()
    first.profiles[0]!.route.pop()
    expect(conductorProcessModel().profiles[0]!.route).toHaveLength(7)
    expect(first.subordinateLoops).toEqual([{ owner: 'headsman', stage: 'ralph' }])
    expect(first.escalatesInstead).toEqual(['rework-limit-exhausted', 'critical-critic-finding'])
  })

  it('escalates implementation Gate G defects other than a report defect', () => {
    const arbiter = step(describeConductorProcess({ purpose: 'implementation', entry: 'detective' }), 'arbiter')
    expect(arbiter?.rework).toEqual(['scope', 'plan', 'delivery'].map(defect => ({ defect, outcome: { kind: 'escalate' } })))
  })

  it('returns analysis defects to the admitted report producer', () => {
    const description = describeConductorProcess({ purpose: 'analysis', entry: 'detective', deliverable: 'recommendations' })
    expect(description.reportProducer).toBe('strategist')
    expect(step(description, 'detective')).toMatchObject({ mode: 'specialist', deliverable: 'prerequisite-report' })
    expect(step(description, 'auditor')?.rework).toContainEqual({ defect: 'analysis',
      outcome: { kind: 'rework', target: 'strategist', repairReturns: [{ stage: 'strategist', returnTo: 'devils-advocate' }] } })
    expect(step(description, 'arbiter')).toMatchObject({ deliverable: 'report-decision',
      rework: [{ defect: 'analysis', outcome: { kind: 'rework', target: 'strategist' } }] })
  })

  it('offers critic scope and plan rework only on their admitted routes', () => {
    const defects = (entry: ConductorEntry, deliverable: ReportDeliverable) => step(describeConductorProcess({
      purpose: 'analysis', entry, deliverable }), 'devils-advocate', 'critic')?.rework.map(edge => edge.defect)
    expect(defects('detective', 'answer')).toEqual(['scope', 'report'])
    expect(defects('detective', 'recommendations')).toEqual(['scope', 'plan', 'report'])
    expect(defects('strategist', 'answer')).toEqual(['plan', 'report'])
    expect(defects('devils-advocate', 'answer')).toEqual(['report'])
    const entryDevil = describeConductorProcess({ purpose: 'analysis', entry: 'devils-advocate', deliverable: 'answer' })
    expect(entryDevil.steps.map(item => `${item.stage}:${item.mode}`))
      .toEqual(['devils-advocate:producer', 'devils-advocate:critic', 'auditor:specialist', 'arbiter:specialist'])
  })

  it.each(conductorProcessProfiles().flatMap(profile => profile.purpose === 'analysis' ? [[profile.entry, profile.deliverable] as const] : []))(
    'records the same skips as a driven %s/%s analysis run', async (entry, deliverable) => {
      const result = await drive(analysisRun(entry, deliverable), withAnalysisDispatch({
        authorizeExecution: () => { throw new Error('Analysis must never request approval') },
        dispatchSpecialist: (stage, run) => Promise.resolve(analysisReply(run, stage)),
        dispatchArbiter: run => Promise.resolve(acceptedReport(run)),
      }), () => Promise.resolve())
      expect(result.kind).toBe('report')
      const described = describeConductorProcess({ purpose: 'analysis', entry, deliverable })
      expect(skipsOf(result.run.history)).toEqual(expect.arrayContaining(describedSkips(described)))
      expect(skipsOf(result.run.history)).toHaveLength(described.skips.length)
    })

  it.each(['detective', 'strategist', 'devils-advocate'] as const)('records the same supplied-work skips as createRun for %s implementation entry', (entry) => {
    const admission = admitIntake({ purpose: 'implementation', entry, rationale: 'The owner supplied earlier work.' },
      [captureIntakeMaterial('current-request', 'Implement the owner task.', { sessionId: SessionId('test-parent'), eventIndex: 0 })])
    const run: ConductorRun = createRun(ConductorRunId('CON-2026-0001'), { admission, objective: 'Implement it.', authority: { owner: 'owner' } })
    const described = describeConductorProcess({ purpose: 'implementation', entry })
    expect(skipsOf(run.history)).toEqual(describedSkips(described))
    expect(described.steps[0]?.stage).toBe(entry)
  })
})
