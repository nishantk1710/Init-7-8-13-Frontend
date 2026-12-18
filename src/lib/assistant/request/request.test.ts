import { describe, expect, it } from "vitest"

import type { ApiPreviewLine, ApiRequest } from "@/lib/api/assistant-requests"
import { conflictDetail, isNotEnabled, refusedDetail } from "@/lib/api/assistant-requests"
import { ApiError } from "@/lib/api/client"
import {
  answersOf,
  isDuplicate,
  isReady,
  lineFromPreview,
  lineFieldCounts,
  lineIssues,
  oarNeedsJustification,
  pendingLine,
  requestSaving,
  isHighValue,
  needsStockCaution,
  purchaseImpactOf,
  reserveOf,
  targetOf,
  usualUseOf,
  savingOf,
  suggestionSavingOf,
  withChoice,
  withDeclarationOpen,
  windowError,
  withRequired,
  type OarLine,
  type RepairableLine,
} from "@/lib/assistant/request/lines"
import { matchesDepartment } from "@/components/assistant/department-picker"
import {
  awaitingReservation,
  departmentLabel,
  departmentText,
  departmentsOf,
  isDeclined,
  lineReference,
  outcomeSentence,
} from "@/lib/assistant/request/record"
import { justificationPrompt, needsJustification, suggestWindow, suggestionKind } from "@/lib/assistant/request/suggest"

const TODAY = new Date(2026, 9, 15) // 15 Oct 2026

/** A preview line as the backend sends it. */
function oarPreview(quantity: string | null, overrides: Partial<ApiPreviewLine> = {}): ApiPreviewLine {
  const sized = quantity !== null && Number(quantity) > 0
  return {
    materialId: "1000000123",
    materialDescription: "SEAL KIT, MILL GEARBOX",
    plant: "1300",
    kind: "i13",
    reason: "OAR",
    facts: { stockOnHand: "2.000", openPoQuantity: "0", averageMonthlyConsumption: "0.5", consumptionCount12m: 6 },
    unitExists: null,
    alsoMatched: null,
    suggestion: {
      quantity,
      reason: quantity === null ? "No quantity is suggested: too little history." : `${quantity} suggested.`,
      windowStart: sized ? "2026-10-15" : null,
      windowEnd: sized ? "2027-06-15" : null,
      windowMonths: sized ? 8 : null,
    },
    ...overrides,
  }
}

function repairPreview(unitExists: boolean): ApiPreviewLine {
  return {
    materialId: "8000005632",
    materialDescription: "PUMP, CENTRIFUGAL",
    plant: "1300",
    kind: "i08",
    reason: "80-series",
    facts: { stockOnHand: "0", openRepairs: unitExists ? [{ purchasingDocument: "45", quantity: "1" }] : [] },
    unitExists,
    alsoMatched: null,
    suggestion: null,
  }
}

const oar = (quantity: string | null = "4") => lineFromPreview(oarPreview(quantity)) as OarLine
const repair = (unitExists = true) => lineFromPreview(repairPreview(unitExists)) as RepairableLine

describe("the suggestion the backend served", () => {
  it("is a quantity, nothing needed, or none possible", () => {
    expect([suggestionKind(4), suggestionKind(0), suggestionKind(null)]).toEqual(["suggested", "covered", "none"])
  })

  it("asks for a reason above it, or when there is none to compare with", () => {
    expect(needsJustification(4, 4)).toBe(false)
    expect(needsJustification(4, 2)).toBe(false)
    expect(needsJustification(4, 5)).toBe(true)
    expect(needsJustification(0, 1)).toBe(true)
    expect(needsJustification(null, 1)).toBe(true)
    expect(needsJustification(null, null)).toBe(false)
  })

  it("sizes a window for a changed quantity from the usage rate, 1 to 12 months", () => {
    expect(suggestWindow(4, 0.5, TODAY)).toEqual({ start: "2026-10-15", end: "2027-06-15", months: 8 })
    expect(suggestWindow(100, 1, TODAY)?.months).toBe(12)
    expect(suggestWindow(4, 0, TODAY)).toBeNull()
  })
})

