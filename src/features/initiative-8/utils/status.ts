import type {
  AgingBucket,
  DeclarationStatus,
  OverdueStatus,
  RepairChain,
  RepairStatus,
} from "@/features/initiative-8/types/repair"

type Tone = "default" | "success" | "warning" | "danger"

export const DECLARATION_STATUS_TONE: Record<DeclarationStatus, Tone> = {
  Required: "warning",
  Completed: "success",
  Flagged: "danger",
  Historical: "default",
}

/** The declaration statuses, in the order the filters offer them. */
export const DECLARATION_STATUSES: readonly DeclarationStatus[] = [
  "Required",
  "Completed",
  "Flagged",
  "Historical",
]

/** The lifecycle order, for sorting status options that come from the data. */
export const REPAIR_STATUS_ORDER: readonly RepairStatus[] = [
  "PR Raised",
  "PO Issued",
  "At Vendor",
  "Received",
  "Closed",
]

/** What the register's due-date filter offers. No RECEIVED: every line the
 *  register serves is open in SAP, so it could only ever find nothing.
 *  NOT_ORDERED finds the repair PRs with no PO yet; on a backend that does
 *  not serve them it finds nothing, the same as any filter with no match. */
export const OVERDUE_STATUSES: readonly OverdueStatus[] = [
  "OVERDUE",
  "ON_TIME",
  "NO_DUE_DATE",
  "NOT_ORDERED",
]

export const OVERDUE_STATUS_LABEL: Record<OverdueStatus, string> = {
  OVERDUE: "Overdue",
  ON_TIME: "On time",
  NO_DUE_DATE: "No due date",
  RECEIVED: "Received",
  NOT_ORDERED: "No PO yet",
}

/**
 * NO_DUE_DATE is a warning, not a neutral: nobody agreed a return date, and
 * those are exactly the lines nobody is chasing. NOT_ORDERED is muted: with
 * no PO there is no date anybody could have agreed, so it is not a finding.
 */
export const OVERDUE_STATUS_TONE: Record<OverdueStatus, Tone> = {
  OVERDUE: "danger",
  ON_TIME: "default",
  NO_DUE_DATE: "warning",
  RECEIVED: "success",
  NOT_ORDERED: "default",
}

/**
 * Is this register row a repair requested on a PR with no PO yet?
 *
 * Fails closed: a row the backend marked `PR`, OR any row with no PO
 * reference, counts as one -- so a screen that must not offer a PO-only action
 * (declare, chase the vendor) never offers it on a row it cannot place on a
 * PO. On an older backend every row has a PO, so nothing changes there.
 */
export function isPrOnly(chain: Pick<RepairChain, "lineKind" | "repairPO">): boolean {
  return chain.lineKind === "PR" || chain.repairPO === undefined
}

/* The lead-time verdict was removed on 11-Dec-2026 (user). `LeadTimeVerdict`,
   its label and tone maps, `isBeyondLeadTime` and `hasNoLeadTime` lived here
   and were read by nothing but the Excel export: it never reached a screen.
   See the note at the top of the backend's aging.py for why it went -- the
   short version is that it was a second kind of late with no promise behind
   it, and 1,718 of the 1,858 lines it flagged had nothing on order. */

/**
 * ZMM065 criticality -> tone. Keyed by string, not a closed union: the ratings
 * are the backend's vocabulary, and an unrecognised one falls back to
 * "default" rather than failing a lookup.
 */
export const CRITICALITY_TONE: Record<string, Tone> = {
  CRITICAL: "danger",
  IMPACT: "warning",
  INSURANCE: "warning",
  NORMAL: "default",
  OBSOLETE: "default",
}

/** Filter/CSV label for a line with no criticality rating on record. */
export const NO_CRITICALITY = "Not recorded"

/**
 * The bands rendered before either side could read them from configuration.
 *
 * Used as the fallback in `scenario` mode (no backend to ask) and if a live
 * snapshot fetch fails — never as the source of truth when live data is
 * available. See `GET /api/i8/snapshot`'s `rules.agingBands`.
 */
export const DEFAULT_AGING_BUCKETS: AgingBucket[] = ["0-15", "16-30", "31-45", "46-60", "60+"]

/**
 * Verdict -> tone for the coding-candidates screen.
 *
 * Not a `Record<Verdict, Tone>` over a closed union: the verdict vocabulary
 * (`MISCODED_REPAIRABLE`, `REPAIR_SERVICE`, `CONSUMABLE_FOR_REPAIR`,
 * `UNCLEAR`, `UNSCREENED`) is an implementation decision on the backend, not
 * an FRS-specified set — see `app/initiatives/i8/coding_candidates.py`. An
 * unrecognised verdict falls back to `"default"` rather than a type error.
 */
