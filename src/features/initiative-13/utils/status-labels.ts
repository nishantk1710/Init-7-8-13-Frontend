// Display labels and tones for the backend's I13 enums, in one place.
//
// The dashboard used to carry its own copies of these, and they had drifted
// from the other screens ("Aligned" here, "On plan" on WATCH; CONFIRMED amber
// here, green on the Exceptions board). Labels only -- no value is
// reclassified here.

import type {
  AcquiredVsPlanStatus,
  ActExceptionStatus,
  ActExceptionType,
  PlanVsIssuedSource,
  PlanVsIssuedStatus,
} from "@/lib/api/i13"

export type Tone = "neutral" | "info" | "success" | "warning" | "danger"

export const AGING_BAND_ORDER = ["FAST", "SLOW", "NON_MOVING"] as const

export const AGING_BAND_LABEL: Record<string, string> = {
  FAST: "Fast-moving",
  SLOW: "Slow-moving",
  NON_MOVING: "Non-moving",
}

export const AGING_BAND_TONE: Record<string, Tone> = {
  FAST: "success",
  SLOW: "warning",
  NON_MOVING: "danger",
}

export const PLAN_STATUS_ORDER: AcquiredVsPlanStatus[] = [
  "ON_PLAN",
  "BELOW_PLAN",
  "ABOVE_PLAN",
  "NO_RESERVATION",
  "NO_PLAN",
]

export const PLAN_STATUS_LABEL: Record<AcquiredVsPlanStatus, string> = {
  ON_PLAN: "On plan",
  BELOW_PLAN: "Below plan",
  ABOVE_PLAN: "Above plan",
  NO_RESERVATION: "Awaiting reservation",
  NO_PLAN: "Non-AI",
}

export const PLAN_STATUS_TONE: Record<AcquiredVsPlanStatus, Tone> = {
  ON_PLAN: "success",
  BELOW_PLAN: "warning",
  ABOVE_PLAN: "danger",
  NO_RESERVATION: "info",
  NO_PLAN: "neutral",
}

// The Acquired vs required tab's rows: one rule for both sources -- issued
// (used) against required (asked for: a plan's quantity, a reservation's reserved one).
export const PLAN_VS_ISSUED_SOURCE_LABEL: Record<PlanVsIssuedSource, string> = {
  ASSISTANT: "Via assistant",
  SAP: "Direct from SAP",
}

export const PLAN_VS_ISSUED_STATUS_ORDER: PlanVsIssuedStatus[] = [
  "NO_RESERVATION",
  "NOT_ISSUED",
  "PARTIALLY_ISSUED",
  "FULLY_ISSUED",
]

export const PLAN_VS_ISSUED_STATUS_LABEL: Record<PlanVsIssuedStatus, string> = {
  NO_RESERVATION: "Awaiting reservation",
  NOT_ISSUED: "Not issued",
  PARTIALLY_ISSUED: "Partially issued",
  FULLY_ISSUED: "Fully issued",
}

export const PLAN_VS_ISSUED_STATUS_TONE: Record<PlanVsIssuedStatus, Tone> = {
  NO_RESERVATION: "info",
  NOT_ISSUED: "neutral",
  PARTIALLY_ISSUED: "warning",
  FULLY_ISSUED: "success",
}

export const EXCEPTION_STATUS_ORDER: ActExceptionStatus[] = [
  "OPEN",
  "AWAITING_REQUESTER",
  "ESCALATED",
  "CONFIRMED",
  "RESOLVED",
]

export const EXCEPTION_STATUS_LABEL: Record<ActExceptionStatus, string> = {
  OPEN: "Requester not identified",
  AWAITING_REQUESTER: "Assigned to requester",
  ESCALATED: "Escalated to HOD",
  CONFIRMED: "Reason given",
  RESOLVED: "Closed",
}