describe("rows built from the preview", () => {
  it("prefill nothing: the requester names the quantity they need first", () => {
    const line = oar("4")
    expect([line.suggested, line.required, line.choice, line.quantity, line.windowStart, line.rate]).toEqual([
      4, "", null, "", "", 0.5,
    ])
    expect(lineIssues(line)).toEqual(["required quantity", "window start", "window end", "purpose"])
  })

  it("then ask which number to lock, and leave the window for the requester to enter", () => {
    const typed = withRequired(oar("4"), "6", null)
    expect([typed.choice, typed.quantity]).toEqual([null, ""])
    expect(lineIssues(typed)[0]).toBe("suggested or your quantity")

    const suggested = withChoice(typed, "suggested")
    expect([suggested.quantity, suggested.windowStart, suggested.windowEnd]).toEqual(["4", "", ""])
    expect(lineIssues(suggested)).toEqual(["window start", "window end", "purpose"])

    const own = withChoice(typed, "own")
    expect(own.quantity).toBe("6")
    expect(oarNeedsJustification(own)).toBe(true)
  })

  it("unlock when the required quantity changes, but let your own number follow it", () => {
    const suggested = withChoice(withRequired(oar("4"), "6"), "suggested")
    expect(withRequired(suggested, "7").choice).toBeNull()
    const own = withChoice(withRequired(oar("4"), "6"), "own")
    expect(withRequired(own, "7", "own").quantity).toBe("7")
  })

  it("ask a reason for your own number below the suggestion too", () => {
    const below = withChoice(withRequired(oar("4"), "2"), "own")
    expect(oarNeedsJustification(below)).toBe(true)
    expect(justificationPrompt(4, 2)).toBe("2 is below the suggested 4. Why the smaller quantity?")
    expect(oarNeedsJustification(withChoice(withRequired(oar("4"), "4"), "own"))).toBe(false)
  })

  it("mark the row not needed when a suggestion of 0 is taken", () => {
    const taken = withChoice(withRequired(oar("0"), "5"), "suggested")
    expect([taken.decision, isReady(taken)]).toEqual(["not_needed", true])
  })

  it("use your own number when nothing is suggested, and then ask a reason for any", () => {
    const typed = withRequired(oar(null), "3", null)
    expect([typed.choice, typed.quantity]).toEqual(["own", "3"])
    expect(oarNeedsJustification(typed)).toBe(true)
    expect(lineIssues(typed)).toEqual(["reason", "explanation", "window start", "window end", "purpose"])
  })

  it("never fill in the window, and keep one the requester entered", () => {
    const entered = { ...oar("4"), windowStart: "2026-11-10", windowEnd: "2026-12-31" }
    const relocked = withChoice(withRequired(entered, "4"), "suggested")
    expect([relocked.windowStart, relocked.windowEnd]).toEqual(["2026-11-10", "2026-12-31"])
  })

  it("count the progress bar's fields by the same rules as readiness", () => {
    const fresh = oar("4")
    expect(lineFieldCounts(fresh)).toEqual({ filled: 1, total: 5 })
    const done = { ...withChoice(withRequired(fresh, "4"), "suggested"), windowStart: "2026-11-10", windowEnd: "2026-12-31", purpose: "Mill 3" }
    expect(isReady(done)).toBe(true)
    expect(lineFieldCounts(done)).toEqual({ filled: 5, total: 5 })
    expect(lineFieldCounts({ ...fresh, decision: "not_needed" as const })).toEqual({ filled: 1, total: 1 })
  })

  it("need nothing once marked not needed", () => {
    const line = { ...oar("4"), decision: "not_needed" as const }
    expect(isReady(line)).toBe(true)
  })

  it("ask a repairable row to decide only when a unit exists", () => {
    expect(repair(true).decision).toBeNull()
    expect(lineIssues(repair(true))).toEqual(["decision"])
    expect(lineIssues({ ...repair(true), decision: "proceed_new" })).toEqual([
      "reason",
      "explanation",
    ])
    const none = repair(false)
    expect(none.decision).toBe("proceed_new")
    expect(isReady(none)).toBe(true)
  })

  it("keep a material that opens no session, with the backend's reason", () => {
    const row = lineFromPreview({ ...oarPreview(null), kind: "out_of_scope", reason: "A consumable." })
    expect(row).toMatchObject({ kind: "out_of_scope", reason: "A consumable." })
    expect(isReady(row)).toBe(true)
  })

  it("are not ready while their check is still running", () => {
    expect(lineIssues(pendingLine("1000000123", "1300", null))).toEqual(["check"])
  })

  it("refuse the same material at the same plant twice", () => {
    expect(isDuplicate([oar()], "0001000000123", "1300")).toBe(true)
    expect(isDuplicate([oar()], "1000000123", "1500")).toBe(false)
  })

  it("re-checked after a 409 keep what was typed and take the new figures", () => {
    const own: OarLine = { ...withChoice(withRequired(oar("4"), "6"), "own"), purpose: "Mill 3" }
    const rechecked = lineFromPreview(oarPreview("3"), own.key, own) as OarLine
    expect([rechecked.suggested, rechecked.required, rechecked.quantity, rechecked.purpose]).toEqual([3, "6", "6", "Mill 3"])
    expect(rechecked.changed).toBe(true)

    // A locked suggestion was the old figure: chosen again.
    const took = withChoice(withRequired(oar("4"), "6"), "suggested")
    const moved = lineFromPreview(oarPreview("3"), took.key, took) as OarLine
    expect([moved.choice, moved.quantity]).toEqual([null, ""])
  })

  it("take a draft saved before the required quantity existed as needing one", () => {
    const old = { ...oar("4"), quantity: "4" } as OarLine
    delete old.required
    delete old.choice
    expect(lineIssues(old)[0]).toBe("required quantity")
    expect(answersOf(old)).not.toHaveProperty("requiredQuantity")
  })
})

