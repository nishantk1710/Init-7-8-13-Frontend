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
 * 5. **Quantity**, less stock on hand and open PO, never below 0. Every type
 *    plans for the consumption window from the same 24 months, to the same
 *    safety level (90%), and never above one year's use (the 24-month
 *    average x 12) -- 30-Nov-2026:
 *    - Smooth / Erratic: needs the consumption window. Average monthly use x
 *      window months, plus a buffer of z x the monthly standard deviation x
 *      sqrt(window months) (z = 1.28 at 90%), rounded up. Erratic's wider
 *      spread gives it the bigger buffer.
 *    - Intermittent: needs the consumption window. Each month has an issue
 *      with chance p = issue months / 24. Plan for the smallest number of
 *      issue months k that covers the safety level of outcomes in the window
 *      (binomial), times the average issue-month size, rounded up.
 *    - Lumpy: the same k times the *median* size, as a guide only, with the
 *      largest month shown. No reason is asked and no saving is counted.
 *
 * The monthly use (and so the ceiling) is the average over all 24 months, not
 * the WATCH row's: on non-prod the extract ends in March 2026 and WATCH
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

/** ((c0 x r + c1) x r + c2) ... -- the same order of operations as AS241's nesting. */
const horner = (coefficients: readonly number[], r: number) => coefficients.reduce((acc, c) => acc * r + c)
// AS241's coefficients, copied from CPython's statistics._normal_dist_inv_cdf.
const AS241_CENTRAL_NUM = [2.5090809287301226727e+3, 3.3430575583588128105e+4, 6.7265770927008700853e+4, 4.5921953931549871457e+4, 1.3731693765509461125e+4, 1.9715909503065514427e+3, 1.3314166789178437745e+2, 3.3871328727963666080e+0]
const AS241_CENTRAL_DEN = [5.2264952788528545610e+3, 2.8729085735721942674e+4, 3.9307895800092710610e+4, 2.1213794301586595867e+4, 5.3941960214247511077e+3, 6.8718700749205790830e+2, 4.2313330701600911252e+1, 1.0]
const AS241_TAIL_NUM = [7.74545014278341407640e-4, 2.27238449892691845833e-2, 2.41780725177450611770e-1, 1.27045825245236838258e+0, 3.64784832476320460504e+0, 5.76949722146069140550e+0, 4.63033784615654529590e+0, 1.42343711074968357734e+0]
const AS241_TAIL_DEN = [1.05075007164441684324e-9, 5.47593808499534494600e-4, 1.51986665636164571966e-2, 1.48103976427480074590e-1, 6.89767334985100004550e-1, 1.67638483018380384940e+0, 2.05319162663775882187e+0, 1.0]
const AS241_FAR_NUM = [2.01033439929228813265e-7, 2.71155556874348757815e-5, 1.24266094738807843860e-3, 2.65321895265761230930e-2, 2.96560571828504891230e-1, 1.78482653991729133580e+0, 5.46378491116411436990e+0, 6.65790464350110377720e+0]
const AS241_FAR_DEN = [2.04426310338993978564e-15, 1.42151175831644588870e-7, 1.84631831751005468180e-5, 7.86869131145613259100e-4, 1.48753612908506148525e-2, 1.36929880922735805310e-1, 5.99832206555887937690e-1, 1.0]

/**
 * The normal quantile for `level` (1.2816 at 90%): Wichura's AS241, line for
 * line as Python's statistics.NormalDist().inv_cdf, which the backend calls.
 */
