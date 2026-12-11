// The Action Center's four outcome tabs, and which tab a recommendation or a Convert to OAR request belongs in.
// Pure, so the cards, the table and the tests agree on one mapping.

export type StatusTab = "pending" | "approved" | "rejected" | "returned"

export const STATUS_TABS: { key: StatusTab; label: string }[] = [
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "returned", label: "Returned" },
  { key: "rejected", label: "Rejected" },
]

/** The tab of a recommendation, from its display status. */
export function recommendationTab(status: string): StatusTab {
  if (status === "Approved" || status === "Implemented") return "approved"
  if (status === "Rejected") return "rejected"
  if (status === "Returned") return "returned"
  return "pending"
}

/** The tab of a Convert to OAR request, from the backend's request status. A request on hold is still open, so it
 * waits under Pending; one approved by every role is Approved (waiting for SAP). */
export function requestTab(status: string): StatusTab {
  if (status === "SAP_EXECUTION_PENDING") return "approved"
  if (status === "REJECTED") return "rejected"
  if (status === "SENT_BACK") return "returned"
  return "pending"
}

export function emptyCounts(): Record<StatusTab, number> {
  return { pending: 0, approved: 0, rejected: 0, returned: 0 }
}
