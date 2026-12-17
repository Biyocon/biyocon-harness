import { describe, expect, it } from 'vitest'
import {
  APPROVED_CAP_USD, chargeUsd, CostGuard, fillerText, g0Cases, isPeak, LONG_CONTEXT_BYTES, msUntilNextPeak, nearPeak, priceFor,
  summarizeByteBound, TEMPLATE_ALLOWANCE_TOKENS, worstCaseUsd,
} from './conductor-g0-lib.ts'
import type { G0Case, Observation } from './conductor-g0-lib.ts'
import { runG0, syntheticTransport, usageFromSse } from './conductor-g0.ts'
import type { Transport } from './conductor-g0.ts'

// Tuesday 15 December 2026: 23:00 UTC is off-peak, 02:00 UTC the next day is peak.
const OFF_PEAK = new Date('2026-12-15T23:00:00Z')
const PEAK = new Date('2026-12-16T02:00:00Z')

describe('conductor G0 request matrix', () => {
  it('sends 48 distinct, deterministic requests per route', () => {
    const cases = g0Cases()
    expect(cases).toHaveLength(48)
    expect(new Set(cases.map(entry => entry.id)).size).toBe(48)
    const kinds = Object.fromEntries(['unicode', 'json', 'tools', 'history', 'cache', 'long']
      .map(kind => [kind, cases.filter(entry => entry.kind === kind).length]))
    expect(kinds).toEqual({ unicode: 8, json: 8, tools: 8, history: 8, cache: 10, long: 6 })
    expect(JSON.stringify(g0Cases())).toBe(JSON.stringify(cases))
  })

  it('repeats each cache case exactly apart from its identity', () => {
    const cases = g0Cases()
    for (const repeat of cases.filter(entry => entry.repeatOf !== undefined)) {
      const first = cases.find(entry => entry.id === repeat.repeatOf)
      expect(first).toBeDefined()
      expect({ ...repeat, id: first?.id, repeatOf: undefined }).toEqual({ ...first, repeatOf: undefined })
    }
  })

  it('sizes filler text within one word of the target', () => {
    for (const bytes of [1024, ...LONG_CONTEXT_BYTES]) {
      const size = new TextEncoder().encode(fillerText(7, bytes)).length
      expect(size).toBeLessThanOrEqual(bytes)
      expect(size).toBeGreaterThan(bytes - 16)
    }
  })
})

describe('conductor G0 guards', () => {
  it('recognizes the peak periods and a call that would run into one', () => {
    expect(isPeak(PEAK)).toBe(true)
    expect(isPeak(new Date('2026-12-16T07:30:00Z'))).toBe(true)
    expect(isPeak(new Date('2026-12-16T05:00:00Z'))).toBe(false)
    expect(isPeak(new Date('2026-12-19T02:00:00Z'))).toBe(false)
    expect(isPeak(OFF_PEAK)).toBe(false)
    expect(nearPeak(new Date('2026-12-16T00:50:00Z'))).toBe(true)
    expect(nearPeak(OFF_PEAK)).toBe(false)
  })

  it('finds the next peak start across nights and weekends', () => {
    expect(msUntilNextPeak(OFF_PEAK)).toBe(2 * 3_600_000)
    expect(msUntilNextPeak(new Date('2026-12-16T04:30:00Z'))).toBe(90 * 60_000)
    expect(msUntilNextPeak(new Date('2026-12-18T12:00:00Z'))).toBe((2 * 24 + 13) * 3_600_000)
  })

  it('prices calls from reported usage and from the worst case before sending', () => {
    expect(chargeUsd('deepseek-v4-pro', { promptTokens: 1_000_000, cacheHitTokens: 0, cacheMissTokens: 1_000_000, completionTokens: 0 })).toBeCloseTo(0.66)
    expect(chargeUsd('deepseek-v4-flash', { promptTokens: 2_000_000, cacheHitTokens: 1_000_000, cacheMissTokens: 1_000_000, completionTokens: 1_000_000 })).toBeCloseTo(0.753)
    expect(worstCaseUsd('deepseek-v4-flash', 1_000_000 - TEMPLATE_ALLOWANCE_TOKENS, 0)).toBeCloseTo(0.15)
    expect(() => priceFor('unknown-model')).toThrow('no recorded price')
  })

  it('never admits a call past the approved cap', () => {
    expect(() => new CostGuard(APPROVED_CAP_USD + 0.01)).toThrow('at most the approved')
    expect(() => new CostGuard(0)).toThrow('above 0')
    const guard = new CostGuard(1)
    expect(guard.admits(1)).toBe(true)
    guard.settle(0.75)
    expect(guard.admits(0.25)).toBe(true)
    expect(guard.admits(0.26)).toBe(false)
    expect(() => { guard.settle(-1) }).toThrow('negative')
    expect(guard.spentUsd).toBe(0.75)
  })
})

describe('conductor G0 byte bound', () => {
  const observation = (requestBytes: number, promptTokens: number): Observation => ({
    caseId: 'c', model: 'm', requestBytes, sends: 1, chargedUsd: 0,
    usage: { promptTokens, cacheHitTokens: 0, cacheMissTokens: promptTokens, completionTokens: 1 },
  })

  it('selects a margin above the worst undercount', () => {
    expect(summarizeByteBound('m', [observation(1000, 300), observation(400, 420)])).toEqual({
      model: 'm', measured: 2, worstUndercountTokens: 20, maxTokensPerByte: 1.05, selectedMarginTokens: 256, holds: true,
    })
    expect(summarizeByteBound('m', [observation(100, 400)]).selectedMarginTokens).toBe(512)
    expect(summarizeByteBound('other', [observation(1, 1)]).holds).toBeNull()
  })

  it('reads the last provider usage from a raw stream', () => {
    const wire = [
      'data: {"choices":[]}',
      'data: not json',
      'data: {"usage":{"prompt_tokens":10,"completion_tokens":2,"prompt_cache_hit_tokens":4}}',
      'data: [DONE]',
    ].join('\n')
    expect(usageFromSse(wire)).toEqual({ promptTokens: 10, cacheHitTokens: 4, cacheMissTokens: 6, completionTokens: 2 })
    expect(usageFromSse('data: [DONE]')).toBeUndefined()
  })
})

