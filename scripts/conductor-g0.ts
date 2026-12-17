/**
 * Conductor v6 G0: measure the byte input bound against usage the provider
 * reports, on the real DeepSeek route (LlmRuntime + llm-deepseek), before any
 * v6 schema is frozen. The design is in
 * `.agents/notes/proposed/feature/2026-11-11-conductor-v6-evidence-verification-and-budgets.md`.
 *
 * `--mode keyless` (default) never reaches the network: a synthetic transport
 * answers every request, which exercises capture, usage parsing, send counting
 * and the guards. `--mode paid` sends the fixed 48-request matrix per model to
 * https://api.deepseek.com, only off-peak, only with `--approval`, and stops
 * before the owner-approved cost cap. The API key is read by the adapter from
 * `DEEPSEEK_API_KEY` and never logged; the report holds byte counts and usage,
 * never request text or headers.
 *
 * Usage: tsx scripts/conductor-g0.ts [--mode keyless|paid] [--models a,b]
 *        [--cap-usd 5] [--approval "<owner approval>"] [--out report.json]
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { Context } from '@deepseek-ai/cordis'
import LlmRuntime, { BlockAssembler, CallId, createAssistantMessage, createToolResultMessage, createUserMessage } from '@deepseek-ai/dsh-llm'
import type { ContentBlock, GenerateOptions, Message, ToolSchema } from '@deepseek-ai/dsh-llm'
import * as LlmDeepSeek from '@deepseek-ai/dsh-llm-deepseek'
import {
  APPROVED_CAP_USD, chargeUsd, CostGuard, G0_MAX_OUTPUT_TOKENS, g0Cases, msUntilNextPeak, nearPeak, PEAK_ABORT_MARGIN_MS,
  PRICE_SOURCE, PRICES_AS_OF, summarizeByteBound, worstCaseUsd,
} from './conductor-g0-lib.ts'
import type { ByteBoundSummary, G0Case, Observation, ProviderUsage } from './conductor-g0-lib.ts'

const PROVIDER = 'deepseek-official'
const OFFICIAL_BASE_URL = 'https://api.deepseek.com'
const KEYLESS_KEY_ENV = 'DSH_G0_KEYLESS_KEY'
const KEYLESS_KEY = 'sk-g0-keyless-fixture'
/** Models measured when `--models` is omitted. */
const DEFAULT_MODELS: readonly string[] = Object.freeze(['deepseek-v4-flash', 'deepseek-v4-pro'])

/** Transport below the adapter: the platform fetch, or a synthetic stand-in. */
export type Transport = (input: string | URL | Request, init?: RequestInit) => Promise<Response>

/** Options of one G0 run. */
export interface G0RunOptions {
  mode: 'keyless' | 'paid'
  models?: readonly string[]
  capUsd?: number
  /** Owner approval text recorded in the report; required in paid mode. */
  approval?: string
  /** Requests to send; defaults to the fixed 48-request matrix. */
  cases?: readonly G0Case[]
  /** Clock for the peak check. */
  now?: () => Date
  /** Transport under the adapter. Paid mode defaults to the platform fetch, keyless mode to {@link syntheticTransport}. */
  transport?: Transport
  /** Environment variable the adapter reads the key from in paid mode (default `DEEPSEEK_API_KEY`). */
  apiKeyEnv?: string
}

/** Machine-readable G0 report; holds counts and usage, never request text, headers or keys. */
export interface G0Report {
  format: 1
  mode: 'keyless' | 'paid'
  generatedAt: string
  approval: string | null
  prices: { source: string; asOf: string; period: 'off-peak' }
  approvedCapUsd: number
  capUsd: number
  route: {
    provider: string
    baseURL: string
    thinking: 'disabled'
    maxOutputTokens: number
    retry: string
  }
  models: string[]
  plannedCalls: number
  observations: Observation[]
  byteBound: ByteBoundSummary[]
  offlineTokenizer: { status: 'unavailable'; reason: string }
  /** Charged total; synthetic in keyless mode. */
  spentUsd: number
  stoppedBy: 'cost-cap' | 'peak' | null
  /** G0 passes only after review of both candidates; this tool never declares a pass. */
  g0Pass: false
}

