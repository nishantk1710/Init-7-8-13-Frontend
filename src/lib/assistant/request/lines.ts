/**
 * The rows of a multi-material request: what each one needs before the
 * request can be submitted, and the answers it sends.
 *
 * Every row is built from the backend's preview (`POST
 * /assistant/requests/preview`): its routing, its assessment and the quantity
 * suggested before any is named. Two kinds of row open a session -- OAR (I13)
 * and repairable (I08) -- and the rest (a consumable, an OAR part with no
 * data, a plant out of scope) are kept on screen so the requester sees why
 * nothing is asked of them. Routing decides which, never the requester.
 */

import type {
  ApiLineAnswers,
  ApiLineDeclaration,
  ApiOpenPoLine,
  ApiPreviewLine,
  ApiReasonCategory,
  QuantityChoice,
} from "@/lib/api/assistant-requests"
import {
  patternSuggestion,
  type MonthIssue,
  type PatternResult,
} from "@/lib/assistant/request/demand-pattern"
import { needsJustification, suggestionKind, type SuggestionKind } from "@/lib/assistant/request/suggest"

/** Used until the backend's own cap arrives with the first preview. */
export const DEFAULT_MAX_LINES = 20

/**
 * Used only until the first preview answers with the backend's configured
 * list -- the same three placeholders the conversation offers by default.
 */
export const FALLBACK_REASONS: readonly ApiReasonCategory[] = [
  { value: "URGENT_BREAKDOWN", label: "Urgent Breakdown" },
  { value: "NO_SUITABLE_REPAIRABLE", label: "No Suitable Repairable" },
  { value: "OTHER", label: "Other" },
]

export type Justification = { reasonCategory: string; freeText: string }

export const EMPTY_JUSTIFICATION: Justification = { reasonCategory: "", freeText: "" }

/**
 * Used only until the first preview answers with the backend's own list: the
 * three recommendations the declaration form has always offered.
 */
export const FALLBACK_RECOMMENDATIONS: readonly ApiReasonCategory[] = [
  { value: "REPAIRABLE", label: "Repairable" },
  { value: "BEYOND_ECONOMICAL_REPAIR", label: "Beyond economical repair" },
  { value: "SCRAP", label: "Scrap" },
]

/**
 * The faulty unit coming out, declared in the same request (option B, 27-Oct).
 * Optional: `open` false sends nothing. Quantity is kept as typed.
 *
 * Three fields since 3-Nov-2026: the condition text, the typed name and the
 * evidence reference were dropped, and the declarer is the request's
 * requester. A draft saved before then may still hold them; they are not sent.
 */
export type DeclarationDraft = {
  open: boolean
  quantity: string
  faultCategory: string
  recommendation: string
}

export const EMPTY_DECLARATION: DeclarationDraft = {
  open: false,
  quantity: "1",
  faultCategory: "",
  recommendation: "",
}

/** Open or close the declaration; what was chosen is kept either way. */
export function withDeclarationOpen(d: DeclarationDraft, open: boolean): DeclarationDraft {
  return { ...d, open }
}

/**
 * What is still missing on an open declaration, in the order the form asks.
 * A line from a draft saved before 27-Oct-2026 has no declaration at all: none made.
 */
export function declarationIssues(d: DeclarationDraft | undefined): string[] {
  if (!d?.open) return []
  const issues: string[] = []
  if (parseQuantity(d.quantity) === null) issues.push("declared quantity")
  if (!d.faultCategory) issues.push("fault category")
  if (!d.recommendation) issues.push("recommendation")
  return issues
}

/** The wire form of an open declaration; undefined when none is made (or the line predates them). */
export function declarationOf(d: DeclarationDraft | undefined): ApiLineDeclaration | undefined {
  if (!d?.open) return undefined
  return {
    quantity: parseQuantity(d.quantity) ?? 0,
    faultCategory: d.faultCategory,
    recommendation: d.recommendation,
  }
}