describe("what the suggestion saves", () => {
  const priced = (quantity: string | null, price: string | null = "250.5") =>
    lineFromPreview(
      oarPreview(quantity, {
        unitPrice: { price, currency: price ? "ZAR" : null, missing: price ? null : "price_not_staged", note: price ? null : "No price: not in the I07 price data for this plant" },
      })
    ) as OarLine

  it("is what was asked for less what was locked, at the plant's price", () => {
    expect(savingOf(withChoice(withRequired(priced("4"), "6"), "suggested"))).toEqual({ units: 2, value: 501, priceNote: null })
    expect(savingOf(withChoice(withRequired(priced("4"), "6"), "own"))?.units).toBe(0)
    expect(savingOf(withChoice(withRequired(priced("4"), "2"), "own"))?.units).toBe(0)
  })

  it("is nothing until a quantity is typed and locked", () => {
    expect(savingOf(priced("4"))).toBeNull()
    expect(savingOf(withRequired(priced("4"), "6"))).toBeNull()
  })

  it("counts no units when nothing could be suggested", () => {
    expect(savingOf(withRequired(priced(null), "3"))?.units).toBeNull()
  })

  it("is only the balance stock and open PO do not cover when stock covers the need, and nothing against a positive suggestion", () => {
    // 2 in stock: of the 5 asked, only 3 would have been bought (user review, Dec 2026).
    expect(savingOf(withChoice(withRequired(priced("0"), "5"), "suggested"))?.units).toBe(3)
    // Fully covered: no PR would be raised, so nothing is saved.
    expect(savingOf(withChoice(withRequired(priced("0"), "2"), "suggested"))?.units).toBe(0)
    expect(savingOf({ ...withRequired(priced("4"), "5"), decision: "not_needed" })?.units).toBe(0)
  })

  it("keeps the units and leaves the value out without a price", () => {
    const unpriced = savingOf(withChoice(withRequired(priced("4", null), "6"), "suggested"))
    expect(unpriced).toEqual({ units: 2, value: null, priceNote: "No price: not in the I07 price data for this plant" })
  })

  it("is shown beside the suggestion before anything is locked", () => {
    expect(suggestionSavingOf(priced("4"))).toBeNull()
    expect(suggestionSavingOf(withRequired(priced(null), "6"))).toBeNull()
    expect(suggestionSavingOf(withRequired(priced("4"), "6"))).toEqual({ units: 2, value: 501, priceNote: null })
    expect(suggestionSavingOf(withChoice(withRequired(priced("4"), "6"), "own"))?.units).toBe(2)
    expect(suggestionSavingOf(withRequired(priced("0"), "5"))?.units).toBe(3)
  })

  it("totals over the request", () => {
    const rows = [
      withChoice(withRequired(priced("4"), "6"), "suggested"),
      withChoice(withRequired(priced("4", null), "5"), "suggested"),
      withChoice(withRequired(priced("4"), "9"), "own"),
    ]
    expect(requestSaving(rows)).toEqual({ units: 3, value: 501, unpriced: 1 })
  })

  it("is sent with the lock", () => {
    const answers = answersOf(withChoice(withRequired(priced("4"), "6"), "suggested"))
    expect(answers).toMatchObject({ quantity: "4", requiredQuantity: "6", quantityChoice: "suggested", seenSuggestedQuantity: "4" })
    const declined = answersOf(withChoice(withRequired(priced("0"), "5"), "suggested"))
    expect(declined).toMatchObject({ decision: "not_needed", requiredQuantity: "5", quantityChoice: "suggested" })
  })
})