const STOP_MESSAGES = {
  'cost-cap': 'G0: the next send would exceed the approved cost cap',
  'peak': 'G0: refused inside or near a peak period',
} as const

/**
 * Local stand-in for the chat-completions endpoint: one short text answer
 * whose usage counts a quarter of the request bytes as prompt tokens.
 */
export const syntheticTransport: Transport = (_input, init) => {
  const bytes = typeof init?.body === 'string' ? Buffer.byteLength(init.body, 'utf8') : 0
  const prompt = Math.ceil(bytes / 4)
  const events = [
    '{"choices":[{"delta":{"role":"assistant","content":"ok"}}]}',
    `{"choices":[{"delta":{"content":""},"finish_reason":"stop"}],"usage":{"prompt_tokens":${prompt},"completion_tokens":1,"prompt_cache_hit_tokens":0,"prompt_cache_miss_tokens":${prompt}}}`,
    '[DONE]',
  ]
  return Promise.resolve(new Response(events.map(event => `data: ${event}\n\n`).join(''), {
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
  }))
}

/** Last provider usage object in a raw SSE transcript, if any. */
export function usageFromSse(wire: string): ProviderUsage | undefined {
  let usage: ProviderUsage | undefined
  for (const line of wire.split('\n')) {
    if (!line.startsWith('data: ') || line.trim() === 'data: [DONE]') continue
    let event: unknown
    try {
      event = JSON.parse(line.slice(6))
    } catch {
      continue
    }
    const raw = (event as { usage?: Record<string, unknown> | null } | null)?.usage
    if (raw === undefined || raw === null || typeof raw.prompt_tokens !== 'number') continue
    const prompt = raw.prompt_tokens
    const hit = typeof raw.prompt_cache_hit_tokens === 'number' ? raw.prompt_cache_hit_tokens : 0
    usage = {
      promptTokens: prompt,
      cacheHitTokens: hit,
      cacheMissTokens: typeof raw.prompt_cache_miss_tokens === 'number' ? raw.prompt_cache_miss_tokens : prompt - hit,
      completionTokens: typeof raw.completion_tokens === 'number' ? raw.completion_tokens : 0,
    }
  }
  return usage
}

function messagesOf(testCase: G0Case, model: string): Message[] {
  return testCase.messages.map((message): Message => {
    if (message.role === 'user') {
      return createUserMessage({ content: [{ type: 'text', text: message.text }], source: { kind: 'plugin', plugin: 'conductor-g0' } })
    }
    if (message.role === 'tool') {
      return createToolResultMessage({ callId: CallId(message.callId), content: [{ type: 'text', text: message.text }], isError: false })
    }
    const content: ContentBlock[] = []
    if (message.text !== '') content.push({ type: 'text', text: message.text })
    if (message.toolCall !== undefined) {
      content.push({ type: 'tool-call', id: CallId(message.toolCall.id), name: message.toolCall.name, arguments: message.toolCall.arguments })
    }
    return createAssistantMessage({ content, source: { provider: PROVIDER, model } })
  })
}

function requestOf(testCase: G0Case, model: string): GenerateOptions {
  const tools: ToolSchema[] = testCase.tools.map(tool => ({ ...tool }))
  return {
    provider: PROVIDER,
    model,
    system: testCase.system,
    messages: messagesOf(testCase, model),
    ...tools.length === 0 ? {} : { tools },
    maxTokens: G0_MAX_OUTPUT_TOKENS,
  }
}