type Common = {
  key: string
  materialId: string
  plant: string
  description: string | null
}

export type OarLine = Common & {
  kind: "i13"
  preview: ApiPreviewLine
  /** The suggestion as served; null when none can be made. */
  suggested: number | null
  /** Average monthly consumption -- what a new quantity's window is sized by. */
  rate: number
  decision: "proceed" | "not_needed"
  /**
   * The quantity the requester needs, typed first (3 Nov). The suggestion is
   * shown only once this is filled in; a saving is measured from it. Absent on
   * a draft saved before then.
   */
  required?: string
  /** Which number is locked: the suggestion or the requester's own. Null until chosen. */
  choice?: QuantityChoice | null
  /** The locked quantity -- the suggestion or `required` -- what is planned and reserved. */
  quantity: string
  windowStart: string
  windowEnd: string
  /** Once the requester edits the window it is theirs: a new quantity no longer moves it. */
  windowEdited: boolean
  purpose: string
  justification: Justification
  /** Set when submit found the suggestion had moved: the row was re-checked. */
  changed: boolean
  /**
   * MOCK (NEXT_PUBLIC_QTY_PATTERN_MOCK): the demand pattern and the suggestion
   * sized by it, which then replaces `suggested`. Absent with the mock off.
   */
  pattern?: PatternState
}

/**
 * A material's monthly issues for the pattern, as its row has them: from the
 * backend's preview (`preview.pattern`), or loaded by the browser mock.
 */
export type UsageState =
  | { status: "ready"; series: MonthIssue[]; level?: number }
  | { status: "error"; message: string }

/** The months the backend sent with the row, when its pattern is on. */
export function previewUsage(line: OarLine): UsageState | null {
  const sent = line.preview.pattern
  if (!sent) return null
  return { status: "ready", series: sent.series, level: sent.serviceLevel }
}

export type PatternState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; result: PatternResult }

/** The pattern's result, when it has one. */
export function patternOf(line: OarLine): PatternResult | null {
  return line.pattern?.status === "ready" ? line.pattern.result : null
}

/** Intermittent / Lumpy rows without window dates: no number until the window is entered. */
export function awaitsWindow(line: OarLine): boolean {
  return patternOf(line)?.needsWindow === true
}

/**
 * No number to lock yet: the usage history is still loading, or the window is
 * not entered. Nothing is locked for the requester meanwhile -- in particular
 * not "Use mine", which an empty suggestion would otherwise force.
 */
export function suggestionPending(line: OarLine): boolean {
  return line.pattern?.status === "loading" || awaitsWindow(line)
}

/**
 * The suggestion is the plan for the window before stock and open PO (user
 * review, Dec 2026) -- every row sized by demand pattern. "Use N" then reserves
 * the smaller of the plan and the quantity needed, a reason is asked only above
 * the plan, and the saving is counted in new PR. Without a pattern (the
 * backend's flag off) the old net suggestion and its rules stand.
 */
export function isGross(line: OarLine): boolean {
  return line.pattern?.status === "ready" || line.preview.pattern != null
}

/** How the Suggested column reads: a gross plan is never "covered" -- stock is said beside it. */
export function suggestionKindOf(line: OarLine): SuggestionKind {
  if (isGross(line)) return line.suggested === null ? "none" : "suggested"
  return suggestionKind(line.suggested)
}

/** Lumpy rows: the number is a guide for engineering review; no reason, no saving. */
export function isAdvisory(line: OarLine): boolean {
  const result = patternOf(line)
  return result !== null && result.advisory && !result.needsWindow
}

/**
 * MOCK: the row with its suggestion sized by demand pattern. `usage` undefined
 * means still loading; an error falls back to the backend's suggestion. Returns
 * the same row when nothing changed, so it can run on every render.
 *
 * A lock follows the number it was made on: "Use N" stays locked and moves with
 * the suggestion when the window changes; "Use mine" is kept as it is.
 */
