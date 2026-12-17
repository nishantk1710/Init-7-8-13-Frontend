/**
 * A request line's SAP HOD approval, in words (backend: `app/assistant/rr_approval.py`).
 *
 * After submitting, the requester raises a reservation request (RR10…) in SAP with
 * the request reference in its header text. SAP runs the value-based HOD chain on
 * each item -- up to R 50,000 HOD 1, up to R 200,000 HOD 1 + 2, above that HOD 1 + 2 + 3
 * -- and creates the reservation after the last level. Everything happens in SAP;
 * this only reads it back, up to an hour behind.
 *
 * The approvers shown for a pending level are the ones SAP's approval matrix lists
 * for the department. SAP does not always route to them, so they are "listed in
 * SAP", never "waiting on".
 */

import type { ApiApprovalLevelState, ApiApprovalStatus, ApiLineApproval } from "@/lib/api/assistant"
import { formatDay } from "@/lib/assistant/trace-format"
import { formatZAR } from "@/lib/utils"

/** The same tones as the request screens' `Chip`. */
export type ApprovalTone = "ready" | "todo" | "muted" | "warn" | "bad"

export const APPROVAL_STATUS_LABEL: Record<ApiApprovalStatus, string> = {
  not_raised: "Not raised in SAP",
  pending: "Pending HOD approval",
  rejected: "Rejected in SAP",
  approved: "Approved, awaiting reservation",
  reserved: "Reserved in SAP",
  cancelled: "Cancelled in SAP",
}

export const APPROVAL_TONE: Record<ApiApprovalStatus, ApprovalTone> = {
  not_raised: "muted",
  pending: "todo",
  rejected: "bad",
  approved: "ready",
  reserved: "ready",
  cancelled: "muted",
}

/** The request list's filter, in the order shown. `null` is everything. */
export const APPROVAL_FILTERS: { value: ApiApprovalStatus | null; label: string }[] = [
  { value: null, label: "All" },
  { value: "pending", label: "Pending HOD" },
  { value: "rejected", label: "Rejected" },
  { value: "approved", label: "Approved" },
  { value: "reserved", label: "Reserved" },
  { value: "not_raised", label: "Not raised in SAP" },
]

const LEVEL_STATE_LABEL: Record<ApiApprovalLevelState, string> = {
  approved: "Approved",
  rejected: "Rejected",
  pending: "Waiting",
  waiting: "Next",
  skipped: "Skipped in SAP",
  not_required: "Not required",
}

export function hodLabel(level: number | null): string {
  return level ? `HOD ${level}` : "HOD"
}

function person(byName: string | null, by: string | null): string {
  return byName?.trim() || by?.trim() || "someone"
}

/** One sentence: where the line stands now. */
export function approvalHeadline(a: ApiLineApproval): string {
  switch (a.status) {
    case "pending":
      return `Waiting on ${hodLabel(a.currentLevel)} of ${a.levelsNeeded}`
    case "rejected": {
      const at = a.levels.find((l) => l.state === "rejected")
      const who = at ? ` by ${person(at.byName, at.by)}` : ""
      const when = at?.on ? ` on ${formatDay(at.on)}` : ""
      return `Rejected at ${hodLabel(a.currentLevel)}${who}${when}`
    }
    case "approved":
      return "Approved at every level, waiting for SAP to create the reservation"
    case "reserved":
      return a.reservationNumber ? `Approved, reservation ${a.reservationNumber} created` : "Approved, reservation created"
    case "cancelled":
      return "Deleted from the SAP reservation request"
    case "not_raised":
      return "Not raised in SAP yet"
  }
}

/** "3 days, since 4 Nov 2026" ("since 4 Nov 2026" on the day) -- only while a level is pending. */
export function pendingText(a: ApiLineApproval): string | null {
  if (a.status !== "pending" || !a.pendingSince) return null
  const since = formatDay(a.pendingSince)
  const days = a.pendingDays ?? 0
  if (days <= 0) return `since ${since}`
  return `${days} day${days === 1 ? "" : "s"}, since ${since}`
}

/** Who SAP's matrix lists for the pending level -- listed, not certain. */
export function approversText(a: ApiLineApproval): string | null {
  if (a.status !== "pending") return null
  if (a.approvers.length === 0) return `No ${hodLabel(a.currentLevel)} is listed in SAP for department ${a.departmentCode ?? "—"}`
  return `Listed in SAP for ${hodLabel(a.currentLevel)}: ${a.approvers.map((p) => person(p.name, p.userId)).join(", ")}`
}

/** "R 65,794": SAP's line value, which decides the levels. */
export function lineValueText(a: ApiLineApproval): string | null {
  if (a.itemValue === null) return null
  const value = Number(a.itemValue)
  return Number.isFinite(value) ? formatZAR(value) : a.itemValue
}

export type LevelView = {
  level: number
  label: string
  state: ApiApprovalLevelState
  stateLabel: string
  /** "Thandi Hod", or the SAP user when SAP's user list has no name; null before anyone acted. */
  who: string | null
  on: string | null
}

/** The steps to draw: every level SAP needed or touched; the not-required ones are left out. */
export function levelViews(a: ApiLineApproval): LevelView[] {
  return a.levels
    .filter((l) => l.state !== "not_required")
    .map((l) => ({
      level: l.level,
      label: hodLabel(l.level),
      state: l.state,
      stateLabel: LEVEL_STATE_LABEL[l.state],
      who: l.by ? person(l.byName, l.by) : null,
      on: l.on ? formatDay(l.on) : null,
    }))
}

/** "RR10235775 · item 20 · R 65,794 · needs HOD 1 and 2" */
export function sapRequestText(a: ApiLineApproval): string {
  const levels = Array.from({ length: a.levelsNeeded }, (_, i) => i + 1)
  const needs =
    levels.length <= 1 ? "needs HOD 1" : `needs HOD ${levels.slice(0, -1).join(", ")} and ${levels[levels.length - 1]}`
  return [a.rrNumber, `item ${a.rrItem}`, lineValueText(a), needs].filter(Boolean).join(" · ")
}