describe("what submit sends", () => {
  it("sends an OAR line's answers, a reason only when one is needed, and what was shown as suggested", () => {
    const line: OarLine = {
      ...withChoice(withRequired(oar("4"), "6"), "own"),
      windowStart: "2026-10-15",
      windowEnd: "2027-10-15",
      purpose: " Mill 3 ",
      justification: { reasonCategory: "OTHER", freeText: " two spares " },
    }
    expect(answersOf(line)).toEqual({
      materialId: "1000000123",
      plant: "1300",
      decision: "proceed",
      quantity: "6",
      windowStart: "2026-10-15",
      windowEnd: "2027-10-15",
      purpose: "Mill 3",
      reasonCategory: "OTHER",
      freeText: "two spares",
      seenSuggestedQuantity: "4",
      requiredQuantity: "6",
      quantityChoice: "own",
    })
    expect(answersOf(withChoice(line, "suggested")).reasonCategory).toBeNull()
  })

  it("sends a declined OAR line with nothing but the decision", () => {
    const answers = answersOf({ ...oar("4"), decision: "not_needed" })
    expect(answers).toMatchObject({ decision: "not_needed", quantity: null })
    expect(answers).not.toHaveProperty("department")
  })

  it("sends a repairable line's decision and reason", () => {
    const line: RepairableLine = {
      ...repair(true),
      decision: "proceed_new",
      justification: { reasonCategory: "URGENT_BREAKDOWN", freeText: "Down" },
    }
    expect(answersOf(line)).toEqual({
      materialId: "8000005632",
      plant: "1300",
      decision: "proceed_new",
      reasonCategory: "URGENT_BREAKDOWN",
      freeText: "Down",
    })
  })
})

