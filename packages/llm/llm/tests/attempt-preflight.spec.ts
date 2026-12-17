import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import LlmRuntime, { createUserMessage, LlmAdapter, resolveRetryPolicy, UNSUPPORTED_ATTEMPT_PREFLIGHT_CODE } from '@deepseek-ai/dsh-llm'
import type {
  GenerateOptions,
  LlmAttemptPreflight,
  LlmResolvedModelInfo,
  ResolvedRetryPolicy,
  StreamChunk,
} from '@deepseek-ai/dsh-llm'

const stop: StreamChunk[] = [{ type: 'finish', reason: { kind: 'stop' } }]

class PreflightAdapter extends LlmAdapter {
  readonly streamed: GenerateOptions[] = []

  constructor(private readonly supports: boolean, private readonly retry?: ResolvedRetryPolicy) {
    super()
  }

  override providerRetryPolicy(_provider: string): ResolvedRetryPolicy | undefined {
    return this.retry
  }

  override resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo> {
    return Promise.resolve({
      provider,
      id: model,
      name: model,
      ...this.supports ? { supportsAttemptPreflight: true as const } : {},
    })
  }

  async * stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    this.streamed.push(options)
    yield* stop
  }
}

async function runtime(adapter: LlmAdapter): Promise<Context> {
  const ctx = new Context()
  await ctx.plugin(LlmRuntime)
  ctx.llm.registerAdapter(['p'], adapter)
  return ctx
}

async function collect(stream: AsyncIterable<StreamChunk>): Promise<StreamChunk[]> {
  const chunks: StreamChunk[] = []
  for await (const chunk of stream) chunks.push(chunk)
  return chunks
}

const preflight: LlmAttemptPreflight = () => Promise.resolve()

function request(): GenerateOptions {
  return {
    provider: 'p',
    model: 'm',
    messages: [createUserMessage({ content: [{ type: 'text', text: 'hi' }], source: { kind: 'plugin', plugin: 'test' } })],
    attemptPreflight: preflight,
  }
}

describe('attempt preflight in LlmRuntime', () => {
  it('passes the hook unchanged to a route that advertises it', async () => {
    const adapter = new PreflightAdapter(true)
    const ctx = await runtime(adapter)

    expect(await collect(ctx.llm.stream(request()))).toEqual(stop)
    expect(adapter.streamed).toHaveLength(1)
    expect(adapter.streamed[0]?.attemptPreflight).toBe(preflight)
  })

  it('refuses a route that does not advertise it before adapter dispatch', async () => {
    const adapter = new PreflightAdapter(false)
    const ctx = await runtime(adapter)

    const chunks = await collect(ctx.llm.stream(request()))

    expect(chunks.at(-1)).toMatchObject({
      type: 'finish', reason: { kind: 'error', failure: { code: UNSUPPORTED_ATTEMPT_PREFLIGHT_CODE } },
    })
    expect(adapter.streamed).toHaveLength(0)
  })

  it('refuses a provider that retries without limit', async () => {
    const adapter = new PreflightAdapter(true, resolveRetryPolicy({ mode: 'always' }, 'test retryPolicy'))
    const ctx = await runtime(adapter)

    const chunks = await collect(ctx.llm.stream(request()))

    expect(chunks.at(-1)).toMatchObject({
      type: 'finish', reason: { kind: 'error', failure: { code: UNSUPPORTED_ATTEMPT_PREFLIGHT_CODE } },
    })
    expect(adapter.streamed).toHaveLength(0)
  })

  it('leaves calls without the hook unaffected on a route that lacks it', async () => {
    const adapter = new PreflightAdapter(false)
    const ctx = await runtime(adapter)
    const { attemptPreflight: _unused, ...plain } = request()

    expect(await collect(ctx.llm.stream(plain))).toEqual(stop)
    expect(adapter.streamed).toHaveLength(1)
  })

  it('reports the capability through exact model info', async () => {
    const ctx = await runtime(new PreflightAdapter(true))
    expect((await ctx.llm.resolveModelInfo('p', 'm')).supportsAttemptPreflight).toBe(true)

    const other = await runtime(new PreflightAdapter(false))
    expect((await other.llm.resolveModelInfo('p', 'm')).supportsAttemptPreflight).toBeUndefined()
  })
})
