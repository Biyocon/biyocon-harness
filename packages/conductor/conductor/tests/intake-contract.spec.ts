import { describe, expect, it } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import {
  admitIntake, admitRunRequest, captureIntakeMaterial, CONDUCTOR_INTAKE_CONTRACT_VERSION, conductorIntakeContract, prepareRunRequest,
} from '../src/index.ts'
import type { ConductorRunRequest } from '../src/index.ts'

const request = captureIntakeMaterial('current-request', 'Analyse planning/steps.txt.', { sessionId: SessionId('test-parent'), eventIndex: 0 })
const steps = captureIntakeMaterial('planning/steps.txt', 'Step one.')
const values: Record<string, unknown> = {
  purpose: 'analysis', entry: 'strategist', deliverable: 'answer', rationale: 'The owner supplied a plan.',
  materialFiles: ['planning/steps.txt'], scopeSources: ['current-request'], plan: ['Step one.'], planSources: ['planning/steps.txt'],
  objective: 'Assess the plan.', constraints: ['read only'], scope: ['planning'], inputArtifacts: ['notes'],
  allowedPaths: ['planning'], excludedPaths: ['secrets'], sourceBaseline: 'abc123', acceptanceCriteria: ['Name every risk.'],
  authority: { owner: 'owner' },
}

describe('Conductor intake contract', () => {
  it('selects exactly the fields admitIntake accepts', () => {
    const contract = conductorIntakeContract()
    expect(contract.version).toBe(CONDUCTOR_INTAKE_CONTRACT_VERSION)
    const selection = Object.fromEntries(Object.keys(contract.selection).map(key => [key, values[key]]))
    expect(Object.keys(selection)).toEqual(['purpose', 'entry', 'deliverable', 'rationale', 'scopeSources', 'plan', 'planSources'])
    expect(admitIntake(selection, [request, steps])).toMatchObject({ purpose: 'analysis', entry: 'strategist' })
  })

  it('describes a complete run request that the shared validators accept', () => {
    const contract = conductorIntakeContract()
    const complete = Object.fromEntries(Object.keys(contract.runRequest).map(key => [key, values[key]])) as unknown as ConductorRunRequest
    expect(Object.keys(complete)).toEqual(Object.keys(values))
    expect(prepareRunRequest(complete).materialFiles).toEqual(['planning/steps.txt'])
    expect(admitRunRequest(complete, [request, steps])).toMatchObject({ acceptanceCriteria: ['Name every risk.'], sourceBaseline: 'abc123' })
    expect(contract.runRequest).toMatchObject({ objective: { required: true }, entry: { enum: ['detective', 'strategist', 'devils-advocate'] } })
  })

  it('returns instruction text and a fresh copy', () => {
    const contract = conductorIntakeContract()
    expect(contract.instruction.choose).toContain('Analysis requires deliverable answer or recommendations and at least one measurable acceptanceCriteria item.')
    expect(contract.instruction.choose).toContain('entry detective, strategist or devils-advocate, with an intake rationale')
    expect(contract.instruction.sources).toContain('never inspect files before this call or invent source ids')
    expect(contract.instruction.sources).toContain('Scope and plan sources must reference current-request or those material paths.')
    expect(contract.selection).toMatchObject({ rationale: { required: true } })
    delete contract.runRequest.objective
    expect(conductorIntakeContract().runRequest).toHaveProperty('objective')
  })
})