export function withPattern(line: OarLine, usage: UsageState | undefined): OarLine {
  if (!usage) return line.pattern?.status === "loading" ? line : { ...line, pattern: { status: "loading" } }
  if (usage.status === "error") {
    const backend = toNumber(line.preview.suggestion?.quantity)
    if (line.pattern?.status === "error" && line.suggested === backend) return line
    return relock({ ...line, pattern: { status: "error", message: usage.message } }, backend)
  }
  const facts = line.preview.facts ?? {}
  const result = patternSuggestion({
    series: usage.series,
    stockOnHand: toNumber(facts.stockOnHand) ?? 0,
    openPoQuantity: toNumber(facts.openPoQuantity) ?? 0,
    windowStart: line.windowStart,
    windowEnd: line.windowEnd,
    level: usage.level,
  })
  const current = patternOf(line)
  if (current !== null && current.signature === result.signature && line.suggested === result.suggested) return line
  return relock({ ...line, pattern: { status: "ready", result } }, result.suggested)
}

function relock(line: OarLine, suggested: number | null): OarLine {
  const keep = line.choice ?? null
  // A "Use N" lock on a net 0 means not needed; it no longer holds once N is positive.
  // A gross plan is never "not needed": only the requester marks a row so.
  const decision =
    keep === "suggested" ? (suggested === 0 && !isGross(line) ? "not_needed" : "proceed") : line.decision
  return withRequired({ ...line, suggested, decision }, line.required ?? "", keep)
}

export type RepairableLine = Common & {
  kind: "i08"
  preview: ApiPreviewLine
  unitExists: boolean
  /** Null until chosen. Fixed to `proceed_new` when no unit exists anywhere. */
  decision: "use_existing" | "proceed_new" | null
  justification: Justification
  /** The faulty unit coming out; optional, closed by default. */
  declaration: DeclarationDraft
}

export type NoSessionLine = Common & {
  kind: "out_of_scope" | "data_gap" | "invalid"
  reason: string
}

/** Added, waiting for its preview. */
export type PendingLine = Common & { kind: "pending" }

export type DraftLine = OarLine | RepairableLine | NoSessionLine | PendingLine

export function opensSession(line: DraftLine): line is OarLine | RepairableLine {
  return line.kind === "i13" || line.kind === "i08"
}

let counter = 0
export function nextKey(): string {
  counter += 1
  return `line-${Date.now().toString(36)}-${counter}`
}

export function pendingLine(materialId: string, plant: string, description: string | null): PendingLine {
  return { key: nextKey(), kind: "pending", materialId, plant, description }
}

/** A plain number from a backend quantity string; null for none. */
export function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

/** Parse a quantity as typed. Null for blank or anything that is not a positive whole number. */
export function parseQuantity(text: string): number | null {
  const trimmed = text.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const value = Number(trimmed)
  return value > 0 ? value : null
}

/**
 * A row from its preview. `key` is kept when a pending row resolves, and when a
 * row is re-checked after a 409 -- `previous` then keeps what was typed.
 */
