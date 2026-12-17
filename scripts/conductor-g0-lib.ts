/**
 * Pure parts of the Conductor v6 G0 provider-feasibility measurement: the
 * fixed request matrix, the recorded price table, the off-peak window, the
 * cost guard and the input-bound summary. No I/O, no clock and no secrets;
 * `conductor-g0.ts` drives the real DeepSeek route with them.
 */

/** Date the prices below were read from {@link PRICE_SOURCE}. */
export const PRICES_AS_OF = '2026-12-15'
/** Official price page the table below was read from. */
export const PRICE_SOURCE = 'https://api-docs.deepseek.com/quick_start/pricing'
/** Owner-approved ceiling for all paid G0 calls together (15 December 2026). */
export const APPROVED_CAP_USD = 5
/** Output cap of every G0 request; input dominates the cost. */
export const G0_MAX_OUTPUT_TOKENS = 16
/** Tokens added to the byte count before a call to cover hidden chat-template framing. */
export const TEMPLATE_ALLOWANCE_TOKENS = 4096

/** Off-peak USD per one million tokens. Peak rates are twice these. */
export interface ModelPrice {
  cacheHitInput: number
  cacheMissInput: number
  output: number
}

/** Off-peak prices of the routes G0 measures. */
const OFF_PEAK_PRICES: Readonly<Record<string, ModelPrice>> = Object.freeze({
  'deepseek-v4-flash': Object.freeze({ cacheHitInput: 0.003, cacheMissInput: 0.15, output: 0.6 }),
  'deepseek-v4-pro': Object.freeze({ cacheHitInput: 0.022, cacheMissInput: 0.66, output: 1.98 }),
})

/**
 * Peak is 01:00-04:00 and 06:00-10:00 UTC, Monday to Friday. Chinese public
 * holidays are off-peak at the provider but count as peak here, which only
 * refuses more calls.
 */
export function isPeak(at: Date): boolean {
  const day = at.getUTCDay()
  if (day === 0 || day === 6) return false
  const minutes = at.getUTCHours() * 60 + at.getUTCMinutes()
  return (minutes >= 60 && minutes < 240) || (minutes >= 360 && minutes < 600)
}

/** Milliseconds from `at` until the next peak period starts. */
export function msUntilNextPeak(at: Date): number {
  const day = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()))
  for (let offset = 0; offset <= 7; offset++) {
    const date = new Date(day.getTime() + offset * 86_400_000)
    const weekday = date.getUTCDay()
    if (weekday === 0 || weekday === 6) continue
    for (const hour of [1, 6]) {
      const start = date.getTime() + hour * 3_600_000
      if (start > at.getTime()) return start - at.getTime()
    }
  }
  throw new Error('G0: no peak period within a week')
}

/** A paid send is aborted this long before the next peak period starts. */
export const PEAK_ABORT_MARGIN_MS = 60_000

/** Whether a call starting at `at` could still be running when a peak period starts. */
export function nearPeak(at: Date, marginMinutes = 15): boolean {
  return isPeak(at) || isPeak(new Date(at.getTime() + marginMinutes * 60_000))
}

/** Price row for a measured model; unknown models are refused, never guessed. */
export function priceFor(model: string): ModelPrice {
  const price = OFF_PEAK_PRICES[model]
  if (price === undefined) throw new Error(`G0: no recorded price for model "${model}"`)
  return price
}

/** Usage exactly as the provider reported it for one call. */
export interface ProviderUsage {
  promptTokens: number
  cacheHitTokens: number
  cacheMissTokens: number
  completionTokens: number
}

const PER_TOKEN = 1 / 1_000_000

/** Off-peak charge of one call from its reported usage. */
export function chargeUsd(model: string, usage: ProviderUsage): number {
  const price = priceFor(model)
  return (usage.cacheHitTokens * price.cacheHitInput
    + usage.cacheMissTokens * price.cacheMissInput
    + usage.completionTokens * price.output) * PER_TOKEN
}

/**
 * Worst-case off-peak charge before a call: every request byte plus the
 * template allowance billed as uncached input, and the full output cap.
 */
export function worstCaseUsd(model: string, requestBytes: number, maxOutputTokens = G0_MAX_OUTPUT_TOKENS): number {
  const price = priceFor(model)
  return ((requestBytes + TEMPLATE_ALLOWANCE_TOKENS) * price.cacheMissInput + maxOutputTokens * price.output) * PER_TOKEN
}

/**
 * Running total against the approved cap. A call starts only when its worst
 * case still fits; a call whose usage stays unknown is charged its worst case.
 */
export class CostGuard {
  #spent = 0
  readonly capUsd: number

  constructor(capUsd: number) {
    if (!(capUsd > 0) || capUsd > APPROVED_CAP_USD) {
      throw new Error(`G0: cap must be above 0 and at most the approved ${APPROVED_CAP_USD} USD`)
    }
    this.capUsd = capUsd
  }