/** One-line explanation of each status, for tooltips. */
export const EXCEPTION_STATUS_HINT: Record<ActExceptionStatus, string> = {
  OPEN: "No owner could be identified and the plant has no HOD to send it to, so nobody is assigned yet",
  AWAITING_REQUESTER:
    "An owner was identified (whoever created the reservation in SAP, else the assistant's requester, else the SAP goods recipient) and we are waiting for their reason",
  ESCALATED:
    "With the plant's HOD: no reason was given within 5 days, or nobody in SAP could be asked; routing stays pending until an HOD is set up for the plant",
  CONFIRMED: "The requester gave a reason",
  RESOLVED: "Closed: the condition that raised it no longer holds",
}

export const EXCEPTION_STATUS_TONE: Record<ActExceptionStatus, Tone> = {
  OPEN: "neutral",
  AWAITING_REQUESTER: "warning",
  ESCALATED: "danger",
  CONFIRMED: "success",
  RESOLVED: "success",
}

export const EXCEPTION_TYPE_LABEL: Record<ActExceptionType, string> = {
  PLAN_BREACH: "Planned Overdue",
  NO_PLAN: "Non-AI",
  NO_PLAN_GRNI: "Non-AI + 30-day not issued (retired)",
  QUANTITY_OVERRIDE: "Quantity Overridden",
  NOT_ISSUED_30_DAYS: "Not issued 30 days",
}

/** One-line explanation of each exception type, for tooltips. */
export const EXCEPTION_TYPE_HINT: Record<ActExceptionType, string> = {
  PLAN_BREACH:
    "A plan's reservation exists but nothing was issued on it by the end of the planned usage window. The requester is reminded every 3 days; after 14 days it goes to the HOD",
  NO_PLAN: "No consumption plan from the assistant is linked to this reservation",
  NO_PLAN_GRNI:
    "Retired on 5 Nov 2026: a Non-AI reservation whose material had stock received 30+ days ago and not issued",
  QUANTITY_OVERRIDE:
    "The requester kept a quantity above the assistant's suggestion, and the reservation carrying the request ID is in SAP. Not raised before the reservation exists",
  NOT_ISSUED_30_DAYS:
    "An assistant request line's reservation with nothing issued 30 days after its goods were received for it, or after its planned use started (never counted from before the reservation was made)",
}

/** `StatusBadge` has no neutral/info tone of its own. */
export function badgeTone(tone: Tone): "default" | "success" | "warning" | "danger" {
  return tone === "neutral" || tone === "info" ? "default" : tone
}

/**
 * Counts per key in a fixed display order, then any key the backend sent that
 * the order does not know, so a new enum value shows up rather than vanishing.
 */
export function orderedCounts<T>(
  rows: T[],
  keyFn: (row: T) => string,
  order: readonly string[]
): { key: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const row of rows) {
    const key = keyFn(row)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const extra = [...counts.keys()].filter((k) => !order.includes(k))
  return [...order, ...extra].map((key) => ({ key, count: counts.get(key) ?? 0 }))
}

/**
 * A captured plan's status in the Acquired vs required words: not, partially or
 * fully issued against the required quantity (the backend's on / below / above
 * plan, read with what was issued), or its own words when there is nothing to
 * issue against yet. Shared by the Captured plans table and its export.
 */
export function planIssuedStatus(
  status: AcquiredVsPlanStatus,
  issuedQuantity: string | number | null | undefined
): { label: string; tone: Tone } {
  if (status === "NO_RESERVATION" || status === "NO_PLAN") {
    return { label: PLAN_STATUS_LABEL[status], tone: PLAN_STATUS_TONE[status] }
  }
  const key: PlanVsIssuedStatus =
    Number(issuedQuantity ?? 0) <= 0 ? "NOT_ISSUED" : status === "BELOW_PLAN" ? "PARTIALLY_ISSUED" : "FULLY_ISSUED"
  return { label: PLAN_VS_ISSUED_STATUS_LABEL[key], tone: PLAN_VS_ISSUED_STATUS_TONE[key] }
}