describe('conductor G0 run on the real DeepSeek route', () => {
  const cases: G0Case[] = g0Cases().filter(entry => ['unicode-4', 'json-1', 'history-3'].includes(entry.id))

  it('captures each serialized request once, without keys or request text in the report', async () => {
    const bodies: string[] = []
    const transport: Transport = async (input, init) => {
      bodies.push(typeof init?.body === 'string' ? init.body : '')
      return syntheticTransport(input, init)
    }
    const report = await runG0({ mode: 'keyless', models: ['deepseek-v4-flash'], cases, transport, now: () => OFF_PEAK })
    expect(report.observations.map(entry => [entry.caseId, entry.sends])).toEqual([['unicode-4', 1], ['json-1', 1], ['history-3', 1]])
    expect(report.observations.map(entry => entry.requestBytes)).toEqual(bodies.map(body => Buffer.byteLength(body, 'utf8')))
    expect(report.observations.every(entry => entry.usage !== undefined && entry.error === undefined)).toBe(true)
    expect(report.byteBound[0]?.holds).toBe(true)
    expect(report.g0Pass).toBe(false)
    const text = JSON.stringify(report)
    expect(text).not.toContain('sk-g0-keyless-fixture')
    expect(text).not.toContain('Emoji run')
    expect(bodies[2]).toContain('"tool_calls"')
    expect(process.env.DSH_G0_KEYLESS_KEY).toBeUndefined()
  })

  it.each([429, 500])('sends a failing request once (%i) and records the failure', async (status) => {
    let sends = 0
    const transport: Transport = async () => {
      sends += 1
      return new Response('{"error":{"message":"fixture"}}', { status, headers: { 'content-type': 'application/json' } })
    }
    const report = await runG0({ mode: 'keyless', models: ['deepseek-v4-flash'], cases: cases.slice(0, 1), transport, now: () => OFF_PEAK })
    expect(sends).toBe(1)
    expect(report.observations[0]?.sends).toBe(1)
    expect(report.observations[0]?.error).toBeDefined()
  })

  it('refuses paid work without approval, without a key or near a peak period', async () => {
    const transport: Transport = () => Promise.reject(new Error('must not send'))
    await expect(runG0({ mode: 'paid', cases, transport, now: () => OFF_PEAK, apiKeyEnv: 'DSH_G0_TEST_KEY' })).rejects.toThrow('requires --approval')
    await expect(runG0({ mode: 'paid', cases, transport, approval: 'owner', now: () => OFF_PEAK, apiKeyEnv: 'DSH_G0_UNSET_KEY' })).rejects.toThrow('requires DSH_G0_UNSET_KEY')
    process.env.DSH_G0_TEST_KEY = 'sk-g0-test-fixture'
    try {
      await expect(runG0({ mode: 'paid', cases, transport, approval: 'owner', now: () => PEAK, apiKeyEnv: 'DSH_G0_TEST_KEY' })).rejects.toThrow('peak')
    } finally {
      delete process.env.DSH_G0_TEST_KEY
    }
  })

  it('bounds each paid send by an absolute deadline before the next peak', async () => {
    // The adapter aborts its own controller once the stream ends, so the
    // signal state is recorded when the request is sent.
    const seen: { isSignal: boolean; abortedAtSend: boolean }[] = []
    const transport: Transport = async (input, init) => {
      seen.push({ isSignal: init?.signal instanceof AbortSignal, abortedAtSend: init?.signal?.aborted ?? true })
      return syntheticTransport(input, init)
    }
    process.env.DSH_G0_TEST_KEY = 'sk-g0-test-fixture'
    try {
      const report = await runG0({
        mode: 'paid', models: ['deepseek-v4-flash'], cases: cases.slice(0, 1), transport, approval: 'owner',
        now: () => new Date('2026-12-16T00:40:00Z'), apiKeyEnv: 'DSH_G0_TEST_KEY',
      })
      expect(report.observations[0]?.deadlineMs).toBe(19 * 60_000)
      expect(seen[0]).toEqual({ isSignal: true, abortedAtSend: false })
    } finally {
      delete process.env.DSH_G0_TEST_KEY
    }
  })

  it('stops before a send that would cross the cap', async () => {
    let sends = 0
    const transport: Transport = async (input, init) => {
      sends += 1
      return syntheticTransport(input, init)
    }
    process.env.DSH_G0_TEST_KEY = 'sk-g0-test-fixture'
    try {
      const report = await runG0({
        mode: 'paid', models: ['deepseek-v4-pro'], cases, transport, capUsd: 0.000_01, approval: 'owner',
        now: () => OFF_PEAK, apiKeyEnv: 'DSH_G0_TEST_KEY',
      })
      expect(sends).toBe(0)
      expect(report.stoppedBy).toBe('cost-cap')
      expect(report.observations).toEqual([])
      expect(report.spentUsd).toBe(0)
    } finally {
      delete process.env.DSH_G0_TEST_KEY
    }
  })
})