  /** Total charged so far. */
  get spentUsd(): number {
    return this.#spent
  }

  /** Whether a call with this worst case may start. */
  admits(worstUsd: number): boolean {
    return this.#spent + worstUsd <= this.capUsd
  }

  /** Charge one finished call. */
  settle(chargedUsd: number): void {
    if (!(chargedUsd >= 0)) throw new Error('G0: a charge cannot be negative')
    this.#spent += chargedUsd
  }
}

/** One plain-data message of a G0 case; the runner turns it into a canonical message. */
type CaseMessage =
  | { role: 'user'; text: string }
  | { role: 'assistant'; text: string; toolCall?: { id: string; name: string; arguments: string } }
  | { role: 'tool'; callId: string; text: string }

/** One tool schema offered by a G0 case. */
interface CaseTool {
  name: string
  description: string
  parameters: Record<string, unknown>
}

/** One request of the fixed G0 matrix. */
export interface G0Case {
  id: string
  kind: 'unicode' | 'json' | 'tools' | 'history' | 'cache' | 'long'
  system: string
  messages: CaseMessage[]
  tools: CaseTool[]
  /** For a cache repeat: the case whose request this one repeats exactly. */
  repeatOf?: string
}

/** Deterministic 32-bit generator, so every run sends the same requests. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6D2B79F5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const VOCABULARY = [
  'conductor', 'gate', 'evidence', 'review', 'baseline', 'report', 'source', 'claim', 'budget', 'ledger',
  'arbejde', 'kilde', 'rapport', 'afgørelse', 'grænse', 'måling', 'udbyder', 'skabelon', 'forsøg', 'kontrol',
  'the', 'and', 'of', 'to', 'in', 'for', 'with', 'without', 'before', 'after',
]

/** Deterministic filler text of at most `bytes` UTF-8 bytes, within one word of it. */
export function fillerText(seed: number, bytes: number): string {
  const next = mulberry32(seed)
  const encoder = new TextEncoder()
  const words: string[] = []
  let size = 0
  for (;;) {
    const word = VOCABULARY[Math.floor(next() * VOCABULARY.length)] ?? 'gate'
    const piece = words.length === 0 ? word : ` ${word}`
    const pieceBytes = encoder.encode(piece).length
    if (size + pieceBytes > bytes) break
    words.push(piece)
    size += pieceBytes
  }
  return words.join('')
}

const SYSTEM = 'You are a measurement fixture. Reply with the single word: ok.'

const UNICODE_SAMPLES = [
  'Æble, øl og åen: blåbærgrød på Ærø og Østerbro.',
  '指挥官检查每一个关卡，并记录来源与证据。',
  'المراجعة تتحقق من كل مصدر قبل القرار.',
  'Emoji run: 🎻🎺🥁 👩🏽‍💻 🇩🇰 🧭✅❌',
  'Combining marks: é ä õ ñ and precomposed é ä õ ñ.',
  'Mixed direction: English then עברית then 123 then العربية.',
  'Joiners and spaces: zero​width, non breaking, thin space.',
  'Mathematics: ∀x∈ℝ, ∑ᵢ xᵢ² ≥ 0; ∫₀¹ f(t) dt ≈ π/4.',
]

function unicodeCases(): G0Case[] {
  return UNICODE_SAMPLES.map((sample, index) => ({
    id: `unicode-${index + 1}`,
    kind: 'unicode',
    system: SYSTEM,
    messages: [{ role: 'user', text: Array.from({ length: 12 }, () => sample).join('\n') }],
    tools: [],
  }))
}

function jsonCases(): G0Case[] {
  return Array.from({ length: 8 }, (_unused, index) => {
    const document = {
      id: index,
      quote: 'She said "stop" and \\path\\to\\file',
      escapes: '\u0001\u001f tab\there newline\nend',
      unicode: 'æøå 指挥 🎻',
      nested: Array.from({ length: 6 + index }, (_value, depth) => ({ depth, values: [depth, -depth, depth * 1.5, `s${depth}`] })),
      big: Number.MAX_SAFE_INTEGER - index,
    }
    return {
      id: `json-${index + 1}`,
      kind: 'json',
      system: SYSTEM,
      messages: [{ role: 'user', text: JSON.stringify(document, null, index % 2 === 0 ? 2 : 0) }],
      tools: [],
    }
  })
}

function tool(index: number): CaseTool {
  return {
    name: `lookup_${index}`,
    description: `Look up record ${index} by key. Returns a JSON object with "status" and "value".`,
    parameters: {
      type: 'object',
      properties: {
        key: { type: 'string', description: 'Exact record key, e.g. "CON-2026-0001".' },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
        tags: { type: 'array', items: { type: 'string' } },
      },
      required: ['key'],
    },
  }
}

