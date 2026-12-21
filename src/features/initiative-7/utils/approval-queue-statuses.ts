// The backend statuses the approval queues (Action Center, the Pipeline's submitted rows) read.
//
// A list on purpose, not a rule: a status is in a queue only when it is named here. NOT_EVALUABLE and READY_FOR_REVIEW
// are not (nothing has been submitted), and neither is DOWNGRADE_RECOMMENDED -- a criticality review answered "Normal"
// is closed, not decided by approvers, so it never appears in a queue or an Action Center tab.

/** Everything that has left READY_FOR_REVIEW and entered (or finished) the approval chain. Matches mapStatus's
 * reduction in services/i7-api.ts: PENDING_APPROVAL/HELD/ADJUSTED -> "In Approval", APPROVED/SAP_EXECUTION_PENDING ->
 * "Approved", REJECTED -> "Rejected", SENT_BACK -> "Returned", SAP_EXECUTED -> "Implemented". */
export const SUBMITTED_STATUSES: readonly string[] = [
  "PENDING_APPROVAL",
  "HELD",
  "APPROVED",
  "REJECTED",
  "SENT_BACK",
  "ADJUSTED",
  "SAP_EXECUTION_PENDING",
  "SAP_EXECUTED",
]

/** Whether a recommendation with this backend status belongs in an approval queue. */
export function isInApprovalQueue(rawStatus: string): boolean {
  return SUBMITTED_STATUSES.includes(rawStatus)
}