export function zScore(level: number): number {
  const q = level - 0.5
  if (Math.abs(q) <= 0.425) {
    const r = 0.180625 - q * q
    return (horner(AS241_CENTRAL_NUM, r) * q) / horner(AS241_CENTRAL_DEN, r)
  }
  let r = Math.sqrt(-Math.log(q <= 0 ? level : 1.0 - level))
  let x: number
  if (r <= 5.0) {
    r = r - 1.6
    x = horner(AS241_TAIL_NUM, r) / horner(AS241_TAIL_DEN, r)
  } else {
    r = r - 5.0
    x = horner(AS241_FAR_NUM, r) / horner(AS241_FAR_DEN, r)
  }
  return q < 0 ? -x : x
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
  /** Average monthly use over all 24 months: the basis of the one-year ceiling. */
  monthlyUse: number
  /** Stock on hand plus open PO. Not taken off the suggestion (Dec 2026): the reason says what it covers. */
  held: number
  method: PatternMethod
  /** Any pattern but "not enough history" without valid window dates: nothing to size yet. */
  needsWindow: boolean
  windowMonths: number | null
  level: number
  chance: number | null
  table: MonthTableRow[] | null
  planMonths: number | null
  /** Mean (Intermittent) or median (Lumpy) issue-month size. */
  typicalSize: number | null
  largestMonth: number | null
  /** Before rounding up: plan months x typical size, or monthly use x window + buffer. */
  raw: number | null
  /** One year's use in units (24-month average x 12). */
  ceiling: number | null
  /** Smooth / Erratic: the sample standard deviation of the monthly issues. */
  spread: number | null
  /** Smooth / Erratic: z x spread x sqrt(window months). */
  buffer: number | null
  capped: boolean
  target: number | null
  /**
   * The plan for the window, before stock and open PO (user review, Dec 2026).
   * "Use N" reserves the smaller of it and the quantity needed.
   */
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

/**
 * The suggestion's last sentences, word for word the backend's
 * (`demand_pattern._cover`): the plan is before stock and open PO, and how
 * much of it they cover -- the rest would be a new PR.
 */
function cover(plan: number, stock: number, openPo: number, guide = false): string {
  const head = `${guide ? "Guide" : "Suggested"} ${plan}: the plan for your window, before stock and open PO.`
  const fromStock = Math.min(stock, plan)
  const fromPo = Math.min(openPo, plan - fromStock)
  return `${head} ${splitFormula(fromStock, fromPo, Math.max(plan - fromStock - fromPo, 0), plan)}.`
}

/**
 * "(Stock a + Open PO b) + New PR c = total": how a quantity is met, in one
 * wording everywhere on the request screen (user review, 23-Dec-2026). `a` and
 * `b` are what the quantity takes -- stock first, then open PO -- so it adds up.
 */
export function splitFormula(fromStock: number, fromPo: number, newPr: number, total: number): string {
  return `(Stock ${fmt(fromStock)} + Open PO ${fmt(fromPo)}) + New PR ${fmt(newPr)} = ${fmt(total)}`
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
  const monthlyUse = values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0
  const ceiling = Math.floor(monthlyUse * COVER_CEILING_MONTHS + 1e-9)
  const stock = Math.max(0, input.stockOnHand)
  const openPo = Math.max(0, input.openPoQuantity)
  const held = stock + openPo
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
    spread: null,
    buffer: null,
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

  const steadyUse = pattern === "SMOOTH" || pattern === "ERRATIC"

  if (w === null) {
    return sign({
      ...base,
      method: steadyUse ? "average" : pattern === "LUMPY" ? "advisory" : "issue-months",
      needsWindow: true,
      suggested: null,
      advisory: pattern === "LUMPY",
      reason: "Enter the consumption window: the suggestion depends on how many months it covers.",
    })
  }

  if (steadyUse) {
    const spread = values.length > 1 ? sampleSd(values) : 0
    const expected = monthlyUse * w
    const buffer = zScore(level) * spread * Math.sqrt(w)
    const raw = expected + buffer
    const plan = Math.ceil(raw - 1e-9)
    const capped = plan > ceiling
    const target = capped ? ceiling : plan
    const suggested = target
    return sign({
      ...base,
      raw,
      ceiling,
      spread,
      buffer,
      capped,
      target,
      method: "average",
      needsWindow: false,
      suggested,
      advisory: false,
      reason:
        `${history}: ${pattern === "SMOOTH" ? "used steadily" : "used most months, amounts vary"}, ` +
        `${fmt(monthlyUse)} a month on average. For your ${w}-month window: ` +
        `${fmt(monthlyUse)} × ${w} = ${fmt(expected, 1)}` +
        (buffer > 1e-9 ? `, plus ${fmt(buffer, 1)} in case use runs higher` : "") +
        ` ≈ ${plan} (about a ${pct(level)} chance of being enough)` +
        (capped ? `, held to one year's use (${ceiling})` : "") +
        `. ${cover(target, stock, openPo)}`,
    })
  }

  const chance = issueMonths / months
  const table = monthTable(chance, w)
  const k = planMonths(table, level)

  if (pattern === "INTERMITTENT") {
    const typicalSize = classification.meanSize ?? 0
    const raw = k * typicalSize
    const plan = Math.ceil(raw - 1e-9)
    const capped = plan > ceiling
    const target = capped ? ceiling : plan
    const suggested = target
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
        `. ${cover(target, stock, openPo)}`,
    })
  }

  const typicalSize = median(classification.sizes)
  const largestMonth = Math.max(...classification.sizes)
  const raw = k * typicalSize
  const target = Math.ceil(raw - 1e-9)
  const suggested = target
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
      cover(target, stock, openPo, true),
  })
}
