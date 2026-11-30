/**
 * The OAR quantity suggestion by demand pattern, as the request screen sizes
 * it while the requester changes the window. The backend's
 * app/initiatives/i13/demand_pattern.py is the same arithmetic step for step
 * and checks the number on submit; it sends the months (`preview.pattern`).
 * `NEXT_PUBLIC_QTY_PATTERN_MOCK` instead loads the months in the browser, for
 * a backend without the feature (see flag.ts).
 *
 * The rules are I07's (app/initiatives/i7/features/classification.py and
 * statistics.py), applied to I13's own monthly issues:
 *
 * 1. **History**: the last 24 full months of net issues, zero months included.
 * 2. **History check**: fewer than 5 months with issues (or under 6 months of
 *    history) -> not enough history, no suggestion.
 * 3. **ADI** = months / issue months. **CV²** = (sample sd / mean)² of the
 *    issue-month sizes.
 * 4. **Pattern**: ADI <= 1.32 and CV² <= 0.49 Smooth; ADI <= 1.32, CV² > 0.49
 *    Erratic; ADI > 1.32, CV² <= 0.49 Intermittent; otherwise Lumpy.
 * 5. **Quantity**, less stock on hand and open PO, never below 0:
 *    - Smooth / Erratic: today's method, monthly use x the 12-month ceiling.
 *    - Intermittent: needs the consumption window. Each month has an issue
 *      with chance p = issue months / 24. Plan for the smallest number of
 *      issue months k that covers the safety level (90%) of outcomes in the
 *      window (binomial), times the average issue-month size, rounded up and
 *      held to the 12-month ceiling.
 *    - Lumpy: the same k times the *median* size, as a guide only, with the
 *      largest month shown. No reason is asked and no saving is counted.
 *
 * The monthly use (and so the ceiling) is taken from the same 24 months, not
 * from the WATCH row: on non-prod the extract ends in March 2026 and WATCH
 * counts back from today, so its rate is near zero.
 */

import { COVER_CEILING_MONTHS } from "@/lib/assistant/request/suggest"

export const PATTERN_HISTORY_MONTHS = 24
export const ADI_CUTOFF = 1.32
export const CV2_CUTOFF = 0.49
export const MIN_ISSUE_MONTHS = 5
export const MIN_HISTORY_MONTHS = 6
export const SAFETY_LEVEL = 0.9
/** The longest window the suggestion sizes for: the cover ceiling. */
export const MAX_WINDOW_MONTHS = COVER_CEILING_MONTHS

export type DemandPattern = "SMOOTH" | "ERRATIC" | "INTERMITTENT" | "LUMPY" | "UNCLASSIFIED"

export const PATTERN_LABELS: Record<DemandPattern, string> = {
  SMOOTH: "Smooth",
  ERRATIC: "Erratic",
  INTERMITTENT: "Intermittent",
  LUMPY: "Lumpy",
  UNCLASSIFIED: "Not enough history",
}

export type MonthIssue = { month: string; quantity: number }

/** "2026-03" -> the month index (year * 12 + month - 1). */
function monthIndex(month: string): number | null {
  const match = /^(\d{4})-(\d{2})$/.exec(month)
  if (!match) return null
  return Number(match[1]) * 12 + Number(match[2]) - 1
}