export function lineFromPreview(preview: ApiPreviewLine, key: string = nextKey(), previous?: DraftLine): DraftLine {
  const common = {
    key,
    materialId: preview.materialId,
    plant: preview.plant,
    description: preview.materialDescription,
  }
  switch (preview.kind) {
    case "i13": {
      const suggested = toNumber(preview.suggestion?.quantity)
      const facts = preview.facts ?? {}
      const fresh: OarLine = {
        ...common,
        kind: "i13",
        preview,
        suggested,
        rate: toNumber(facts.averageMonthlyConsumption) ?? 0,
        decision: "proceed",
        // Nothing prefilled: the requester names their own quantity first.
        required: "",
        choice: null,
        quantity: "",
        windowStart: "",
        windowEnd: "",
        windowEdited: false,
        purpose: "",
        justification: EMPTY_JUSTIFICATION,
        changed: false,
      }
      if (previous?.kind !== "i13") return fresh
      // Re-checked: keep everything the requester typed, take the new figures.
      // A locked suggestion is the old figure, so it is unlocked to be chosen again.
      return withRequired(
        { ...previous, preview, suggested, rate: fresh.rate, changed: true },
        previous.required ?? "",
        previous.choice === "own" ? "own" : null
      )
    }
    case "i08":
      return {
        ...common,
        kind: "i08",
        preview,
        unitExists: preview.unitExists === true,
        decision:
          previous?.kind === "i08" ? previous.decision : preview.unitExists === true ? null : "proceed_new",
        justification: previous?.kind === "i08" ? previous.justification : EMPTY_JUSTIFICATION,
        // `?? EMPTY_DECLARATION`: a draft saved before declarations existed has none.
        declaration: (previous?.kind === "i08" ? previous.declaration : undefined) ?? EMPTY_DECLARATION,
      }
    default:
      return { ...common, kind: preview.kind, reason: preview.reason }
  }
}

/** Same material at the same plant twice in one request is refused: merge the quantities instead. */
export function isDuplicate(lines: readonly DraftLine[], materialId: string, plant: string): boolean {
  const id = materialId.trim().replace(/^0+/, "")
  return lines.some((line) => line.materialId.replace(/^0+/, "") === id && line.plant === plant.trim())
}

/** The quantity the requester said they need; null until a positive whole number is typed. */
export function requiredOf(line: OarLine): number | null {
  return parseQuantity(line.required ?? "")
}

/**
 * Which number the row has locked. With no suggestion there is only the
 * requester's own. A row marked not needed without a lock counts as taking
 * the suggestion only when that was 0 -- stock already covered it.
 */
export function choiceOf(line: OarLine): QuantityChoice | null {
  if (suggestionPending(line)) return line.choice === "own" ? "own" : null
  if (line.suggested === null) return "own"
  if (line.choice) return line.choice
  if (line.decision === "not_needed") return line.suggested === 0 ? "suggested" : "own"
  return null
}

/**
 * The row with `required` typed. The lock goes with the number it was made
 * against, so typing a new one unlocks the row -- unless `keep` names a lock
 * that still holds (the requester's own number follows what they type).
 */
export function withRequired(line: OarLine, required: string, keep: QuantityChoice | null = null): OarLine {
  const forcedOwn = line.suggested === null && !suggestionPending(line)
  const next = { ...line, required, choice: forcedOwn ? ("own" as const) : keep }
  // The usage window is the requester's to enter: never filled in for them (UAT, 7-Nov-2026).
  return { ...next, quantity: lockedQuantity(next) }
}

/**
 * Lock the suggestion or the requester's own number. Taking a net suggestion
 * of 0 means nothing needs reserving: the row is marked not needed. A gross
 * plan never does that -- stock covering it still needs the reservation.
 */
export function withChoice(line: OarLine, choice: QuantityChoice): OarLine {
  const declined = choice === "suggested" && line.suggested === 0 && !isGross(line)
  const next: OarLine = { ...line, choice, decision: declined ? "not_needed" : "proceed", changed: false }
  return { ...next, quantity: lockedQuantity(next) }
}

function lockedQuantity(line: OarLine): string {
  const choice = line.suggested === null && !suggestionPending(line) ? "own" : line.choice
  if (choice === "own") return requiredOf(line) === null ? "" : String(requiredOf(line))
  if (choice === "suggested" && line.suggested !== null && line.suggested > 0) {
    if (!isGross(line)) return String(line.suggested)
    // Never more than was asked for: the plan, or the need when it is smaller.
    const required = requiredOf(line)
    return required === null ? "" : String(Math.min(line.suggested, required))
  }
  return ""
}

/**
 * Stock on hand plus open PO: what SAP nets a reservation against before it
 * raises a PR. Null when neither figure is known -- unknown, not zero.
 */
