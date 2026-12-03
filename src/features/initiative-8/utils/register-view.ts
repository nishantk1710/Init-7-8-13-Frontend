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
  "Reservation",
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
  "Stock on hand",
  "Reorder point",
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
export function registerRowsToCsv(chains: RepairChain[]): (string | number)[][] {
  return chains.map((c) => {
    const requested = isPrOnly(c)
    return [
      c.id,
      // As the screen shows it: the PR, 2000028756/10.
      repairPrLabel(c),
      c.reservation ?? "",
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
      c.qtyUnderRepair,
      requested ? REPAIR_REQUESTED : c.repairStatus,
      c.daysInCurrentStage ?? "",
      c.expectedReturn ?? "",
      requested ? NO_PO_YET : OVERDUE_STATUS_LABEL[overdueStatusOf(c)],
      c.daysOpen,
      c.daysElapsed ?? "",
      c.agingBucket,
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
      c.stockOnHand ?? "",
      c.reorderPoint ?? "",
      documentLabel(c.repairPO),
      c.raisedAt,
    ]
  })
}