describe("declaring the faulty unit with the request", () => {
  const declared = (overrides: Partial<RepairableLine["declaration"]> = {}): RepairableLine => ({
    ...repair(false),
    declaration: {
      open: true,
      quantity: "2",
      faultCategory: "Mechanical",
      recommendation: "REPAIRABLE",
      ...overrides,
    },
  })

  it("is closed by default and sends nothing", () => {
    const line = repair(false)
    expect(line.declaration.open).toBe(false)
    expect(isReady(line)).toBe(true)
    expect(answersOf(line)).not.toHaveProperty("declaration")
  })

  it("treats a line from an older saved draft, with no declaration, as none made", () => {
    const { declaration: _dropped, ...rest } = repair(false)
    const old = rest as unknown as RepairableLine
    expect(lineIssues(old)).toEqual([])
    expect(answersOf(old)).not.toHaveProperty("declaration")
  })

  it("asks for every required field once opened", () => {
    const line = repair(false)
    expect(lineIssues({ ...line, declaration: { ...line.declaration, open: true, quantity: "0" } })).toEqual([
      "declared quantity",
      "fault category",
      "recommendation",
    ])
    expect(isReady(declared())).toBe(true)
  })

  it("sends three fields and no name: the requester is the declarer (3-Nov-2026)", () => {
    expect(answersOf(declared()).declaration).toEqual({
      quantity: 2,
      faultCategory: "Mechanical",
      recommendation: "REPAIRABLE",
    })
  })

  it("does not send the fields a draft saved before 3-Nov-2026 still holds", () => {
    const line = declared()
    const old = {
      ...line,
      declaration: { ...line.declaration, conditionDescription: "Seized", attestorName: "A. Planner", evidenceReference: "" },
    }
    expect(isReady(old)).toBe(true)
    expect(answersOf(old).declaration).toEqual({ quantity: 2, faultCategory: "Mechanical", recommendation: "REPAIRABLE" })
  })

  it("keeps what was chosen when closed and opened again", () => {
    const chosen = declared().declaration
    const closed = withDeclarationOpen(chosen, false)
    expect(closed).toEqual({ ...chosen, open: false })
    expect(answersOf({ ...declared(), declaration: closed })).not.toHaveProperty("declaration")
    expect(withDeclarationOpen(closed, true)).toEqual(chosen)
  })

  it("survives a re-check of the row", () => {
    const typed = declared()
    const rechecked = lineFromPreview(repairPreview(false), typed.key, typed) as RepairableLine
    expect(rechecked.declaration).toEqual(typed.declaration)
  })
})

describe("submit's refusals", () => {
  it("names the refused line from a 422", () => {
    const error = new ApiError("422", 422, undefined, "A reason is needed", { message: "A reason is needed", line: 2 })
    expect(refusedDetail(error)).toEqual({ message: "A reason is needed", line: 2 })
    expect(conflictDetail(error)).toBeNull()
  })

  it("lists the moved suggestions from a 409", () => {
    const changed = [{ materialId: "1000000123", seenSuggestedQuantity: "4", suggestedQuantity: "3" }]
    const error = new ApiError("409", 409, undefined, "moved", { message: "moved", changed })
    expect(conflictDetail(error)?.changed).toEqual(changed)
  })

  it("tells 'not switched on' apart from a missing request", () => {
    expect(isNotEnabled(new ApiError("404", 404, undefined, "Not Found"))).toBe(true)
    expect(isNotEnabled(new ApiError("404", 404, undefined, "No request R123."))).toBe(false)
  })
})

// --- a recorded request ------------------------------------------------------------