export function heldOf(line: OarLine): number | null {
  const facts = line.preview.facts ?? {}
  const stock = toNumber(facts.stockOnHand)
  const onOrder = toNumber(facts.openPoQuantity)
  if (stock === null && onOrder === null) return null
  return (stock ?? 0) + (onOrder ?? 0)
}

/** What a reservation of `quantity` makes SAP buy: the part `held` does not cover. */
export function balanceToBuy(quantity: number, held: number | null): number {
  return Math.max(quantity - (held ?? 0), 0)
}

/** A quantity as SAP would meet it: stock first, then open PO, and a new PR for the rest. */
export type QuantitySplit = {
  quantity: number
  fromStock: number
  fromOpenPo: number
  newPr: number
  /** The new PR at the unit price; null without one. */
  newPrValue: number | null
}

/** How `quantity` would be met on this row: stock, open PO, new PR, and the new PR's cost. */
export function splitOf(line: OarLine, quantity: number): QuantitySplit {
  const facts = line.preview.facts ?? {}
  const stock = Math.max(toNumber(facts.stockOnHand) ?? 0, 0)
  const openPo = Math.max(toNumber(facts.openPoQuantity) ?? 0, 0)
  const fromStock = Math.min(quantity, stock)
  const fromOpenPo = Math.min(quantity - fromStock, openPo)
  const newPr = Math.max(quantity - fromStock - fromOpenPo, 0)
  const price = toNumber(line.preview.unitPrice?.price)
  return { quantity, fromStock, fromOpenPo, newPr, newPrValue: price === null ? null : cents(newPr * price) }
}

export type HighValue = {
  /** One unit costs at least the item threshold. */
  item: boolean
  /** Quantity × unit price is at least the procurement threshold. */
  procurement: boolean
  price: number | null
  /** Quantity × unit price, whatever stock and open PO cover. */
  value: number | null
  itemLimit: number | null
  procurementLimit: number | null
}

/**
 * The high-value headings for `quantity` (user review, Dec 2026): a costly item
 * at any quantity, or a costly reservation of anything. Both look at price
 * alone: they show even when stock on hand and open PO cover the quantity.
 * Null without a rule from the backend or a quantity.
 */
export function highValueOf(line: OarLine, quantity: number | null): HighValue | null {
  const rule = line.preview.highValue
  if (!rule || quantity === null) return null
  const price = toNumber(line.preview.unitPrice?.price)
  const itemLimit = toNumber(rule.item)
  const procurementLimit = toNumber(rule.procurement)
  const value = price === null ? null : cents(quantity * price)
  return {
    item: price !== null && itemLimit !== null && price >= itemLimit,
    procurement: value !== null && procurementLimit !== null && value >= procurementLimit,
    price,
    value,
    itemLimit,
    procurementLimit,
  }
}

/** The quantity a row's headings speak of: the one locked, else the one needed. */
export function headlineQuantityOf(line: OarLine): number | null {
  return parseQuantity(line.quantity) ?? requiredOf(line)
}

export type OpenPo = { poNumber: string; poItem: string; openQuantity: number; expectedDate: string | null }

/** The open PO lines the backend sent, earliest expected first. Empty on an older backend. */
export function openPoLinesOf(line: OarLine): OpenPo[] {
  return (line.preview.openPoLines ?? []).map((po: ApiOpenPoLine) => ({
    poNumber: po.poNumber,
    poItem: po.poItem,
    openQuantity: toNumber(po.openQuantity) ?? 0,
    expectedDate: po.expectedDate,
  }))
}

/** When an open PO line is expected, against today and the row's window. Null when nothing can be said. */
export function deliveryTiming(expected: string | null, windowStart: string, windowEnd: string, today: string): string | null {
  if (!expected) return null
  if (expected < today) return "overdue"
  if (windowStart && expected <= windowStart) return "before your window starts"
  if (windowEnd && expected <= windowEnd) return "during your window"
  if (windowEnd) return "after your window ends"
  return null
}