/** Run G0 once and return its report. Restores the global fetch and environment it borrows. */
export async function runG0(options: G0RunOptions): Promise<G0Report> {
  const paid = options.mode === 'paid'
  const models = [...options.models ?? DEFAULT_MODELS]
  const capUsd = options.capUsd ?? APPROVED_CAP_USD
  const guard = new CostGuard(capUsd)
  const now = options.now ?? (() => new Date())
  const cases = options.cases ?? g0Cases()
  const apiKeyEnv = paid ? options.apiKeyEnv ?? 'DEEPSEEK_API_KEY' : KEYLESS_KEY_ENV
  if (paid) {
    if (options.approval === undefined || options.approval.trim() === '') throw new Error('G0: paid mode requires --approval')
    if (!process.env[apiKeyEnv]) throw new Error(`G0: paid mode requires ${apiKeyEnv}`)
    if (nearPeak(now())) throw new Error(STOP_MESSAGES.peak)
  }
  const transport: Transport = options.transport ?? (paid ? globalThis.fetch.bind(globalThis) : syntheticTransport)
  const observations: Observation[] = []
  let stoppedBy: G0Report['stoppedBy'] = null
  let current: { observation: Observation; wire: string; worstUsd: number } | undefined
  // Set by the transport wrapper just before it refuses a send; the adapter
  // wraps the thrown error, so the reason travels here instead.
  let refusal: 'cost-cap' | 'peak' | undefined

  const originalFetch = globalThis.fetch
  const originalHome = process.env.DSH_HOME
  const originalKeyless = process.env[KEYLESS_KEY_ENV]
  const home = await mkdtemp(join(tmpdir(), 'dsh-g0-home-'))
  process.env.DSH_HOME = home
  if (!paid) process.env[KEYLESS_KEY_ENV] = KEYLESS_KEY
  globalThis.fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    if (current === undefined) throw new Error('G0: unexpected request outside a measured call')
    if (typeof init?.body !== 'string') throw new Error('G0: request without a JSON body')
    const bytes = Buffer.byteLength(init.body, 'utf8')
    const worstUsd = worstCaseUsd(current.observation.model, bytes)
    if (paid && nearPeak(now())) refusal = 'peak'
    else if (!guard.admits(current.worstUsd + worstUsd)) refusal = 'cost-cap'
    if (refusal !== undefined) throw new Error(STOP_MESSAGES[refusal])
    current.observation.sends += 1
    current.observation.requestBytes += bytes
    current.worstUsd += worstUsd
    let sendInit = init
    if (paid) {
      // The peak check above runs once per send; an absolute deadline keeps a
      // slow or kept-alive stream from running into the next peak period.
      const deadlineMs = msUntilNextPeak(now()) - PEAK_ABORT_MARGIN_MS
      current.observation.deadlineMs = deadlineMs
      const deadline = AbortSignal.timeout(deadlineMs)
      sendInit = { ...init, signal: init.signal ? AbortSignal.any([init.signal, deadline]) : deadline }
    }
    const response = await transport(input, sendInit)
    if (response.body === null) return response
    const decoder = new TextDecoder()
    const call = current
    const body = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        call.wire += decoder.decode(chunk, { stream: true })
        controller.enqueue(chunk)
      },
      flush() {
        call.wire += decoder.decode()
      },
    }))
    return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers })
  }

  try {
    measure: for (const model of models) {
      const ctx = new Context()
      try {
        await ctx.plugin(LlmRuntime)
        await ctx.plugin(LlmDeepSeek, {
          apiKeyEnv,
          baseURL: OFFICIAL_BASE_URL,
          thinking: 'disabled',
          maxTokens: G0_MAX_OUTPUT_TOKENS,
          retryPolicy: { mode: 'normal', maxRetries: 0 },
        })
        for (const testCase of cases) {
          const observation: Observation = { caseId: testCase.id, model, requestBytes: 0, sends: 0, chargedUsd: 0 }
          current = { observation, wire: '', worstUsd: 0 }
          const assembler = new BlockAssembler()
          try {
            for await (const chunk of ctx.llm.stream(requestOf(testCase, model))) assembler.push(chunk)
            const finish = assembler.finish
            if (finish.kind === 'error' || finish.kind === 'aborted') observation.error = `${finish.failure.code}: ${finish.failure.message}`
          } catch (error: unknown) {
            observation.error = error instanceof Error ? error.message : String(error)
          }
          const usage = usageFromSse(current.wire)
          if (usage !== undefined) observation.usage = usage
          observation.chargedUsd = usage !== undefined ? chargeUsd(model, usage) : observation.sends > 0 ? current.worstUsd : 0
          guard.settle(observation.chargedUsd)
          current = undefined
          if (refusal !== undefined) {
            stoppedBy = refusal
            if (observation.sends > 0) observations.push(observation)
            break measure
          }
          observations.push(observation)
        }
      } finally {
        await ctx.fiber.dispose()
      }
    }
  } finally {
    globalThis.fetch = originalFetch
    if (originalHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = originalHome
    if (originalKeyless === undefined) Reflect.deleteProperty(process.env, KEYLESS_KEY_ENV)
    else process.env[KEYLESS_KEY_ENV] = originalKeyless
    await rm(home, { recursive: true, force: true })
  }

  return {
    format: 1,
    mode: options.mode,
    generatedAt: now().toISOString(),
    approval: options.approval?.trim() || null,
    prices: { source: PRICE_SOURCE, asOf: PRICES_AS_OF, period: 'off-peak' },
    approvedCapUsd: APPROVED_CAP_USD,
    capUsd,
    route: {
      provider: PROVIDER,
      baseURL: OFFICIAL_BASE_URL,
      thinking: 'disabled',
      maxOutputTokens: G0_MAX_OUTPUT_TOKENS,
      retry: 'route retryPolicy normal with maxRetries 0; dsh-llm-retry not loaded; one transport send expected per call',
    },
    models,
    plannedCalls: models.length * cases.length,
    observations,
    byteBound: models.map(model => summarizeByteBound(model, observations)),
    offlineTokenizer: {
      status: 'unavailable',
      reason: 'No DeepSeek V4 tokenizer with pinned version, provenance and redistribution terms is bundled; candidate (b) stays open for review.',
    },
    spentUsd: guard.spentUsd,
    stoppedBy,
    g0Pass: false,
  }
}