function toolCases(): G0Case[] {
  return Array.from({ length: 8 }, (_unused, index) => ({
    id: `tools-${index + 1}`,
    kind: 'tools',
    system: SYSTEM,
    messages: [{ role: 'user', text: `Do not call any tool. Case ${index + 1}.` }],
    tools: Array.from({ length: 1 + (index % 4) }, (_value, n) => tool(n + 1)),
  }))
}

function historyCases(): G0Case[] {
  return Array.from({ length: 8 }, (_unused, index) => {
    const messages: CaseMessage[] = []
    for (let turn = 0; turn <= index % 3; turn++) {
      const callId = `call_${index}_${turn}`
      messages.push(
        { role: 'user', text: `Look up record ${turn} for case ${index + 1}.` },
        { role: 'assistant', text: '', toolCall: { id: callId, name: 'lookup_1', arguments: JSON.stringify({ key: `CON-2026-${turn}` }) } },
        { role: 'tool', callId, text: JSON.stringify({ status: 'ok', value: `record "${turn}" \\ ${'æ'.repeat(turn + 1)}` }) },
        { role: 'assistant', text: `Record ${turn} is ok.` },
      )
    }
    messages.push({ role: 'user', text: 'Reply with the single word: ok.' })
    return { id: `history-${index + 1}`, kind: 'history', system: SYSTEM, messages, tools: [tool(1)] }
  })
}

function cacheCases(): G0Case[] {
  return Array.from({ length: 5 }, (_unused, index) => {
    const first: G0Case = {
      id: `cache-${index + 1}a`,
      kind: 'cache',
      system: SYSTEM,
      messages: [{ role: 'user', text: fillerText(1000 + index, 8 * 1024) }],
      tools: [],
    }
    return [first, { ...first, id: `cache-${index + 1}b`, repeatOf: first.id }]
  }).flat()
}

/** Target UTF-8 sizes of the long-context cases; the largest is about 128k tokens at four bytes a token. */
export const LONG_CONTEXT_BYTES: readonly number[] = Object.freeze([32, 64, 128, 256, 384, 512].map(kib => kib * 1024))

function longCases(): G0Case[] {
  return LONG_CONTEXT_BYTES.map((bytes, index) => ({
    id: `long-${index + 1}`,
    kind: 'long',
    system: SYSTEM,
    messages: [{ role: 'user', text: fillerText(2000 + index, bytes) }],
    tools: [],
  }))
}

/** The fixed 48-request matrix sent once per measured route. */
export function g0Cases(): G0Case[] {
  return [...unicodeCases(), ...jsonCases(), ...toolCases(), ...historyCases(), ...cacheCases(), ...longCases()]
}

/** One measured call. */
export interface Observation {
  caseId: string
  model: string
  /** UTF-8 bytes of every serialized request body actually handed to transport for this call. */
  requestBytes: number
  /** Actual transport sends for this call; anything but 1 is a finding. */
  sends: number
  usage?: ProviderUsage
  chargedUsd: number
  /** Paid mode: the call was aborted at most this many milliseconds after it started, before the next peak period. */
  deadlineMs?: number
  error?: string
}

/** Candidate (a) result for one route: request bytes plus a measured margin. */
export interface ByteBoundSummary {
  model: string
  measured: number
  /** Largest `promptTokens - requestBytes`; negative means bytes always exceeded tokens. */
  worstUndercountTokens: number | null
  maxTokensPerByte: number | null
  /** Smallest multiple of 256 tokens above the worst undercount, at least 256. */
  selectedMarginTokens: number | null
  /** Whether every measured call stayed within bytes plus the selected margin. */
  holds: boolean | null
}

/** Summarize candidate (a) for one route from its measured calls. */
export function summarizeByteBound(model: string, observations: readonly Observation[]): ByteBoundSummary {
  const measured = observations.filter(entry => entry.model === model && entry.usage !== undefined)
  if (measured.length === 0) {
    return { model, measured: 0, worstUndercountTokens: null, maxTokensPerByte: null, selectedMarginTokens: null, holds: null }
  }
  let worst = Number.NEGATIVE_INFINITY
  let ratio = 0
  for (const entry of measured) {
    const tokens = entry.usage?.promptTokens ?? 0
    worst = Math.max(worst, tokens - entry.requestBytes)
    ratio = Math.max(ratio, tokens / entry.requestBytes)
  }
  const margin = Math.max(256, Math.ceil((Math.max(worst, 0) + 1) / 256) * 256)
  return {
    model,
    measured: measured.length,
    worstUndercountTokens: worst,
    maxTokensPerByte: ratio,
    selectedMarginTokens: margin,
    holds: measured.every(entry => (entry.usage?.promptTokens ?? 0) <= entry.requestBytes + margin),
  }
}