export type PurchaseImpact = {
  required: number
  /** Stock on hand + open PO; null when unknown. */
  held: number | null
  /** Stock on hand and open PO apart, for the wording VZI asked for; null when unknown. */
  stock: number | null
  openPo: number | null
  /** What a PR would be raised for: required less held, never below 0. */
  balance: number
  /** How many months stock + open PO last at the monthly use; null without a rate or holding. */
  coverMonths: number | null
  monthlyUse: number | null
  /** Unit price in ZAR (I07 MBEW); null without one. */
  price: number | null
  priceNote: string | null
  /** The balance at the unit price: the reservation's purchasing impact in rand. */
  balanceValue: number | null
  /** The whole required quantity at the unit price. */
  requiredValue: number | null
}

/**
 * The purchasing impact of the quantity the requester needs (user review, Dec
 * 2026): a reservation is met from stock and open PO first, and a PR is raised
 * only for the balance. Null until a required quantity is typed.
 */
export function purchaseImpactOf(line: OarLine): PurchaseImpact | null {
  const required = requiredOf(line)
  if (required === null) return null
  const held = heldOf(line)
  const facts = line.preview.facts ?? {}
  const balance = balanceToBuy(required, held)
  const pattern = patternOf(line)
  const rate = pattern ? pattern.monthlyUse : line.rate
  const monthlyUse = rate > 0 ? rate : null
  const coverMonths = monthlyUse !== null && held !== null && held > 0 ? held / monthlyUse : null
  const price = toNumber(line.preview.unitPrice?.price)
  const priceNote = line.preview.unitPrice?.note ?? (line.preview.unitPrice ? null : "No price")
  return {
    required,
    held,
    stock: toNumber(facts.stockOnHand),
    openPo: toNumber(facts.openPoQuantity),
    balance,
    coverMonths,
    monthlyUse,
    price,
    priceNote,
    balanceValue: price === null ? null : cents(balance * price),
    requiredValue: price === null ? null : cents(required * price),
  }
}

/** To the cent, so a float product reads as the rand figure it is. */
function cents(amount: number): number {
  return Math.round(amount * 100) / 100
}

/**
 * A caution is due when stock or open PO is already there, the request still
 * raises a PR, and the assistant does not back that PR: it suggested nothing
 * (too little history) or 0 (stock covers the window). User review, Dec 2026.
 */
export function needsStockCaution(line: OarLine, impact: PurchaseImpact | null): boolean {
  if (impact === null || impact.held === null || impact.held <= 0 || impact.balance <= 0) return false
  if (suggestionPending(line) || isAdvisory(line)) return false
  if (line.suggested === null) return true
  // A gross plan stock and open PO already cover: your number still needs a PR.
  return isGross(line) ? line.suggested <= impact.held : line.suggested === 0
}

export type LineSaving = {
  /** Null: no suggestion could be made, so nothing is counted. */
  units: number | null
  /** Null without a price; `priceNote` says why. */
  value: number | null
  priceNote: string | null
}

/**
 * What the suggestion saves on this row, as the backend will record it:
 * required less what is locked, never below 0, at the plant's I07 price.
 * Null until the row has a required quantity and a lock.
 */
export function savingOf(line: OarLine): LineSaving | null {
  const required = requiredOf(line)
  const choice = choiceOf(line)
  if (required === null || choice === null) return null
  const price = toNumber(line.preview.unitPrice?.price)
  const priceNote = line.preview.unitPrice?.note ?? (line.preview.unitPrice ? null : "No price")
  let units: number | null
  // A Lumpy guide is not a suggestion a saving can be counted against.
  if (line.suggested === null || isAdvisory(line)) units = null
  // Stock covered it: only the balance stock and open PO do not cover would have
  // been bought, so only that is saved (user review, Dec 2026). Same as the backend.
  else if (line.decision === "not_needed") units = line.suggested > 0 ? 0 : balanceToBuy(required, heldOf(line))
  else if (isGross(line)) {
    // The new PR your number raises less the one the locked number raises -- never stock (Dec 2026).
    const held = heldOf(line)
    const final = parseQuantity(line.quantity) ?? required
    units = Math.max(balanceToBuy(required, held) - balanceToBuy(final, held), 0)
  } else units = Math.max(required - (parseQuantity(line.quantity) ?? required), 0)
  return { units, value: units === null || price === null ? null : units * price, priceNote }
}