/** Parse the command line, run G0 and write the report. */
async function main(argv: readonly string[]): Promise<G0Report> {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      'mode': { type: 'string', default: 'keyless' },
      'models': { type: 'string' },
      'cap-usd': { type: 'string' },
      'approval': { type: 'string' },
      'out': { type: 'string' },
    },
    strict: true,
  })
  const mode = values.mode
  if (mode !== 'keyless' && mode !== 'paid') throw new Error('G0: --mode must be keyless or paid')
  const report = await runG0({
    mode,
    ...values.models === undefined ? {} : { models: values.models.split(',').map(model => model.trim()).filter(Boolean) },
    ...values['cap-usd'] === undefined ? {} : { capUsd: Number(values['cap-usd']) },
    ...values.approval === undefined ? {} : { approval: values.approval },
  })
  const out = resolve(values.out ?? `conductor-g0-${mode}-${report.generatedAt.slice(0, 10)}.json`)
  await writeFile(out, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
  const lines = [
    `G0 ${mode}: ${report.observations.length}/${report.plannedCalls} calls, ${report.spentUsd.toFixed(4)}${mode === 'keyless' ? ' synthetic' : ''} USD of ${report.capUsd} USD${report.stoppedBy === null ? '' : `, stopped by ${report.stoppedBy}`}`,
    ...report.byteBound.map(entry => `  ${entry.model}: measured ${entry.measured}, worst undercount ${entry.worstUndercountTokens}, max tokens/byte ${entry.maxTokensPerByte?.toFixed(3) ?? 'n/a'}, margin ${entry.selectedMarginTokens}, holds ${entry.holds}`),
    `  report: ${out}`,
  ]
  process.stdout.write(`${lines.join('\n')}\n`)
  return report
}

const entryPath = process.argv[1]
if (entryPath !== undefined && resolve(entryPath) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    process.stderr.write(`conductor-g0: ${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  })
}