function sampleRequest(): ApiRequest {
  const id = "R7K2M4P8QX"
  const line = (lineNo: number, overrides: Partial<ApiRequest["lines"][number]>): ApiRequest["lines"][number] => ({
    lineNo,
    reference: lineReference(id, lineNo),
    sessionId: `S${lineNo}`,
    flow: "i13",
    outcome: "COMPLETED",
    materialId: "1000000123",
    materialDescription: null,
    plant: "1300",
    department: "10100",
    decision: "proceed",
    plannedQuantity: "4.000",
    suggestedQuantity: "4.000",
    acceptedQuantity: "4.000",
    windowStart: "2026-10-15",
    windowEnd: "2027-06-15",
    purpose: "Mill 3",
    justification: null,
    linkedReservations: [],
    ...overrides,
  })
  return {
    requestId: id,
    plant: "1300",
    requestedFor: "J Miller",
    requester: "op",
    origin: "PLATFORM",
    issuedAt: "2026-10-15T08:00:00Z",
    department: null,
    departments: ["10100", "10300"],
    lines: [
      line(1, {}),
      line(2, {
        flow: "i08",
        materialId: "8000005632",
        department: "10300",
        decision: "proceed_new",
        plannedQuantity: null,
        suggestedQuantity: null,
        acceptedQuantity: null,
        justification: { kind: "NEW_ACQUISITION", reasonCategory: "URGENT_BREAKDOWN", freeText: "Down" },
      }),
      line(3, { flow: "i08", materialId: "8000006120", decision: "use_existing", plannedQuantity: null }),
    ],
    skipped: [{ materialId: "3000001122", plant: "1300", kind: "out_of_scope", reason: "Consumable" }],
    replayed: false,
  }
}

describe("a recorded request", () => {
  it("says what each line decided", () => {
    const [oarLine, pump, motor] = sampleRequest().lines
    expect(outcomeSentence(oarLine)).toBe("Procure 4: the suggested quantity.")
    expect(outcomeSentence(pump)).toMatch(/justified/)
    expect(outcomeSentence(motor)).toMatch(/existing unit/)
    expect(isDeclined(motor)).toBe(true)
    expect(departmentsOf(sampleRequest())).toEqual(["10100", "10300"])
  })

  it("waits for a reservation only on lines that will be reserved and are not linked", () => {
    const request = sampleRequest()
    expect(awaitingReservation(request).map((l) => l.lineNo)).toEqual([1, 2])
    request.lines[0].linkedReservations = [
      {
        reservationNumber: "12345678",
        reservationItem: "0001",
        material: request.lines[0].materialId,
        plant: "1300",
        source: "SGTXT",
        sgtxt: request.requestId,
        firstSeenAt: "2026-10-15T09:00:00Z",
        note: null,
      },
    ]
    expect(awaitingReservation(request).map((l) => l.lineNo)).toEqual([2])
  })
})

describe("department names", () => {
  it("shows the code with its name, or the code alone when the list has none", () => {
    expect(departmentText("10100", "FINANCE-COMMERCIAL DEPARTMENT")).toBe("10100 · FINANCE-COMMERCIAL DEPARTMENT")
    expect(departmentText("10107", null)).toBe("10107")
    expect(departmentText("10107")).toBe("10107")
  })

  it("labels a request by its one department, named", () => {
    expect(
      departmentLabel({ department: "10100", departmentName: "FINANCE-COMMERCIAL DEPARTMENT", departments: ["10100"] })
    ).toBe("10100 · FINANCE-COMMERCIAL DEPARTMENT")
    // Before 21 Oct a request's lines could name several: codes only.
    expect(departmentLabel({ department: null, departments: ["10100", "10300"] })).toBe("10100, 10300")
    expect(departmentLabel({ department: null, departments: [] })).toBe("—")
  })

  it("finds a department by the start of its code or anywhere in its name", () => {
    const finance = { code: "10100", name: "FINANCE-COMMERCIAL DEPARTMENT", plants: ["1300"], primary: true }
    const unnamed = { code: "10107", name: null, plants: ["1300"], primary: true }
    expect(matchesDepartment(finance, "101")).toBe(true)
    expect(matchesDepartment(finance, "commercial")).toBe(true)
    expect(matchesDepartment(finance, "100")).toBe(false)
    expect(matchesDepartment(unnamed, "1010")).toBe(true)
    expect(matchesDepartment(unnamed, "finance")).toBe(false)
  })
})

