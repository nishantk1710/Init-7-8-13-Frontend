/**
 * "AI on the day" for Non-AI OAR reservations: what the assistant would have
 * suggested on the day each was raised (backend `app.initiatives.i13.non_ai_suggestion`).
 *
 * - `ai_on_the_day` on each `/i13/utilisation-ledger` row -> {@link toAiOnTheDay}
 * - `GET /i13/non-ai-suggestion/summary` -> the card
 * - `GET /i13/non-ai-suggestion/{reservation}/{item}` -> the side panel
 *
 * Off on the backend (I13_NON_AI_SUGGESTION_ENABLED) the rows carry null and
 * the summary says `enabled: false`; an older backend has neither route, and
 * the page then shows nothing of it.
 */

import { apiFetch } from "@/lib/api/client"
import { toCount, toNumber } from "@/lib/api/format"
import type { AiOnTheDay, AiOnTheDayDetail, AiOnTheDayPoLine, AiOnTheDayTotals } from "@/lib/api/i13-types"

type RawRecord = Record<string, unknown>

function str(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null
}

function num(value: unknown): number | null {
  return toNumber(value as string | number | null | undefined) ?? null
}

function isRecord(value: unknown): value is RawRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function toAiOnTheDay(raw: unknown): AiOnTheDay | null {
  if (!isRecord(raw)) return null
  return {
    outcome: String(raw.outcome ?? ""),
    pattern: String(raw.pattern ?? ""),
    suggested: num(raw.suggested),
    reservedQuantity: num(raw.reserved_quantity) ?? 0,
    difference: num(raw.difference),
    savingQuantity: num(raw.saving_quantity),
    savingValue: num(raw.saving_value),
    currency: str(raw.currency),
    advisory: Boolean(raw.advisory),
    createdOn: String(raw.created_on ?? ""),
    createdOnBasis: String(raw.created_on_basis ?? "CRDAT"),
    captureKind: String(raw.capture_kind ?? "Rebuilt"),
  }
}

function toPoLine(raw: RawRecord): AiOnTheDayPoLine {
  return {
    poNumber: String(raw.po_number ?? ""),
    poItem: String(raw.po_item ?? ""),
    createdOn: str(raw.created_on),
    ordered: num(raw.ordered),
    state: String(raw.state ?? ""),
    receivedBefore: num(raw.received_before),
    counted: num(raw.counted),
    note: String(raw.note ?? ""),
  }
}

export function toAiOnTheDayDetail(raw: RawRecord): AiOnTheDayDetail {
  const brief = toAiOnTheDay(raw) as AiOnTheDay
  const list = (value: unknown) => (Array.isArray(value) ? value.filter(isRecord) : [])
  return {
    ...brief,
    reservationNumber: String(raw.reservation_number ?? ""),
    reservationItem: String(raw.reservation_item ?? ""),
    material: String(raw.material ?? ""),
    plant: String(raw.plant ?? ""),
    requirementDate: str(raw.requirement_date),
    unit: str(raw.unit),
    historyLastMonth: String(raw.history_last_month ?? ""),
    series: list(raw.series).map((m) => ({ month: String(m.month ?? ""), quantity: num(m.quantity) ?? 0 })),
    average: num(raw.average) ?? 0,
    issueMonths: toCount(raw.issue_months as number),
    adi: num(raw.adi),
    cv2: num(raw.cv2),
    windowMonths: num(raw.window_months),
    windowBasis: String(raw.window_basis ?? ""),
    serviceLevel: num(raw.service_level) ?? 0.9,
    z: num(raw.z),
    spread: num(raw.spread),
    buffer: num(raw.buffer),
    chance: num(raw.chance),
    planMonths: num(raw.plan_months),
    typicalSize: num(raw.typical_size),
    largestMonth: num(raw.largest_month),
    raw: num(raw.raw),
    plan: num(raw.plan),
    ceiling: num(raw.ceiling),
    capped: Boolean(raw.capped),
    target: num(raw.target),
    stockOnDay: num(raw.stock_on_day),
    openPoOnDay: num(raw.open_po_on_day) ?? 0,
    held: num(raw.held) ?? 0,
    stockToday: num(raw.stock_today),
    stockRebuiltNegative: Boolean(raw.stock_rebuilt_negative),
    stockTypeMovesAfter: Boolean(raw.stock_type_moves_after),
    movesAfter: list(raw.moves_after).map((m) => ({
      movementType: String(m.movement_type ?? ""),
      count: toCount(m.count as number),
      quantity: num(m.quantity),
    })),
    poLines: list(raw.po_lines).map(toPoLine),
    unitPrice: num(raw.unit_price),
    priceNote: str(raw.price_note),
    reason: String(raw.reason ?? ""),
    computedAt: String(raw.computed_at ?? ""),
  }
}

export function toAiOnTheDayTotals(raw: RawRecord): AiOnTheDayTotals {
  return {
    enabled: Boolean(raw.enabled),
    goLiveDate: str(raw.go_live_date),
    lines: toCount(raw.lines as number),
    aiLower: toCount(raw.ai_lower as number),
    same: toCount(raw.same as number),
    aiHigher: toCount(raw.ai_higher as number),
    guideOnly: toCount(raw.guide_only as number),
    notEnoughHistory: toCount(raw.not_enough_history as number),
    noSuggestion: toCount(raw.no_suggestion as number),
    savingQuantity: num(raw.saving_quantity) ?? 0,
    savingValue: num(raw.saving_value) ?? 0,
    currency: String(raw.currency ?? "ZAR"),
    linesWithoutPrice: toCount(raw.lines_without_price as number),
    linesDatedByRequirement: toCount(raw.lines_dated_by_requirement as number),
    firstDay: str(raw.first_day),
    lastDay: str(raw.last_day),
    lastComputedAt: str(raw.last_computed_at),
  }
}

/** `GET /i13/non-ai-suggestion/summary` -- the card's totals. */
export function getI13AiOnTheDaySummary(params?: { plant?: string; material?: string }): Promise<AiOnTheDayTotals> {
  const search = new URLSearchParams()
  if (params?.plant) search.set("plant", params.plant)
  if (params?.material) search.set("material", params.material)
  const query = search.toString()
  return apiFetch<RawRecord>(`/i13/non-ai-suggestion/summary${query ? `?${query}` : ""}`).then(toAiOnTheDayTotals)
}

/** `GET /i13/non-ai-suggestion/{reservation}/{item}` -- one item's working. */
export function getI13AiOnTheDayDetail(reservation: string, item: string): Promise<AiOnTheDayDetail> {
  return apiFetch<RawRecord>(
    `/i13/non-ai-suggestion/${encodeURIComponent(reservation)}/${encodeURIComponent(item)}`
  ).then(toAiOnTheDayDetail)
}
