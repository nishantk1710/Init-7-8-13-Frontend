/**
 * A past OAR session's decision, as the session page shows it (user review,
 * 24 Dec 2026, "Session A"): the figures from SAP on the day, then the
 * quantity needed, suggested and reserved, the choice taken and the one not
 * taken, each as "(Stock a + Open PO b) + New PR c = total" with its new PR
 * cost, and what the choice saved.
 *
 * Read only from what was recorded: the assessment shown that day (stock,
 * open PO) and the request line's saving (quantities, choice, unit price,
 * saving). Nothing is recomputed from today's SAP data.
 */
import type { I13Facts } from "@/lib/api/assistant-facts"
import type { ApiSaving } from "@/lib/api/assistant-requests"
import { splitFormula } from "@/lib/assistant/request/demand-pattern"

export type DecisionOption = {
  choice: "suggested" | "own"
  label: string
  quantity: number
  fromStock: number
  fromPo: number
  newPr: number
  formula: string
  /** New PR × unit price; null without a price. */
  newPrCost: number | null
}

export type SessionDecisionView = {
  needed: number | null
  suggested: number | null
  reserved: number | null
  unitPrice: number | null
  currency: string | null
  chosen: DecisionOption | null
  other: DecisionOption | null
  /** What the choice saved; null when nothing was counted (no suggestion). */
  saved: { units: number; value: number | null } | null
  priceNote: string | null
}

const num = (value: string | null | undefined): number | null => {
  if (value === null || value === undefined || value.trim() === "") return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

/** How `quantity` is met: stock first, then open PO, the rest a new PR. */
export function optionOf(
  choice: "suggested" | "own",
  quantity: number,
  stock: number,
  openPo: number,
  unitPrice: number | null
): DecisionOption {
  const fromStock = Math.min(Math.max(stock, 0), quantity)
  const fromPo = Math.min(Math.max(openPo, 0), quantity - fromStock)
  const newPr = Math.max(quantity - fromStock - fromPo, 0)
  return {
    choice,
    label: choice === "suggested" ? "Use suggested" : "Use mine",
    quantity,
    fromStock,
    fromPo,
    newPr,
    formula: splitFormula(fromStock, fromPo, newPr, quantity),
    newPrCost: unitPrice === null ? null : newPr * unitPrice,
  }
}

export function sessionDecisionView(input: {
  facts: I13Facts | null
  saving: ApiSaving | null | undefined
  plannedQuantity: string | null | undefined
}): SessionDecisionView {
  const { facts, saving } = input
  const stock = num(facts?.stockOnHand) ?? 0
  const openPo = num(facts?.openPoQuantity) ?? 0
  const unitPrice = num(saving?.unitPrice)
  const needed = num(saving?.requiredQuantity)
  const suggested = num(saving?.suggestedQuantity)
  const reserved = num(saving?.finalQuantity) ?? num(input.plannedQuantity)
  const choice = saving?.quantityChoice ?? null
  const chosen =
    reserved !== null && choice !== null ? optionOf(choice, reserved, stock, openPo, unitPrice) : null
  // The option not taken: the suggestion when "mine" was used, the need when
  // the suggestion was. Not shown when there was no suggestion to choose.
  const otherChoice = choice === "suggested" ? "own" : "suggested"
  const otherQuantity = choice === "suggested" ? needed : suggested
  const other =
    chosen && otherQuantity !== null && suggested !== null && otherQuantity !== reserved
      ? optionOf(otherChoice, otherQuantity, stock, openPo, unitPrice)
      : null
  const units = num(saving?.unitsSaved)
  return {
    needed,
    suggested,
    reserved,
    unitPrice,
    currency: saving?.currency ?? null,
    chosen,
    other,
    saved: units === null ? null : { units, value: num(saving?.valueSaved) },
    priceNote: saving?.priceNote ?? null,
  }
}