describe("the usage window's dates", () => {
  it("say so when the end is before the start, and only then", () => {
    expect(windowError("2026-12-01", "2026-11-01")).toBe("End date is before the start date.")
    expect(windowError("2026-11-01", "2026-11-01")).toBeNull()
    expect(windowError("2026-11-01", "2026-12-01")).toBeNull()
    expect(windowError("", "2026-11-01")).toBeNull()
    expect(windowError("2026-11-01", "")).toBeNull()
  })

  it("keep the row from being ready, with a short status", () => {
    const row = { ...withChoice(withRequired(oar("4"), "4"), "suggested"), windowStart: "2026-12-01", windowEnd: "2026-11-01", purpose: "Mill 3" }
    expect(lineIssues(row)).toEqual(["window fixed"])
    expect(isReady(row)).toBe(false)
    expect(isReady({ ...row, windowEnd: "2026-12-31" })).toBe(true)
  })
})

describe("purchasing impact (user review, Dec 2026)", () => {
  const line = (suggested: string | null, facts: Record<string, unknown>, price: string | null = "66.15") =>
    lineFromPreview(
      oarPreview(suggested, {
        facts: { averageMonthlyConsumption: "2250", consumptionCount12m: 6, ...facts },
        unitPrice: { price, currency: price ? "ZAR" : null, missing: null, note: null },
      })
    ) as OarLine

  it("raises no PR when stock and open PO cover the request", () => {
    const impact = purchaseImpactOf(withRequired(line("0", { stockOnHand: "23000", openPoQuantity: "50150" }), "30000"))
    expect(impact).toMatchObject({ required: 30000, held: 73150, balance: 0, balanceValue: 0 })
    expect(impact?.coverMonths).toBeCloseTo(32.51, 2)
  })

  it("prices only the balance left after stock and open PO", () => {
    const impact = purchaseImpactOf(withRequired(line("0", { stockOnHand: "23000", openPoQuantity: "50150" }), "100000"))
    expect(impact).toMatchObject({ balance: 26850, requiredValue: 6615000 })
    expect(impact?.balanceValue).toBeCloseTo(1776127.5, 2)
  })

  it("is nothing until a quantity is typed", () => {
    expect(purchaseImpactOf(line("0", { stockOnHand: "5", openPoQuantity: "0" }))).toBeNull()
  })

  it("cautions when stock is there, a PR would still be raised, and nothing was suggested", () => {
    const noHistory = withRequired(line(null, { stockOnHand: "4000", openPoQuantity: "0" }), "8000")
    expect(needsStockCaution(noHistory, purchaseImpactOf(noHistory))).toBe(true)
    const covered = withRequired(line("0", { stockOnHand: "23000", openPoQuantity: "50150" }), "100000")
    expect(needsStockCaution(covered, purchaseImpactOf(covered))).toBe(true)
  })

  it("does not caution with nothing in stock, nothing to buy, or a positive suggestion", () => {
    const empty = withRequired(line(null, { stockOnHand: "0", openPoQuantity: "0" }), "3")
    expect(needsStockCaution(empty, purchaseImpactOf(empty))).toBe(false)
    const within = withRequired(line(null, { stockOnHand: "4000", openPoQuantity: "0" }), "4000")
    expect(needsStockCaution(within, purchaseImpactOf(within))).toBe(false)
    const backed = withRequired(line("4", { stockOnHand: "5", openPoQuantity: "0" }), "25")
    expect(needsStockCaution(backed, purchaseImpactOf(backed))).toBe(false)
  })

  it("leaves the rand out without a price", () => {
    const impact = purchaseImpactOf(withRequired(line(null, { stockOnHand: "1", openPoQuantity: "0" }, null), "3"))
    expect(impact).toMatchObject({ balance: 2, balanceValue: null, requiredValue: null })
  })
})

