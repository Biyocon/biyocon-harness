import { describe, expect, it } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import { admitRunRequest, analysisReworkTarget, captureIntakeMaterial, normalizedStringList, prepareRunRequest } from '../src/index.ts'
import type { ConductorRunRequest } from '../src/index.ts'

const request = captureIntakeMaterial('current-request', 'Review the plan in planning/steps.txt.', { sessionId: SessionId('test-parent'), eventIndex: 0 })
const plan = captureIntakeMaterial('planning/steps.txt', 'Step one.')
const base: ConductorRunRequest = {
  purpose: 'implementation', entry: 'detective', rationale: 'The owner supplied only a request.',
  objective: 'Implement the owner task.', authority: { owner: 'owner' },
}

describe('Conductor run request', () => {
  it('prepares normalized shared fields with empty defaults', () => {
    expect(prepareRunRequest({ ...base, objective: '  Implement the owner task.  ' })).toEqual({
      objective: 'Implement the owner task.', authority: { owner: 'owner' },
      allowedPaths: [], excludedPaths: [], materialFiles: [],
    })
    const lists = { allowedPaths: ['src'], excludedPaths: ['secrets'], materialFiles: ['planning/steps.txt'] }
    expect(prepareRunRequest({ ...base, ...lists })).toMatchObject(lists)
  })

  it.each([
    [{ closeoutAuthorization: {} }, /closeout authorization is host-only/],
    [{ objective: '   ' }, /objective must be a non-empty string/],
    [{ authority: undefined }, /non-empty normalized owner/],
    [{ authority: { owner: '' } }, /non-empty normalized owner/],
    [{ authority: { owner: ' owner' } }, /non-empty normalized owner/],
    [{ allowedPaths: [''] }, /allowedPaths must contain only non-empty normalized paths/],
    [{ excludedPaths: ['a', 'a'] }, /excludedPaths must not contain duplicates/],
    [{ materialFiles: [' planning/steps.txt'] }, /materialFiles must contain only non-empty normalized strings/],
  ])('rejects %j before any material is captured', (override, error) => {
    expect(() => prepareRunRequest({ ...base, ...override } as ConductorRunRequest)).toThrow(error)
  })

  it('normalizes string lists and rejects blanks and duplicates', () => {
    expect(normalizedStringList(undefined, 'scope')).toEqual([])
    const items = ['a', 'b']
    const normalized = normalizedStringList(items, 'scope')
    expect(normalized).toEqual(items)
    expect(normalized).not.toBe(items)
    expect(() => normalizedStringList([''], 'scope')).toThrow(/scope must contain only non-empty normalized strings/)
    expect(() => normalizedStringList(['a', 'a'], 'scope')).toThrow(/scope must not contain duplicates/)
  })

  it('admits an implementation request with its remaining fields', () => {
    const admitted = admitRunRequest({ ...base, scope: ['src'], inputArtifacts: ['notes'], constraints: ['offline'],
      sourceBaseline: 'abc123' }, [request])
    expect(admitted).toMatchObject({ admission: { purpose: 'implementation', entry: 'detective' }, scope: ['src'],
      inputArtifacts: ['notes'], constraints: ['offline'], acceptanceCriteria: [], sourceBaseline: 'abc123' })
    expect(admitRunRequest(base, [request])).not.toHaveProperty('sourceBaseline')
  })

  it('admits an analysis request with sources, plan and acceptance criteria', () => {
    const admitted = admitRunRequest({ ...base, purpose: 'analysis', entry: 'strategist', deliverable: 'recommendations',
      scopeSources: ['current-request'], plan: ['Step one.'], planSources: ['planning/steps.txt'],
      acceptanceCriteria: ['Name every risk.'] }, [request, plan])
    expect(admitted.admission).toMatchObject({ purpose: 'analysis', deliverable: 'recommendations',
      scopeSources: [request.id], plan: ['Step one.'], planSources: [plan.id] })
    expect(admitted.acceptanceCriteria).toEqual(['Name every risk.'])
  })

  it('rejects an analysis request without acceptance criteria before a run exists', () => {
    const analysis = { ...base, purpose: 'analysis', deliverable: 'answer' }
    expect(() => admitRunRequest(analysis, [request])).toThrow(/requires at least one acceptanceCriteria item/)
    expect(() => admitRunRequest({ ...analysis, acceptanceCriteria: ['a', 'a'] }, [request]))
      .toThrow(/acceptanceCriteria must not contain duplicates/)
  })

  it.each([
    ['scope', 'auditor', 'detective'],
    ['plan', 'arbiter', 'strategist'],
    ['analysis', 'auditor', 'strategist'],
    ['report', 'devils-advocate', 'devils-advocate'],
  ] as const)('returns %s rework from %s to %s', (defect, stage, target) => {
    expect(analysisReworkTarget(defect, stage, 'strategist')).toBe(target)
  })
})
