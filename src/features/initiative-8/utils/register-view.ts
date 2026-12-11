import type { RepairChain } from "@/features/initiative-8/types/repair"
import {
  LEAD_TIME_VERDICT_LABEL,
  OVERDUE_STATUS_LABEL,
  isPrOnly,
  overdueStatusOf,
  vendorLabel,
} from "@/features/initiative-8/utils/status"
import { NO_PO_YET, REPAIR_REQUESTED, requesterText } from "@/features/initiative-8/utils/repair-request"
import { repairPrLabel } from "@/features/initiative-8/utils/repair-line"
import {
  closedLineText,
  hasNoReservation,
  registerCreatedBy,
  registerRequester,
  reservationLabel,
} from "@/features/initiative-8/utils/sap-user"
import type { SAPDocumentReference } from "@/lib/domain/contracts"

/**
 * The register's export, as plain functions over `RepairChain[]`, testable
 * without React.
 *
 * The register's filters and search used to live here too, run in the browser
 * over every line. Since 18-Oct-2026 the server runs them (`GET
 * /api/i8/register`) and the screen asks for one page; the export asks for
 * every line the same filters match (`fetchAllRegisterLines`), so the file is
 * still the view it came from.
 */

/** The "no filter" value the I08 dropdowns use. */
export const ALL = "all"

function documentLabel(doc: SAPDocumentReference | undefined): string {
  if (!doc) return ""
  return doc.line ? `${doc.documentNumber}/${doc.line}` : doc.documentNumber
}

/**
 * The export's columns, in the order the screen shows them: what a repair is
 * doing first, the declaration next, then the reference columns (criticality,
 * stock, SAP documents) the screen keeps at the end. "Repair line" and
 * "Department" arrived with the screen's own columns on 28-Oct-2026;
 * "Repair line" became "Repair PR" on 27-Nov-2026, with the screen.
 *
 * No turnaround or partial-receipt columns since 19-Oct-2026: goods receipts
 * are not read. No Justification or Exceptions columns since 3-Nov-2026: the
 * exception queue was removed, and the reasons for buying new are on the
 * Justifications page.
 *
 * "Repair PR", "Reservation" and "Line status" replaced "Repair line" on
 * 23-Nov-2026, when the register started listing closed lines: a column that
 * held a PO on one row and a PR on the next could not say which, and an export
 * that no longer covers open lines alone has to state which each row is.
 */
export const REGISTER_CSV_HEADERS = [
  "Line",
  "Repair PR",
  // RSNUM/RSPOS, NA on a line raised directly as a PR (8-Dec-2026).
  "Reservation",
  // The assistant session behind the line, or Non-AI (8-Dec-2026).
  "Session",
  // The word beside the session, not folded into it (10-Dec-2026). On screen
  // one column carries both -- a session ID where there is one, the verdict
  // otherwise -- because a row has only one of the two to show. A spreadsheet
  // is filtered and sorted a column at a time, so "We disagree" has to be a
  // value of its own. Without it the money column below had no column saying
  // what earned it.
  // Blank where there was nothing to conclude, matching the dash on screen,
  // and NA on a line raised before this environment started judging.
  "Verdict",
  // What a decision we disagree with would have avoided spending (9-Dec-2026).
  // Blank on every other line. NO currency column beside it, because the two
  // prices behind the figure are not in one -- a spreadsheet that summed it
  // would be adding rand to dollars.
  "Would have avoided",
  // Beside Line status: both say what the row IS, where everything after them
  // says how it is going. A spreadsheet filtered on the repair columns is
  // reading nonsense on a new-buy row without this one.
  "Type",
  // SAP's own value beside the words. The export is checked against SAP, and
  // ZMNP is searchable in ME53N where "Sent for repair" is not.
  "SAP doc type",
  "Line status",
  "Material",
  "Description",
  "Plant",
  "Vendor",
  "Requisitioner",
  // The people, as the register shows them (7-Dec-2026): Requester (the
  // assistant's typed name, else RESB.WEMPF as typed), Created by (the
  // signed-in user, else RESB.USNAM by name) with the reservation's SAP user
  // ID beside it -- the export is checked against SAP, where only the ID is
  // searchable -- and PR raised by and PO created by (EBAN / EKKO ERNAM),
  // each by name with its SAP ID beside it (8-Dec-2026).
  // "NA" means a line raised directly as a PR, which no reservation raised;
  // an empty cell means nothing was recorded (8-Dec-2026).
  "Requester",
  "Reservation created by",
  "Reservation created by (SAP ID)",
  "PR raised by",
  "PR raised by (SAP ID)",
  "PO created by",
  "PO created by (SAP ID)",
  // The two dates the detail page carries. They stay off the screen -- the
  // table is already wide, and Days open covers the PR date -- but a
  // spreadsheet has no width to run out of.
  "Reservation created",
  "Qty under repair",
  "Repair status",
  "Days in current stage",
  "Expected return",
  "Overdue status",
  "Days open",
  "Days elapsed",
  "Aging band",
  "Lead-time status",
  "Planned lead time (days)",
  "Days over lead time",
  "Declaration status",
  "Declared by",
  "Declared at",
  "Criticality",
  // The shelf as it stood when the line was raised, read and written down
  // then (9-Dec-2026). These used to carry TODAY's MARD and MARC -- the same
  // number on every row of a part, whatever the row's date -- which read like
  // the row's own history and was not. SAP keeps no history for either, so a
  // line raised before this environment started reading them says NA.
  "Stock on hand when raised",
  "Reorder point when raised",
  // Not "Repair PR" again: that is the second column now, the one naming the
  // row, and two columns of the same name make `indexOf` a coin toss for
  // anyone reading the file by its headers. The PO keeps its place here.
  "Repair PO",
  "Raised",
]