/**
 * What taking the suggestion would save, shown beside it before anything is
 * locked. Null until a required quantity is typed, or with no suggestion.
 */
export function suggestionSavingOf(line: OarLine): LineSaving | null {
  if (requiredOf(line) === null || line.suggested === null) return null
  return savingOf(withChoice(line, "suggested"))
}

/** The request's savings so far: units and rand over the OAR rows with a lock. */
export function requestSaving(rows: readonly DraftLine[]): { units: number; value: number; unpriced: number } {
  const total = { units: 0, value: 0, unpriced: 0 }
  for (const row of rows) {
    if (row.kind !== "i13") continue
    const saving = savingOf(row)
    if (!saving?.units) continue
    total.units += saving.units
    if (saving.value === null) total.unpriced += 1
    else total.value += saving.value
  }
  return total
}

/** Whether the OAR row's quantity needs a reason, as it stands. */
export function oarNeedsJustification(line: OarLine): boolean {
  if (line.decision !== "proceed") return false
  // Pattern mock: no reason against a guide, a missing pattern, or a window not yet entered.
  if (suggestionPending(line)) return false
  const result = patternOf(line)
  if (result !== null && (result.advisory || result.method === "none")) return false
  const quantity = parseQuantity(line.quantity)
  // Your own number under a net suggestion needs a reason too (3 Nov). Under a
  // gross plan it does not: asking for less than the window's plan is no risk.
  if (
    !isGross(line) &&
    choiceOf(line) === "own" &&
    line.suggested !== null &&
    quantity !== null &&
    quantity < line.suggested
  ) {
    return true
  }
  return needsJustification(line.suggested, quantity)
}

/** Whether the repairable row needs a reason, as it stands. */
export function repairableNeedsJustification(line: RepairableLine): boolean {
  return line.decision === "proceed_new" && line.unitExists
}

function justificationIssues(j: Justification): string[] {
  const issues: string[] = []
  if (!j.reasonCategory) issues.push("reason")
  if (!j.freeText.trim()) issues.push("explanation")
  return issues
}

/** What is still missing on a row, in the order the row asks for it. Empty when ready. */
export function lineIssues(line: DraftLine): string[] {
  switch (line.kind) {
    case "i13": {
      if (line.decision === "not_needed") return []
      const issues: string[] = []
      if (requiredOf(line) === null) issues.push("required quantity")
      else if (choiceOf(line) === null) issues.push("suggested or your quantity")
      else if (parseQuantity(line.quantity) === null) issues.push("quantity")
      if (oarNeedsJustification(line)) issues.push(...justificationIssues(line.justification))
      if (!line.windowStart) issues.push("window start")
      if (!line.windowEnd) issues.push("window end")
      if (windowError(line.windowStart, line.windowEnd)) issues.push(WINDOW_FIX_ISSUE)
      if (!line.purpose.trim()) issues.push("purpose")
      return issues
    }
    case "i08": {
      const issues: string[] = []
      if (line.decision === null) issues.push("decision")
      else if (repairableNeedsJustification(line)) issues.push(...justificationIssues(line.justification))
      issues.push(...declarationIssues(line.declaration))
      return issues
    }
    case "pending":
      return ["check"]
    default:
      return []
  }
}

/**
 * MARC-MMSTA when the row's material is blocked at its plant in SAP
 * (23-Dec-2026), e.g. "01"; null when it is not. A blocked row stays on the
 * screen with its figures, but the request cannot be submitted while it is
 * there: the backend refuses it.
 */