function monthName(index: number): string {
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`
}

/**
 * The last `n` months up to `lastMonth`, each with its net issued quantity (0
 * when none). `lastMonth` defaults to the latest month in `months`.
 */
export function historyWindow(
  months: readonly { month: string; issuedQuantity: number }[],
  lastMonth: string | null,
  n: number = PATTERN_HISTORY_MONTHS
): MonthIssue[] {
  const byMonth = new Map(months.map((m) => [m.month, m.issuedQuantity]))
  const latest = months.reduce<number | null>((max, m) => {
    const i = monthIndex(m.month)
    return i !== null && (max === null || i > max) ? i : max
  }, null)
  const end = (lastMonth ? monthIndex(lastMonth) : null) ?? latest
  if (end === null) return []
  const out: MonthIssue[] = []
  for (let i = end - n + 1; i <= end; i++) {
    const name = monthName(i)
    out.push({ month: name, quantity: Math.max(0, byMonth.get(name) ?? 0) })
  }
  return out
}

/** The end month of an `X-I13-History-Months` value ("2023-12..2026-10" -> "2026-10"). */
export function historyEnd(header: string | null): string | null {
  const end = header?.split("..")[1]?.trim()
  return end && monthIndex(end) !== null ? end : null
}

export type Classification = {
  pattern: DemandPattern
  months: number
  issueMonths: number
  sizes: number[]
  adi: number | null
  meanSize: number | null
  sdSize: number | null
  cv2: number | null
}

function sampleSd(values: readonly number[]): number {
  const mean = values.reduce((a, b) => a + b, 0) / values.length
  return Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / (values.length - 1))
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const half = sorted.length >> 1
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2
}

export function classify(series: readonly number[]): Classification {
  const sizes = series.filter((v) => v > 0)
  const base = { months: series.length, issueMonths: sizes.length, sizes }
  if (sizes.length < MIN_ISSUE_MONTHS || series.length < MIN_HISTORY_MONTHS) {
    return { ...base, pattern: "UNCLASSIFIED", adi: null, meanSize: null, sdSize: null, cv2: null }
  }
  const adi = series.length / sizes.length
  const meanSize = sizes.reduce((a, b) => a + b, 0) / sizes.length
  const sdSize = sampleSd(sizes)
  const cv2 = (sdSize / meanSize) ** 2
  const frequent = adi <= ADI_CUTOFF
  const steady = cv2 <= CV2_CUTOFF
  const pattern: DemandPattern = frequent
    ? steady
      ? "SMOOTH"
      : "ERRATIC"
    : steady
      ? "INTERMITTENT"
      : "LUMPY"
  return { ...base, pattern, adi, meanSize, sdSize, cv2 }
}

export type MonthTableRow = { issueMonths: number; chance: number; cumulative: number }

function choose(n: number, k: number): number {
  let r = 1
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i
  return r
}

/** The chance of 0..window issue months in the window, each month an issue with chance `p`. */
export function monthTable(p: number, windowMonths: number): MonthTableRow[] {
  const rows: MonthTableRow[] = []
  let cumulative = 0
  for (let k = 0; k <= windowMonths; k++) {
    const chance = choose(windowMonths, k) * p ** k * (1 - p) ** (windowMonths - k)
    cumulative += chance
    rows.push({ issueMonths: k, chance, cumulative })
  }
  return rows
}

/** The smallest number of issue months whose cumulative chance reaches `level`. */
export function planMonths(table: readonly MonthTableRow[], level: number = SAFETY_LEVEL): number {
  const hit = table.find((row) => row.cumulative >= level - 1e-12)
  return (hit ?? table[table.length - 1]).issueMonths
}

/**
 * Whole months from start to end, rounded up, between 1 and the ceiling.
 * Null when either date is missing or the end is not after the start.
 */
export function windowMonths(start: string, end: string): number | null {
  if (!start || !end || end <= start) return null
  const s = new Date(`${start}T00:00:00`)
  const e = new Date(`${end}T00:00:00`)
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return null
  let months = (e.getFullYear() - s.getFullYear()) * 12 + (e.getMonth() - s.getMonth())
  if (e.getDate() > s.getDate()) months += 1
  return Math.max(1, Math.min(MAX_WINDOW_MONTHS, months))
}

export type PatternMethod = "average" | "issue-months" | "advisory" | "none"

export type PatternResult = {
  classification: Classification
  series: MonthIssue[]
  /** Average monthly use over the last 12 of the 24 months. */
  monthlyUse: number
  /** Stock on hand plus open PO. */
  held: number
  method: PatternMethod
  /** Intermittent / Lumpy without valid window dates: nothing to size yet. */
  needsWindow: boolean
  windowMonths: number | null
  level: number
  chance: number | null
  table: MonthTableRow[] | null
  planMonths: number | null
  /** Mean (Intermittent) or median (Lumpy) issue-month size. */
  typicalSize: number | null
  largestMonth: number | null
  /** Before rounding up: plan months x typical size, or monthly use x 12. */
  raw: number | null
  /** The 12-month ceiling in units. */
  ceiling: number | null
  capped: boolean
  target: number | null
  suggested: number | null
  advisory: boolean
  reason: string
  /** Changes whenever the number or its basis does. */
  signature: string
}

function fmt(value: number, digits = 2): string {
  if (Number.isInteger(value)) return String(value)
  return value.toFixed(digits).replace(/\.?0+$/, "")
}

const pct = (v: number) => `${Math.floor(v * 100 + 0.5 + 1e-9)}%`
/** A chance of being enough, never rounded up past what it is. */
const pctDown = (v: number) => `${Math.floor(v * 100 + 1e-9)}%`
const monthsWord = (n: number) => (n === 1 ? "month" : "months")
const MONTH_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** `2024-04` -> `Apr 2024`. */
function monthLabel(month: string): string {
  const [year, number] = month.split("-").map(Number)
  return Number.isFinite(year) && number >= 1 && number <= 12 ? `${MONTH_ABBR[number - 1]} ${year}` : month
}

/** `Last 24 months (Apr 2024 – Mar 2026)`: the months the suggestion reads. */
function historyLabel(series: readonly MonthIssue[]): string {
  if (series.length === 0) return "Last 0 months"
  return `Last ${series.length} months (${monthLabel(series[0].month)} – ${monthLabel(series[series.length - 1].month)})`
}

export function patternSuggestion(input: {
  series: readonly MonthIssue[]
  stockOnHand: number
  openPoQuantity: number
  windowStart: string
  windowEnd: string
  level?: number
}): PatternResult {
  const level = input.level ?? SAFETY_LEVEL
  const values = input.series.map((m) => m.quantity)
  const classification = classify(values)
  const monthlyUse = values.slice(-12).reduce((a, b) => a + b, 0) / 12
  const held = Math.max(0, input.stockOnHand) + Math.max(0, input.openPoQuantity)
  const w = windowMonths(input.windowStart, input.windowEnd)
  const base = {
    classification,
    series: [...input.series],
    monthlyUse,
    held,
    windowMonths: w,
    level,
    chance: null,
    table: null,
    planMonths: null,
    typicalSize: null,
    largestMonth: null,
    raw: null,
    ceiling: null,
    capped: false,
    target: null,
  }
  const sign = (r: Omit<PatternResult, "signature">): PatternResult => ({
    ...r,
    signature: [classification.pattern, r.method, r.windowMonths, r.planMonths, r.target, r.suggested, held].join("|"),
  })
  const { pattern, issueMonths, months } = classification
  const history = historyLabel(input.series)

  if (pattern === "UNCLASSIFIED") {
    return sign({
      ...base,
      method: "none",
      needsWindow: false,
      suggested: null,
      advisory: false,
      reason:
        `${history}: ` +
        (issueMonths === 0 ? "not used at all" : `used in only ${issueMonths} ${monthsWord(issueMonths)}`) +
        `. At least ${MIN_ISSUE_MONTHS} are needed to see a pattern, so no quantity is suggested.`,
    })
  }

  if (pattern === "SMOOTH" || pattern === "ERRATIC") {
    const raw = monthlyUse * COVER_CEILING_MONTHS
    const suggested = Math.max(0, Math.floor(raw - held + 1e-9))
    return sign({
      ...base,
      method: "average",
      needsWindow: false,
      raw,
      target: raw,
      suggested,
      advisory: false,
      reason:
        `${history}: ${pattern === "SMOOTH" ? "used steadily" : "used most months, amounts vary"}. ` +
        `The last 12 months averaged ${fmt(monthlyUse)} a month × ${COVER_CEILING_MONTHS} = ${fmt(raw, 1)}. ` +
        `Minus ${fmt(held)} in stock or on order = ${suggested}.`,
    })
  }

  if (w === null) {
    return sign({
      ...base,
      method: pattern === "LUMPY" ? "advisory" : "issue-months",
      needsWindow: true,
      suggested: null,
      advisory: pattern === "LUMPY",
      reason: "Enter the consumption window: the suggestion depends on how many months it covers.",
    })
  }

  const chance = issueMonths / months
  const table = monthTable(chance, w)
  const k = planMonths(table, level)

  if (pattern === "INTERMITTENT") {
    const typicalSize = classification.meanSize ?? 0
    const raw = k * typicalSize
    const plan = Math.ceil(raw - 1e-9)
    const ceiling = Math.floor(monthlyUse * COVER_CEILING_MONTHS + 1e-9)
    const capped = plan > ceiling
    const target = capped ? ceiling : plan
    const suggested = Math.max(0, Math.floor(target - held + 1e-9))
    return sign({
      ...base,
      chance,
      table,
      planMonths: k,
      typicalSize,
      raw,
      ceiling,
      capped,
      target,
      method: "issue-months",
      needsWindow: false,
      suggested,
      advisory: false,
      reason:
        `${history}: used in ${issueMonths} of ${months} months (a ${pct(chance)} chance in any month), ` +
        `about ${fmt(typicalSize, 1)} each time. For your ${w}-month window, planning for ${k} ${monthsWord(k)} ` +
        `of use has a ${pctDown(table[k].cumulative)} chance of being enough (${pct(level)} needed): ` +
        `${k} × ${fmt(typicalSize, 1)} ≈ ${plan}` +
        (capped ? `, held to one year's use (${ceiling})` : "") +
        `. Minus ${fmt(held)} in stock or on order = ${suggested}.`,
    })
  }

  const typicalSize = median(classification.sizes)
  const largestMonth = Math.max(...classification.sizes)
  const raw = k * typicalSize
  const target = Math.ceil(raw - 1e-9)
  const suggested = Math.max(0, Math.floor(target - held + 1e-9))
  return sign({
    ...base,
    chance,
    table,
    planMonths: k,
    typicalSize,
    largestMonth,
    raw,
    target,
    method: "advisory",
    needsWindow: false,
    suggested,
    advisory: true,
    reason:
      `${history}: used in ${issueMonths} of ${months} months (a ${pct(chance)} chance in any month), usually ` +
      `${fmt(typicalSize)} at a time but up to ${fmt(largestMonth)} in a month, so amounts are hard to predict. ` +
      `Rough guide for your ${w}-month window: ${k} ${monthsWord(k)} of use ` +
      `(${pctDown(table[k].cumulative)} chance of being enough) × ${fmt(typicalSize)} = ${target}. ` +
      `Minus ${fmt(held)} in stock or on order = ${suggested}.`,
  })
}