/**
 * One CSV row per chain handed in — already filtered by the caller, so the file
 * is the view it came from and not the whole register.
 *
 * Unknown values are empty cells, never 0: a CSV cell is read without the
 * column's caveats beside it, and an exported 0 asserts "none" where the
 * source only said "not recorded".
 *
 * A PR raised for repair with no PO yet (a PR row, since 27-Oct-2026) reads "No
 * PO yet" in the vendor and overdue columns and "PR raised" as its status,
 * as on screen: "Unknown vendor" would say a PO exists whose vendor is
 * missing, and nothing has been ordered from anybody.
 */
/**
 * The people-and-reservation cells, in header order: Requester, Reservation
 * created by and its SAP user ID, PR raised by and its ID, PO created by and
 * its ID, and when the reservation was created.
 *
 * "NA" where a line raised directly as a PR can have no requester, exactly
 * as the screen says it (8-Dec-2026: any line with no reservation, not only
 * a new purchase). An empty cell means SAP sent nothing -- the same distinction the screen
 * draws between "NA" and "Not recorded", kept here because a spreadsheet is
 * read without the column's caveats beside it.
 */
function personColumns(c: RepairChain): string[] {
  const purchase = hasNoReservation(c)
  return [
    registerRequester(c)?.name ?? (purchase ? "NA" : ""),
    registerCreatedBy(c)?.name ?? (purchase ? "NA" : ""),
    // The ID on its own, so a column of them can be pasted into SAP. Where
    // SAP gave no name, Created by IS the ID, and this column repeats it
    // rather than leaving a hole in the column somebody is about to filter on.
    c.reservedBy ?? (purchase ? "NA" : ""),
    // The name where SAP knows the user, else the ID; the ID on its own next.
    c.raisedByName ?? c.raisedBy ?? "",
    c.raisedBy ?? "",
    c.poCreatedByName ?? c.poCreatedBy ?? "",
    c.poCreatedBy ?? "",
    (purchase ? "NA" : c.reservationDate) ?? "",
  ]
}

/**
 * One of the day's figures, or the word that says why it is missing.
 *
 * Two different blanks, deliberately kept apart. `NA` means we were not
 * reading when this line was raised, and never will be for it. `Not planned`
 * means we have the row and SAP simply holds no reorder point for that part,
 * which is most of the series -- printing NA for both would read as "we do
 * not know" when the answer is "there isn't one".
 */
function dayFigure(c: RepairChain, field: "stockOnDay" | "reorderPoint"): string {
  const figures = c.verdictFigures
  if (!figures) return "NA"
  const value = figures[field]
  if (value === undefined) return field === "reorderPoint" ? "Not planned" : "NA"
  return value
}

export function registerRowsToCsv(chains: RepairChain[]): (string | number)[][] {
  return chains.map((c) => {
    const requested = isPrOnly(c)
    return [
      c.id,
      // As the screen shows it: the PR, 2000028756/10.
      repairPrLabel(c),
      reservationLabel(c) ?? "NA",
      c.declarationSessionReference ?? c.declarationSessionId ?? "Non-AI",
      c.verdict ?? "",
      c.verdictAvoidedValue ?? "",
      c.lineType === "NEW_PURCHASE" ? "New purchase" : "Sent for repair",
      c.sapDocType ?? "",
      c.lineStatus === "CLOSED" ? "Closed" : "Open",
      c.material.materialCode,
      c.material.description,
      `${c.plant.plantId} ${c.plant.name}`,
      requested ? NO_PO_YET : vendorLabel(c),
      // The department code with its name when the list knows it; empty
      // when SAP carries none.
      requesterText(c) ?? "",
      ...personColumns(c),
      c.qtyUnderRepair,
      requested ? REPAIR_REQUESTED : c.repairStatus,
      c.daysInCurrentStage ?? "",
      c.expectedReturn ?? "",
      requested ? NO_PO_YET : OVERDUE_STATUS_LABEL[overdueStatusOf(c)],
      // As the register shows it: a closed line reads Received or Closed.
      closedLineText(c) ?? c.daysOpen ?? "",
      c.daysElapsed ?? "",
      c.agingBucket ?? "",
      // The label the screen shows, not the raw enum -- the same reason the
      // overdue column above exports through OVERDUE_STATUS_LABEL. A line with
      // no benchmark exports as an empty cell rather than "NO_LEAD_TIME", so a
      // spreadsheet filter cannot group it with the verdicts.
      c.leadTimeStatus && c.leadTimeStatus !== "NO_LEAD_TIME"
        ? LEAD_TIME_VERDICT_LABEL[c.leadTimeStatus]
        : "",
      c.leadTimeDays ?? "",
      c.daysOverLeadTime ?? "",
      c.declarationStatus,
      c.declaredBy ?? "",
      c.declaredAt ?? "",
      c.criticality ?? "",
      dayFigure(c, "stockOnDay"),
      dayFigure(c, "reorderPoint"),
      documentLabel(c.repairPO),
      c.raisedAt ?? "",
    ]
  })
}