describe("reserve the whole quantity (I13_QTY_RESERVE_GROSS, user review Dec 2026)", () => {
  const gross = (suggested: string | null, facts: Record<string, unknown>, on = true) =>
    lineFromPreview(
      oarPreview(suggested, {
        facts: { averageMonthlyConsumption: "0.75", consumptionCount12m: 5, ...facts },
        unitPrice: { price: "113.04", currency: "ZAR", missing: null, note: null },
        reserveGross: on,
      })
    ) as OarLine

  it("locks stock + what to buy: 5 + 4 = 9", () => {
    const row = withChoice(withRequired(gross("4", { stockOnHand: "5", openPoQuantity: "0" }), "25"), "suggested")
    expect([reserveOf(row), targetOf(row), row.quantity]).toEqual([9, 9, "9"])
    // Your 25 would buy 20; the 9 buys 4: 16 saved.
    expect(savingOf(row)?.units).toBe(16)
    expect(oarNeedsJustification(row)).toBe(false)
  })

  it("with nothing to buy, reserves the need from stock, or what stock covers of it", () => {
    const covered = withChoice(
      withRequired(gross("0", { stockOnHand: "23000", openPoQuantity: "50150" }), "30000"),
      "suggested"
    )
    expect([covered.quantity, covered.decision, savingOf(covered)?.units]).toEqual(["30000", "proceed", 0])
    const over = withChoice(
      withRequired(gross("0", { stockOnHand: "23000", openPoQuantity: "50150" }), "100000"),
      "suggested"
    )
    expect([over.quantity, savingOf(over)?.units]).toEqual(["73150", 26850])
  })

  it("asks a reason for your own number above the reservation, not for one equal to it", () => {
    const above = withChoice(withRequired(gross("4", { stockOnHand: "5", openPoQuantity: "0" }), "25"), "own")
    expect(oarNeedsJustification(above)).toBe(true)
    const equal = withChoice(withRequired(gross("4", { stockOnHand: "5", openPoQuantity: "0" }), "9"), "own")
    expect(oarNeedsJustification(equal)).toBe(false)
  })

  it("is the quantity to buy, as before, with the flag off", () => {
    const row = withChoice(withRequired(gross("4", { stockOnHand: "5", openPoQuantity: "0" }, false), "25"), "suggested")
    expect([targetOf(row), row.quantity]).toEqual([4, "4"])
  })
})

describe("usual use and high value (user review, Dec 2026)", () => {
  const row = (facts: Record<string, unknown>, extra: Partial<ApiPreviewLine> = {}) =>
    lineFromPreview(
      oarPreview(null, {
        facts: { stockOnHand: "5", openPoQuantity: "0", averageMonthlyConsumption: "0.75", consumptionCount12m: 5, ...facts },
        unitPrice: { price: "100000", currency: "ZAR", missing: null, note: null },
        ...extra,
      })
    ) as OarLine

  it("says how many times the window's usual use the need is", () => {
    const line = { ...withRequired(row({}), "25"), windowStart: "2027-04-16", windowEnd: "2027-09-23" }
    const usual = usualUseOf(line)
    expect(usual?.months).toBeGreaterThan(0)
    expect(usual!.times).toBeGreaterThan(2)
    expect(usualUseOf(withRequired(row({}), "25"))).toBeNull() // no window yet
  })

  it("warns on a high-value line only once the backend sends a rule", () => {
    expect(isHighValue(withRequired(row({}), "25"))).toBe(false)
    const rule = { highValue: { minValue: "500000", minQuantity: 10 } }
    expect(isHighValue(withRequired(row({}, rule), "25"))).toBe(true) // R 2.5m, 25 >= 10
    expect(isHighValue(withRequired(row({}, rule), "4"))).toBe(false) // R 400k, under the value
    expect(isHighValue(withRequired(row({}, { highValue: { minValue: "500000", minQuantity: null } }), "8"))).toBe(false) // under a year's use (9)
    expect(isHighValue(withRequired(row({}, { highValue: { minValue: "500000", minQuantity: null } }), "10"))).toBe(true)
  })
})
