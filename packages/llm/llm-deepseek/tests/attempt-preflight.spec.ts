import { afterEach, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { Context } from '@deepseek-ai/cordis'
import LlmRuntime, { createUserMessage, LlmError, ReasoningEffortId } from '@deepseek-ai/dsh-llm'
import type { GenerateOptions, LlmAttemptRequest, StreamChunk } from '@deepseek-ai/dsh-llm'
import type { AnonymousUserId } from '@deepseek-ai/dsh-anonymous-user-id'
import { DEEPSEEK_SERIALIZER_ID, DeepSeekAdapter, resolveAdapterOptions } from '@deepseek-ai/dsh-llm-deepseek'
import { closeMockServers, mockServer, textEvents } from './mock-server.ts'

const TEST_USER_ID = '00000000-0000-4000-8000-000000000001' as AnonymousUserId
const SECRET = 'sk-preflight-test-secret'

afterEach(async () => {
  await closeMockServers()
})

function adapterFor(baseURL: string): DeepSeekAdapter {
  return new DeepSeekAdapter({
    options: () => resolveAdapterOptions({ baseURL }),
    resolveApiKey: () => Promise.resolve(SECRET),
    resolveUserId: () => TEST_USER_ID,
  })
}

function request(attemptPreflight: GenerateOptions['attemptPreflight']): GenerateOptions {
  return {
    provider: 'deepseek',
    model: 'deepseek-v4-flash',
    system: 'Be brief.',
    maxTokens: 16,
    reasoningEffort: ReasoningEffortId('high'),
    messages: [createUserMessage({ content: [{ type: 'text', text: 'hæ 😀 {"a":"\\n"}' }], source: { kind: 'plugin', plugin: 'test' } })],
    tools: [{ name: 'lookup', description: 'Look up.', parameters: { type: 'object' } }],
    ...attemptPreflight === undefined ? {} : { attemptPreflight },
  }
}

async function drain(stream: AsyncIterable<StreamChunk>): Promise<StreamChunk[]> {
  const chunks: StreamChunk[] = []
  for await (const chunk of stream) chunks.push(chunk)
  return chunks
}

describe('DeepSeek attempt preflight', () => {
  it('describes the exact sent body before the request leaves', async () => {
    const server = await mockServer([{ kind: 'sse', events: textEvents }])
    const seen: { attempt: LlmAttemptRequest; requestsBefore: number }[] = []

    await drain(adapterFor(server.url).stream(request((attempt) => {
      seen.push({ attempt, requestsBefore: server.requests.length })
      return Promise.resolve()
    })))

    expect(server.requests).toHaveLength(1)
    expect(seen).toHaveLength(1)
    const { attempt, requestsBefore } = seen[0] ?? expect.unreachable()
    expect(requestsBefore).toBe(0)
    const sent = Buffer.from(JSON.stringify(server.requests[0]), 'utf8')
    expect(attempt).toEqual({
      provider: 'deepseek',
      model: 'deepseek-v4-flash',
      endpoint: `${server.url}/chat/completions`,
      serializer: DEEPSEEK_SERIALIZER_ID,
      bodyBytes: sent.byteLength,
      bodySha256: createHash('sha256').update(sent).digest('hex'),
      maxTokens: 16,
      reasoning: 'high',
      messageCount: 2,
      toolCount: 1,
    })
    expect(Object.isFrozen(attempt)).toBe(true)
    expect(JSON.stringify(attempt)).not.toContain(SECRET)
    expect(JSON.stringify(attempt)).not.toContain('hæ')
  })

  it('omits absent settings and reports thinking when effort is off', async () => {
    const server = await mockServer([{ kind: 'sse', events: textEvents }, { kind: 'sse', events: textEvents }])
    const seen: LlmAttemptRequest[] = []
    const record = (attempt: LlmAttemptRequest): Promise<void> => { seen.push(attempt); return Promise.resolve() }
    const adapter = adapterFor(server.url)

    await drain(adapter.stream({ provider: 'deepseek', model: 'deepseek-v4-flash', messages: [], attemptPreflight: record }))
    await drain(adapter.stream({
      provider: 'deepseek', model: 'deepseek-v4-flash', messages: [], reasoningEffort: ReasoningEffortId('off'), attemptPreflight: record,
    }))

    expect(seen[0]).not.toHaveProperty('maxTokens')
    expect(seen[0]).not.toHaveProperty('reasoning')
    expect(seen[0]).toMatchObject({ messageCount: 0, toolCount: 0 })
    expect(seen[1]).toMatchObject({ reasoning: 'disabled' })
  })

  it('reports a cancellation during the preflight as an abort without sending', async () => {
    const server = await mockServer([{ kind: 'sse', events: textEvents }])
    const controller = new AbortController()

    await expect(drain(adapterFor(server.url).stream({
      ...request(() => {
        controller.abort('caller stopped')
        return Promise.reject(new Error('preflight saw the abort'))
      }),
      signal: controller.signal,
    }))).rejects.toMatchObject({ code: 'ABORTED' })
    expect(server.requests).toHaveLength(0)
  })

  it('sends nothing when the preflight refuses', async () => {
    const server = await mockServer([{ kind: 'sse', events: textEvents }])

    await expect(drain(adapterFor(server.url).stream(request(() => Promise.reject(new Error('budget exhausted'))))))
      .rejects.toMatchObject({ code: 'ATTEMPT_REFUSED' })
    expect(server.requests).toHaveLength(0)
  })

  it('keeps the code of a refusal that is already an LlmError', async () => {
    const server = await mockServer([{ kind: 'sse', events: textEvents }])

    await expect(drain(adapterFor(server.url).stream(request(() => Promise.reject(new LlmError('no room', 'BUDGET_EXHAUSTED'))))))
      .rejects.toMatchObject({ code: 'BUDGET_EXHAUSTED' })
    expect(server.requests).toHaveLength(0)
  })

  it('runs once per actual send and becomes a terminal error through the runtime', async () => {
    const server = await mockServer([
      { kind: 'sse', events: textEvents },
      { kind: 'sse', events: textEvents },
    ])
    const ctx = new Context()
    await ctx.plugin(LlmRuntime)
    ctx.llm.registerAdapter(['deepseek'], adapterFor(server.url))
    let calls = 0
    const counted = (): Promise<void> => {
      calls++
      return calls === 3 ? Promise.reject(new Error('stop')) : Promise.resolve()
    }

    await drain(ctx.llm.stream(request(counted)))
    await drain(ctx.llm.stream(request(counted)))
    const refused = await drain(ctx.llm.stream(request(counted)))

    expect(calls).toBe(3)
    expect(server.requests).toHaveLength(2)
    expect(refused.at(-1)).toMatchObject({
      type: 'finish', reason: { kind: 'error', failure: { code: 'ATTEMPT_REFUSED' } },
    })
    expect((await ctx.llm.resolveModelInfo('deepseek', 'deepseek-v4-flash')).supportsAttemptPreflight).toBe(true)
  })

  it('fails a preflighted send on a redirect instead of resending unchecked', async () => {
    const target = await mockServer([{ kind: 'sse', events: textEvents }])
    const server = await mockServer([{
      kind: 'http-error', status: 307, body: '', headers: { location: `${target.url}/chat/completions` },
    }])
    let calls = 0

    await expect(drain(adapterFor(server.url).stream(request(() => { calls++; return Promise.resolve() }))))
      .rejects.toMatchObject({ code: 'TRANSPORT' })
    expect(calls).toBe(1)
    expect(server.requests).toHaveLength(1)
    expect(target.requests).toHaveLength(0)
  })

  it('never puts the hook on the wire', async () => {
    const server = await mockServer([{ kind: 'sse', events: textEvents }])

    await drain(adapterFor(server.url).stream(request(() => Promise.resolve())))

    expect(JSON.stringify(server.requests[0])).not.toMatch(/preflight/i)
  })
})
