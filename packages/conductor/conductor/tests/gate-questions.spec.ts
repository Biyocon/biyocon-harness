import { describe, expect, it } from 'vitest'
import { conductorGateQuestions, conductorProcessModel, stageOfGate } from '../src/index.ts'

describe('Conductor gate questions', () => {
  it('has one row for every gate each purpose uses, and no other', () => {
    const used = new Set(conductorProcessModel().profiles.flatMap(profile => profile.steps
      .map(step => `${step.gate}:${profile.profile.purpose}`)))
    const rows = conductorGateQuestions()
    expect(rows.map(row => `${row.gate}:${row.purpose}`).sort()).toEqual([...used].sort())
    expect(rows.every(row => row.stage === stageOfGate(row.gate))).toBe(true)
  })

  it('has every question and deliverable in English, Danish and Chinese', () => {
    for (const row of conductorGateQuestions()) {
      for (const text of [row.question, row.deliverable]) {
        expect(Object.keys(text).sort()).toEqual(['da', 'en', 'zh'])
        expect([text.en, text.da, text.zh].every(value => value.length > 0 && value === value.trim())).toBe(true)
      }
    }
  })

  it('returns a fresh copy', () => {
    const rows = conductorGateQuestions()
    rows[0]!.question.en = 'changed'
    expect(conductorGateQuestions()[0]!.question.en).not.toBe('changed')
  })
})