export const CODING_VERDICT_TONE: Record<string, Tone> = {
  MISCODED_REPAIRABLE: "danger",
  UNCLEAR: "warning",
  REPAIR_SERVICE: "success",
  CONSUMABLE_FOR_REPAIR: "success",
  UNSCREENED: "default",
}

/**
 * Confidence -> tone, for the same screen. Independent of verdict tone: this
 * says how much to trust the row, not what the row found. Empty
 * (unscreened) falls back to "default".
 */
export const CODING_CONFIDENCE_TONE: Record<string, Tone> = {
  high: "success",
  medium: "warning",
  low: "danger",
}

/** Placeholder for a value the source data does not carry. */
export const UNKNOWN = "—"

/**
 * Is this repair late?
 *
 * The one place that question is answered, because there are two ways to get
 * it wrong and both are silent.
 *
 * The first: `chain.daysRemainingInRepair < 0`. That field is optional now,
 * and `undefined < 0` evaluates to `false` — so a line with no agreed return
 * date reads as comfortably on time. Those are exactly the lines nobody is
 * chasing, and there are 63 of them in the July extract.
 *
 * The second: treating a closed repair as overdue because its date has passed.
 * It came back; the date no longer matters.
 *
 * `overdueStatus` from the backend is authoritative when present. The fallback
 * keeps the scenario fixtures working, which still carry a date on every row.
 */
export function isRepairOverdue(chain: RepairChain): boolean {
  if (chain.overdueStatus) return chain.overdueStatus === "OVERDUE"
  if (chain.repairStatus === "Closed" || chain.receivedAt) return false
  return chain.daysRemainingInRepair !== undefined && chain.daysRemainingInRepair < 0
}

/** True when no return date was ever agreed — its own state, not "on time". */
export function hasNoDueDate(chain: RepairChain): boolean {
  if (chain.overdueStatus) return chain.overdueStatus === "NO_DUE_DATE"
  return chain.expectedReturn === undefined
}

/**
 * The line's overdue status for a badge or a filter. The backend's answer when
 * it sent one; otherwise derived through the same helpers as above, received
 * first, so a unit that came back is never shown as late.
 */
export function overdueStatusOf(chain: RepairChain): OverdueStatus {
  if (chain.overdueStatus) return chain.overdueStatus
  if (chain.repairStatus === "Closed" || chain.receivedAt) return "RECEIVED"
  if (isRepairOverdue(chain)) return "OVERDUE"
  return hasNoDueDate(chain) ? "NO_DUE_DATE" : "ON_TIME"
}

/**
 * Still out: the unit has not come back. Every line the register serves is --
 * it lists only lines SAP still has open. Not `repairStatus !== "Closed"`: a
 * line can read "Received" without being closed, and it is back all the same.
 */
export function isOpenRepair(chain: RepairChain): boolean {
  return overdueStatusOf(chain) !== "RECEIVED"
}

/**
 * "7 days remaining", "12 days overdue", or an explanation of why neither.
 *
 * An explicit day count wins over everything else. Checking `hasNoDueDate`
 * first looks tidier and is wrong: a caller holding a real number would be
 * told no date was agreed, purely because it had not also passed the formatted
 * date alongside it.
 */
export function formatDaysRemaining(chain: RepairChain): string {
  const days = chain.daysRemainingInRepair
  if (days !== undefined) {
    return days >= 0 ? `${days} days remaining` : `${Math.abs(days)} days overdue`
  }
  if (hasNoDueDate(chain)) return "No return date agreed"
  return UNKNOWN
}

/**
 * The bucket a line with no vendor at all falls into.
 *
 * Exported so a caller can TEST for the group rather than retyping the string:
 * the overview only explains the group when one is actually on screen, and a
 * second copy of this literal would quietly stop matching.
 */
export const UNKNOWN_VENDOR = "Unknown vendor"

/** The vendor to show: its name when known, else its code, else a placeholder. */
export function vendorLabel(chain: RepairChain): string {
  return chain.vendorName ?? chain.vendor ?? UNKNOWN_VENDOR
}

/** A number for display, or a placeholder when the source does not carry one. */
export function orUnknown(value: number | string | undefined): string {
  return value === undefined ? UNKNOWN : String(value)
}