export function blockedStatusOf(line: DraftLine): string | null {
  if (line.kind !== "i13" && line.kind !== "i08") return null
  return line.preview.plantStatus?.trim() || null
}

/** What the red note on a blocked row says. */
export function blockedNote(line: DraftLine, status: string): string {
  return (
    `${line.materialId} is blocked at plant ${line.plant} in SAP (material status ${status}). ` +
    "A reservation cannot be created through the assistant until it is unblocked in SAP. " +
    "Once unblocked, it shows here after the next data refresh. Remove this line to submit the rest."
  )
}

/** The row's status for a window that ends before it starts: short, the message is at the dates. */
export const WINDOW_FIX_ISSUE = "window fixed"

/**
 * What to say at the date boxes when a usage window ends before it starts;
 * null when it does not (or either date is still empty). One check for the
 * row, the Apply to all panel and readiness, so they cannot disagree.
 */
export function windowError(start: string, end: string): string | null {
  return start && end && end < start ? "End date is before the start date." : null
}

export function isReady(line: DraftLine): boolean {
  return lineIssues(line).length === 0
}

/**
 * How many of a row's required answers are given, for the progress bar. The
 * same rules as `lineIssues` -- a field is filled when it raises no issue -- so
 * a row reads full exactly when it is ready. A row marked not needed asks
 * nothing; a row still checking counts as one field not yet filled.
 */
export function lineFieldCounts(line: DraftLine): { filled: number; total: number } {
  const missing = lineIssues(line).length
  switch (line.kind) {
    case "i13": {
      if (line.decision === "not_needed") return { filled: 1, total: 1 }
      // Required quantity, the quantity locked, window start, window end, purpose.
      const total = 5 + (oarNeedsJustification(line) ? justificationIssues(EMPTY_JUSTIFICATION).length : 0)
      return { filled: Math.max(total - missing, 0), total }
    }
    case "i08": {
      const total =
        1 +
        (repairableNeedsJustification(line) ? justificationIssues(EMPTY_JUSTIFICATION).length : 0) +
        declarationIssues(line.declaration).length
      return { filled: Math.max(total - missing, 0), total }
    }
    case "pending":
      return { filled: 0, total: 1 }
    default:
      return { filled: 0, total: 0 }
  }
}

/** The answers submit sends for one row, exactly what its flow asks. */
export function answersOf(line: DraftLine): ApiLineAnswers {
  const base: ApiLineAnswers = { materialId: line.materialId, plant: line.plant }
  if (line.kind === "i13") {
    const proceed = line.decision === "proceed"
    const reason = oarNeedsJustification(line)
    const required = requiredOf(line)
    return {
      ...base,
      decision: line.decision,
      quantity: proceed ? line.quantity.trim() : null,
      windowStart: proceed ? line.windowStart : null,
      windowEnd: proceed ? line.windowEnd : null,
      purpose: proceed ? line.purpose.trim() : null,
      reasonCategory: reason ? line.justification.reasonCategory : null,
      freeText: reason ? line.justification.freeText.trim() : null,
      // Sized by pattern, the number the screen showed is the one submit checks.
      seenSuggestedQuantity: patternOf(line)
        ? line.suggested === null
          ? null
          : String(line.suggested)
        : (line.preview.suggestion?.quantity ?? null),
      // Only with a required quantity: a row marked not needed before one was typed saves nothing.
      ...(required !== null ? { requiredQuantity: String(required), quantityChoice: choiceOf(line) } : {}),
    }
  }
  if (line.kind === "i08") {
    const reason = repairableNeedsJustification(line)
    const declaration = declarationOf(line.declaration)
    return {
      ...base,
      decision: line.decision,
      reasonCategory: reason ? line.justification.reasonCategory : null,
      freeText: reason ? line.justification.freeText.trim() : null,
      ...(declaration ? { declaration } : {}),
    }
  }
  return base
}
