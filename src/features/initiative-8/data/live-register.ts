/**
 * The live register — `GET /api/i8/register` as the `RepairChain` the UI renders.
 *
 * This is the whole of W5.4's data layer. The register table and the repair
 * detail page render `RepairChain[]`; the backend sends `ApiRepairChain[]`. One
 * adapter sits between them so no component has to know the wire shape, and so
 * the fixtures keep working unchanged in every other mode.
 *
 * ## What the adapter is actually for
 *
 * Three real differences, not cosmetic ones:
 *
 * **Names differ where the wire and the domain disagree.** The API sends
 * `repairPr`/`repairPo` (camelCased from Python's `repair_pr`); the domain type
 * has said `repairPR`/`repairPO` since before the backend existed. Renaming
 * either side to match would be churn in somebody else's file, so the rename
 * happens here, once.
 *
 * **Decimals arrive as strings.** Quantities and prices cross the wire as
 * strings so JSON cannot round them. `toNumber` parses them and — importantly —
 * keeps `undefined` as `undefined` rather than coercing to 0. For stock on hand
 * the difference between "unknown" and "zero" is the entire point: zero stock
 * is what triggers a duplicate purchase.
 *
 * **`null` becomes `undefined`.** The API says `null` for "this source does not
 * know"; the domain type says `undefined` for the same thing. Every one of those
 * nulls is a measured gap with a reason — see `types/repair.ts`. None of them is
 * filled in here, and none of them should ever be.
 *
 * ## What it deliberately does NOT do
 *
 * It does not invent a vendor name, a plant name, a lead time or a return date.
 * Real data has holes the fixtures politely filled in, and the first live render
 * will look worse than the mock one. That is correct. A screen that admits it
 * does not know a vendor's name is worth more than one that quietly makes it up,
 * and that is the entire reason Initiative 8 exists.
 *
 * ## Two ways in
 *
 * The Repair Register screen asks for ONE page (`loadRegisterPage`), and the
 * server searches, filters, counts and pages -- and serves each line's
 * exceptions with it. Until 18-Oct-2026 it loaded every line and the whole
 * exception queue: an 8-35 MB page and some 23 backend calls per visit.
 *
 * `loadLiveRegister` still loads every line, for the Overview, whose charts
 * and tiles describe the whole register rather than a page of it.
 *
 * ## Open lines only
 *
 * Since 19-Oct-2026 every line the backend serves is open in SAP: a line
 * marked "Delivery completed", deleted or blocked is not in the register, and
 * goods receipts are not read. The register `meta` counts what was left out.
 */

import { single, type RawSearchParams } from "@/features/initiative-8/data/url-params"
import type {
  DeclarationCondition,
  RepairChain,
  RepairStatus,
  RepairVerdictFigures,
  RepairVerdictFinding,
} from "@/features/initiative-8/types/repair"
import {
  DECLARATION_STATUSES,
  DEFAULT_AGING_BUCKETS,
  NO_CRITICALITY,
  REPAIR_STATUS_ORDER,
  UNKNOWN_VENDOR,
  vendorLabel,
} from "@/features/initiative-8/utils/status"
import type {
  ApiRegisterImportSummary,
  ApiRegisterPage,
  ApiRegisterVerdictSummary,
  ApiRegisterViewCounts,
  ApiRepairChain,
  ApiRegisterMeta,
  RegisterQuery,
} from "@/lib/api/i8"
import {
  getRegister,
  getRegisterImportSummary,
  getRegisterVerdictSummary,
  getSnapshot,
  toNumber,
} from "@/lib/api/i8"
import { i08Date } from "@/features/initiative-8/utils/format"
import { formatApiDateTime } from "@/lib/api/format"
import type { SAPDocumentReference } from "@/lib/domain/contracts"
import { DEFAULT_PAGE_SIZE, parsePage } from "@/lib/pagination"

/** The backend's max_page_size: as few round trips as the API allows, for the
 *  Overview's full load and the Register's export. */
const PAGE_SIZE = 500

const CONDITIONS: readonly DeclarationCondition[] = [
  "Repairable",
  "Beyond Economical Repair",
  "Scrap",
]

/**
 * A backend string as one of the UI's union members, or a stated fallback.
 *
 * The backend and this repository agree on these vocabularies today — measured
 * against all 1,225 rows, every value it sends is in range. This guards the day
 * one of them adds a value: an unrecognised status renders as the fallback
 * instead of putting an unstyled string through a `Record<Union, Tone>` lookup
 * and crashing the table.
 */
function oneOf<T extends string>(
  value: string | null | undefined,
  allowed: readonly T[],
  fallback: T,
): T {
  return allowed.includes(value as T) ? (value as T) : fallback
}

/** `null` -> `undefined`, so "the source does not know" reads the same way the
 *  domain type spells it. Never a default value. */
function orUndefined<T>(value: T | null | undefined): T | undefined {
  return value ?? undefined
}

function document_(
  reference: { type: string; documentNumber: string; line: string | null } | null,
): SAPDocumentReference | undefined {
  if (!reference) return undefined
  return {
    type: reference.type as SAPDocumentReference["type"],
    documentNumber: reference.documentNumber,
    line: orUndefined(reference.line),
  }
}

/**
 * What a row is: a repair PO line, or a repair requested on a PR with no PO
 * yet. An older backend sends no `lineKind` and only PO rows; a row with no PO
 * reference is a PR row whatever it says, so nothing PO-only is offered on it.
 */
function lineKindOf(row: ApiRepairChain): RepairChain["lineKind"] {
  return row.lineKind ?? (row.repairPo ? "PO" : "PR")
}

/** One API row as the `RepairChain` every Initiative 8 component already takes. */
/** The findings, with the working under each one carried across. The API
 *  nulls what it has nothing for; the domain shape leaves it out. */
function verdictFindingsOf(row: ApiRepairChain): RepairVerdictFinding[] | undefined {
  if (!row.verdictFindings) return undefined
  return row.verdictFindings.map((f) => ({
    code: f.code,
    headline: f.headline,
    detail: f.detail,
    evidence: f.evidence,
    table: f.table
      ? {
          columns: f.table.columns,
          rows: f.table.rows,
          total: orUndefined(f.table.total),
          note: orUndefined(f.table.note),
        }
      : undefined,
  }))
}

/** The day's figures behind the verdict (9-Dec-2026). */
function verdictFiguresOf(row: ApiRepairChain): RepairVerdictFigures | undefined {
  const f = row.verdictFigures
  if (!f) return undefined
  return {
    day: orUndefined(f.day),
    dayBasis: orUndefined(f.dayBasis),
    stockOnDay: orUndefined(f.stockOnDay),
    stockIsFloor: f.stockIsFloor === true,
    stockConditionUnknown: f.stockConditionUnknown === true,
    reorderPoint: orUndefined(f.reorderPoint),
    openPoOnDay: orUndefined(f.openPoOnDay),
    openPoLines: orUndefined(f.openPoLines),
    openPoAll: orUndefined(f.openPoAll),
    // Absent means yes: a backend that does not send it is one where every
    // line could be dated, which is the ordinary case.
    poDatingKnown: f.poDatingKnown !== false,
    lineValue: orUndefined(f.lineValue),
    newPrice: orUndefined(f.newPrice),
  }
}

export function toRepairChain(row: ApiRepairChain): RepairChain {
  return {
    id: row.id,
    lineKind: lineKindOf(row),
    material: {
      materialId: row.material.materialId,
      materialCode: row.material.materialCode,
      // The domain type requires a description. Around a tenth of the series
      // has no material-master row at all, so the PO short text is often the
      // only description that exists — and where even that is absent, the
      // material number is shown rather than an empty cell.
      description: row.material.description ?? row.material.materialId,
    },
    plant: row.plant
      ? { plantId: row.plant.plantId, name: row.plant.name }
      : // Only 1300 and 1500 are documented anywhere; the backend already
        // serves the code as the name for the rest. A row with no plant at all
        // does not occur in this extract, and is shown as unknown rather than
        // dropped if it ever does.
        { plantId: "—", name: "Unknown plant" },

    stockOnHand: toNumber(row.stockOnHand),
    // The condition split, when the backend knows it (28-Oct-2026). Unknown
    // stays undefined, never 0: the page then shows the total alone.
    usableStock: toNumber(row.usableStock),
    damagedStock: toNumber(row.damagedStock),
    stockConditionKnown: orUndefined(row.stockConditionKnown),
    reorderPoint: toNumber(row.reorderPoint),
    qtyUnderRepair: toNumber(row.qtyUnderRepair) ?? 0,
    orderedQty: toNumber(row.orderedQty),
    receivedQty: toNumber(row.receivedQty),

    repairPR: document_(row.repairPr) ?? {
      type: "PR",
      documentNumber: "—",
    },
    repairPO: document_(row.repairPo),

    // A backend that predates closed lines sends neither field. Defaulting to
    // OPEN keeps such a response reading exactly as it did, because every row
    // it could send was open.
    lineStatus: row.lineStatus === "CLOSED" ? "CLOSED" : "OPEN",
    lineType: row.lineType === "NEW_PURCHASE" ? "NEW_PURCHASE" : "REPAIR",
    sapDocType: row.sapDocType ?? undefined,
    // The backend decides the word; nothing here re-derives it. Absent while
    // its switch is off, which leaves the column out rather than blank.
    assistantUse: row.assistantUse ?? undefined,
    verdict: row.verdict ?? undefined,
    verdictHeadline: row.verdictHeadline ?? undefined,
    verdictRules: row.verdictRules ?? undefined,
    verdictFindings: verdictFindingsOf(row),
    verdictFigures: verdictFiguresOf(row),
    verdictAvoidedValue: toNumber(row.verdictAvoidedValue),
    verdictCaptured: row.verdictCaptured ?? undefined,
    verdictPriceChecked: row.verdictPriceChecked ?? undefined,
    raisedBy: row.raisedBy ?? undefined,
    raisedByName: orUndefined(row.raisedByName),
    reservedBy: row.reservedBy ?? undefined,
    reservedByName: row.reservedByName ?? undefined,
    goodsRecipient: orUndefined(row.goodsRecipient),
    requestedFor: orUndefined(row.requestedFor),
    createdByUser: orUndefined(row.createdByUser),
    createdByUserEmail: orUndefined(row.createdByUserEmail),
    reservationDate: row.reservationDate ?? undefined,
    reservation: orUndefined(row.reservation),
    reservationItem: orUndefined(row.reservationItem),
    poCreatedBy: orUndefined(row.poCreatedBy),
    poCreatedByName: orUndefined(row.poCreatedByName),

    vendor: orUndefined(row.vendor),
    vendorName: orUndefined(row.vendorName),

    // An unrecognised status falls back on what the row's documents prove: a
    // PO exists, so at least "PO Issued"; no PO, so the repair is only
    // requested. Before 27-Oct-2026 every fallback read "PR Raised", which
    // put a PO line in a stage it had left.
    repairStatus: oneOf(row.repairStatus, REPAIR_STATUS_ORDER, row.repairPo ? "PO Issued" : "PR Raised"),
    declarationStatus: oneOf(row.declarationStatus, DECLARATION_STATUSES, "Required"),
    overdueStatus: row.overdueStatus,
    // Both run to the reference date: the line is open in SAP.
    // NOT `?? 0`: a line with no requisition has no clock, and 0 renders as
    // "raised today" rather than "we cannot say" (11-Dec-2026).
    daysOpen: orUndefined(row.daysOpen),
    daysElapsed: orUndefined(row.daysElapsed),
    // Not a closed-set oneOf(): the bands are backend configuration
    // (I8_AGING_BAND_BOUNDARIES) and can change without a frontend deploy, so
    // any non-empty string from the API is trusted as-is.
    agingBucket: (row.agingBucket as RepairChain["agingBucket"]) ?? undefined,

    // Dates: the API sends ISO, everything in this app renders "28 Jul 2026".
    // i08Date is the one place that conversion happens.
    // i08Date turns null into "—", which is truthy, so the undated case has
    // to be caught before it rather than after.
    raisedAt: row.raisedAt ? i08Date(row.raisedAt) : undefined,
    poIssuedAt: row.poIssuedAt ? i08Date(row.poIssuedAt) : undefined,
    prRaisedAt: row.prRaisedAt ? i08Date(row.prRaisedAt) : undefined,
    daysInCurrentStage: row.daysInCurrentStage ?? undefined,
    sentToVendorAt: row.sentToVendorAt ? i08Date(row.sentToVendorAt) : undefined,
    // Undefined on the 63 lines with no schedule line. Nobody ever agreed a
    // return date for them, and those are precisely the lines nobody is
    // chasing — so no placeholder date is invented.
    expectedReturn: row.expectedReturn ? i08Date(row.expectedReturn) : undefined,
    daysRemainingInRepair: orUndefined(row.daysRemainingInRepair),

    // Undefined when the repair line carries no net price -- never 0, which
    // would render as R 0.00 and read as a free repair.
    repairCost: toNumber(row.repairCost),
    // Passed through as sent: null (no currency on the PO) and undefined (a
    // backend without the field) render differently -- see formatMoney.
    repairCostCurrency: row.repairCostCurrency,
    repairCostPlaceholder: toNumber(row.repairCostPlaceholder),
    // Undefined on 357 of 1,225 — every Gamsberg line, since the July MARC
    // extract has rows for plant 1300 only.
    newUnitLeadTimeDays: orUndefined(row.newUnitLeadTimeDays),

    // How long the part normally takes. A neutral fact that reaches the Excel
    // export only -- nothing judges a line against it since the lead-time
    // verdict went on 11-Dec-2026.
    leadTimeDays: orUndefined(row.leadTimeDays),

    // Undefined when ZMM065 has no rating -- never defaulted to NORMAL, which
    // would quietly downgrade an unrated part.
    criticality: orUndefined(row.criticality),

    // What the Declaration Queue used to show per row. The attestation is a
    // full timestamp; the register shows its date, the way the queue did.
    declarationId: orUndefined(row.declarationId),
    declarationLink: orUndefined(row.declarationLink),
    declarationSessionId: orUndefined(row.declarationSessionId),
    declarationSessionReference: orUndefined(row.declarationSessionReference ?? row.declarationSessionId),
    declaredBy: orUndefined(row.declaredBy),
    declaredAt: row.declaredAt ? i08Date(row.declaredAt) : undefined,
    // An unrecognised condition reads as not recorded, never as Repairable --
    // that fallback would be the one answer that makes a Flagged line look fine.
    condition: CONDITIONS.includes(row.condition as DeclarationCondition)
      ? (row.condition as DeclarationCondition)
      : undefined,
    declarationNextAction: orUndefined(row.nextAction),
    requester: orUndefined(row.requester),
    // Only when the department list knows the code -- never a guessed name.
    requesterName: orUndefined(row.requesterName),
  }
}

/** The filter dropdowns' choices, every one read off the rows themselves. */
export type RegisterOptions = {
  /** Distinct plants present in the data, for the filter. Built from the rows
   *  rather than the fixture plant list, whose ids do not exist here. */
  plantOptions: { plantId: string; name: string }[]
  /** Distinct vendor labels, same reasoning. Includes "Unknown vendor" so the
   *  455 lines with no PO header stay findable instead of vanishing from both
   *  the dropdown and the results. */
  vendorOptions: string[]
  /** The repair statuses that actually occur, in lifecycle order — three in
   *  the July extract, not the six the type allows. Offering a status no row
   *  has is a filter that can only ever return nothing. */
  repairStatusOptions: RepairStatus[]
  /** Criticality ratings present, most severe first, with `NO_CRITICALITY`
   *  last when any line is unrated — so unrated lines can be found, not just
   *  excluded. */
  criticalityOptions: string[]
}

const CRITICALITY_ORDER = ["CRITICAL", "IMPACT", "INSURANCE", "NORMAL", "OBSOLETE"]

/** Rank in a fixed order, with anything unlisted after it, alphabetically. */
function byKnownOrder(order: readonly string[]) {
  return (a: string, b: string) => {
    const rankA = order.includes(a) ? order.indexOf(a) : order.length
    const rankB = order.includes(b) ? order.indexOf(b) : order.length
    return rankA - rankB || a.localeCompare(b)
  }
}

/** Every dropdown's options, derived from the rows rather than a fixed list. */
export function buildRegisterOptions(chains: RepairChain[]): RegisterOptions {
  const plants = new Map<string, string>()
  const vendors = new Set<string>()
  const statuses = new Set<RepairStatus>()
  const criticalities = new Set<string>()
  let hasUnrated = false
  for (const chain of chains) {
    plants.set(chain.plant.plantId, chain.plant.name)
    vendors.add(vendorLabel(chain))
    statuses.add(chain.repairStatus)
    if (chain.criticality) criticalities.add(chain.criticality)
    else hasUnrated = true
  }

  return {
    plantOptions: [...plants]
      .map(([plantId, name]) => ({ plantId, name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    vendorOptions: [...vendors].sort((a, b) => a.localeCompare(b)),
    repairStatusOptions: [...statuses].sort(byKnownOrder(REPAIR_STATUS_ORDER)),
    criticalityOptions: [
      ...[...criticalities].sort(byKnownOrder(CRITICALITY_ORDER)),
      ...(hasUnrated ? [NO_CRITICALITY] : []),
    ],
  }
}

/**
 * The register page's header line. Says what is left out as well as what is
 * in: the register lists only the repair lines SAP still has open (since
 * 19-Oct-2026), and a total with nothing to say what SAP closed would not
 * reconcile with an EKPO row count or with SAP's own open-PO list. Each "not
 * shown" figure appears only when the backend serves it and it is not zero.
 * Lines on a request for quotation (left out since 21-Oct-2026) are named
 * apart from the rest: an RFQ is not in a state SAP put it in, it was never an
 * order.
 *
 * **It does not name the source, and that is deliberate.** This line used to
 * begin "N repair lines from the July extract", in static text, while the
 * backend sent no provenance at all. When a CSV full pull replaced every raw
 * table underneath, the caption went on crediting the July extract — the one
 * sentence on the page a reader would use to tell the two apart was the one
 * sentence that could not know. The frontend may report how fresh the data is,
 * from `sourceLoadedAt`; it may not assert where the data came from.
 */
export function registerDescription(
  meta: ApiRegisterMeta,
  referenceDate: string,
  sourceLoadedAt?: string | null,
): string {
  let text = `${meta.openLines.toLocaleString()} open repair lines, as at ${referenceDate}.`
  const inSap = [
    [meta.excludedDeliveryCompletedLines, "delivery completed"],
    [meta.excludedBlockedLines, "blocked"],
    [meta.excludedDeletedLines, "deleted"],
  ]
    .filter((entry): entry is [number, string] => Boolean(entry[0]))
    .map(([count, what]) => `${count.toLocaleString()} ${what}`)
  const notShown = inSap.length > 0 ? [`${listed(inSap)} in SAP`] : []
  const rfq = meta.excludedRfqLines
  if (rfq) {
    notShown.push(
      `${rfq.toLocaleString()} on ${rfq === 1 ? "a request" : "requests"} for quotation`,
    )
  }
  if (notShown.length > 0) {
    text += ` Not shown: ${notShown.join(", and ")}.`
  }
  // Since 4-Nov-2026: back from the vendor, but SAP has not closed the PO.
  const received = meta.excludedReceivedLines
  if (received) {
    text += ` ${notShown.length > 0 ? "Also not shown" : "Not shown"}: ${received.toLocaleString()} received in SAP, PO not closed.`
  }
  if (sourceLoadedAt) {
    text += ` SAP data loaded ${formatApiDateTime(sourceLoadedAt)}.`
  }
  return text
}

/** "a", "a and b", "a, b and c". */
function listed(parts: string[]): string {
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0]
}

/**
 * Is a switch in the snapshot's rules on?
 *
 * The backend's rules map is typed as strings and integers, so a Python
 * `True` can arrive as `true`, `1` or `"True"`. Anything else -- absent
 * included -- is off: an older backend has no switch, and so nothing switched
 * on.
 */
export function ruleIsOn(value: string | number | boolean | undefined | null): boolean {
  if (typeof value === "boolean") return value
  if (typeof value === "number") return value !== 0
  if (typeof value === "string") return ["true", "1", "yes", "on"].includes(value.trim().toLowerCase())
  return false
}

type RegisterSettings = {
  agingBands: string[]
  sourceLoadedAt: string | null
  /** The backend serves repair PRs with no PO yet as rows (its
   *  `repairRequestsEnabled` rule). False when it does not, when it is older
   *  than that rule, or when the snapshot could not be read. */
  repairRequestsEnabled: boolean
}

/**
 * The aging bands, the source's load time and the PR-rows switch, from
 * `GET /api/i8/snapshot`.
 *
 * Best-effort: the register itself is the primary fetch, and a snapshot
 * failure should not take the whole page down over a chart's axis labels.
 */
async function loadRegisterSettings(
  fetchSnapshot: typeof getSnapshot = getSnapshot,
): Promise<RegisterSettings> {
  try {
    const snapshot = await fetchSnapshot()
    const parsed = String(snapshot.rules.agingBands ?? "")
      .split(",")
      .map((band) => band.trim())
      .filter(Boolean)
    return {
      agingBands: parsed.length > 0 ? parsed : DEFAULT_AGING_BUCKETS,
      sourceLoadedAt: snapshot.sourceLoadedAt ?? null,
      repairRequestsEnabled: ruleIsOn(snapshot.rules.repairRequestsEnabled),
    }
  } catch {
    // Keep the defaults silently -- this is presentation, not data integrity.
    // The caption drops its freshness clause rather than guessing at one.
    return {
      agingBands: DEFAULT_AGING_BUCKETS,
      sourceLoadedAt: null,
      repairRequestsEnabled: false,
    }
  }
}

export type LiveRegister = RegisterOptions & {
  chains: RepairChain[]
  /** The currently configured aging bands (`GET /api/i8/snapshot`'s
   *  `rules.agingBands`), for the chart and the filter dropdown to render
   *  instead of a hard-coded list. Falls back to `DEFAULT_AGING_BUCKETS` if
   *  the snapshot fetch fails, so a config-endpoint outage degrades rather
   *  than breaking the page. */
  agingBands: string[]
  meta: ApiRegisterMeta
  referenceDate: string
  /** When the SAP tables behind the register were last loaded, from the same
   *  best-effort snapshot fetch as `agingBands`. Null when that fetch failed
   *  or the backend does not serve it — the caption then says nothing about
   *  freshness rather than inventing a source. */
  sourceLoadedAt: string | null
  /** The backend serves repair PRs with no PO yet as rows. False on an older
   *  backend or when the snapshot could not be read. */
  repairRequestsEnabled: boolean
}

/**
 * Fetch the whole register and adapt it, for the Overview: its charts and
 * tiles describe every line, not a page of them. The Register screen itself
 * asks for one page (`loadRegisterPage`).
 *
 * Throws on failure — the caller renders that visibly. An empty table and a
 * failed request are different statements, and one must never be shown as the
 * other.
 */
export async function loadLiveRegister(): Promise<LiveRegister> {
  const chains: RepairChain[] = []
  let page = 1
  let meta: ApiRegisterMeta | undefined
  let referenceDate = ""

  // Paged rather than one huge request, because the API caps pageSize.
  for (;;) {
    const body = await getRegister({ page, pageSize: PAGE_SIZE })
    meta = body.meta
    referenceDate = body.referenceDate
    chains.push(...body.items.map(toRepairChain))
    if (chains.length >= body.total || body.items.length === 0) break
    page += 1
  }

  const { agingBands, sourceLoadedAt, repairRequestsEnabled } = await loadRegisterSettings()

  return {
    chains,
    ...buildRegisterOptions(chains),
    agingBands,
    meta: meta!,
    referenceDate,
    sourceLoadedAt,
    repairRequestsEnabled,
  }
}

// --- One page, for the Register screen --------------------------------------

export const REGISTER_PATH = "/repairable-spares/repair-register"

/** `?vendor=none` finds the lines with no vendor. */
export const NONE = "none"

/** A ceiling on export requests, so a backend that ignored `page` and kept
 *  returning full pages could never loop forever. 200 x 500 rows. */
const MAX_EXPORT_PAGES = 200

/** What the register can be narrowed by. Each is a URL parameter of the same name. */
export type RegisterFilters = {
  /**
   * The search box. It looks through everything the row SHOWS (9-Dec-2026):
   * material number and description, the repair line, the PO and PR numbers,
   * the vendor by code or name, the reservation, and all three people -- each
   * by SAP user ID and by the name the register prints for it.
   */
  q?: string
  /**
   * The raised-date window, inclusive, as `YYYY-MM-DD` (9-Dec-2026). I08 had
   * no date filter on any screen until this one: every list said "newest
   * first" and that was all, so "show me last month" could not be asked.
   *
   * A PO row is dated by its own creation date, a PR row by the PR date --
   * the clock `daysOpen` already counts from, so the window agrees with the
   * column beside it. A row SAP gave no date is left out while either end is
   * set, and the screen says so.
   */
  raisedFrom?: string
  raisedTo?: string
  plant?: string
  /** A vendor code, or `none` for the lines with no vendor. */
  vendor?: string
  repairStatus?: string
  /** An `OverdueStatus`. */
  overdue?: string
  // No `criticality` since 7-Dec-2026, when the filter was taken off the
  // screen. Dropped from the type as well as the control on purpose: left
  // here it would have gone on narrowing the register from an old bookmark
  // or an Overview link, with no chip saying so and no way to clear it.
  declarationStatus?: string
  aging?: string
  /** The aging band of the days in the current stage: what one cell of the
   *  Overview's stage-by-age table opens. */
  stageAging?: string
  /** The aging band of the days past the expected return date: what one cell
   *  of the Overview's "days past expected return" row opens (3-Nov-2026). */
  lateAging?: string
  /** A department code: the Overview's Department filter (3-Nov-2026). */
  department?: string
  /** A quick view: `overdue`, `undeclared`, `atVendor` or `notOrdered`. */
  view?: string
  /**
   * `open` (the default when absent), `closed` or `all` — SAP's "Delivery
   * completed" flag (23-Nov-2026).
   *
   * Absent means open, so every link made before closed lines existed still
   * opens the open register, and the Overview — which asks for no line status
   * at all — keeps the figures it passed UAT with.
   */
  lineStatus?: string
  /**
   * `REPAIR` or `NEW_PURCHASE` — repair or new purchase (1-Dec-2026).
   *
   * Absent means both, which is also what every line is while the unified
   * register is off: there are no new purchases to leave out.
   */
  lineType?: string
  /**
   * `AI` or `Non-AI` — whether the reservation assistant raised the line
   * (9-Dec-2026). Absent means both.
   *
   * `AI` returns nothing today: no repair has ever been raised through the
   * assistant, and no reservation raises a new purchase at all. The filter is
   * right; there is simply nothing to find yet.
   */
  assistantUse?: string
  /**
   * The word the Session / Verdict column shows (9-Dec-2026): `We disagree`,
   * `No concern`, `Not enough to tell`, `Awaiting price` or `NA`. Absent
   * means every verdict.
   *
   * Beside `assistantUse` rather than folded into it: that one asks WHETHER
   * the assistant was used, this one asks what we made of the decision, and
   * a reader wanting the questioned lines was having to read all twelve
   * thousand rows to find them.
   *
   * A line the assistant raised shows its session ID rather than a word, so
   * it matches none of these -- `assistantUse=AI` is the filter for those.
   */
  verdict?: string
  /**
   * `daysOpen`, `-daysOpen`, `avoidedValue` or `-avoidedValue` (10-Dec-2026);
   * a leading minus is descending. Absent keeps the default order.
   *
   * The server sorts, not the browser: the register is paged, so sorting the
   * rows a page already holds would order each page against itself.
   */
  sort?: string
}

/** The register's quick views, in the order the screen shows them.
 *  `notOrdered` (repair requested, no PO yet) is offered only when the backend
 *  counts it -- see `registerViewChoices`.
 *
 *  "Not declared" went on 15-Dec-2026 at the client's request, the way the
 *  criticality filter did on 7-Dec. The backend still counts `undeclared`
 *  and still accepts `view=undeclared`, so an older link keeps working and
 *  putting the pill back is this one line. The declarations screen is where
 *  a line waiting on one is chased. */
export const REGISTER_VIEWS = [
  { value: "", label: "All" },
  { value: "overdue", label: "Overdue" },
  { value: "atVendor", label: "At vendor" },
  { value: "notOrdered", label: "No PO yet" },
] as const

/**
 * The quick-view pills with their counts.
 *
 * A view whose count the backend did not send is left out: `notOrdered` is
 * unknown to a backend older than 27-Oct-2026, which would ignore `view` and
 * show every line under a selected pill. Every other count has been sent with
 * `viewCounts` since the quick views arrived.
 *
 * With `screen` given (the register does), "No PO yet" is also left out while
 * the backend's PR-rows switch is off: it then counts 0 on every page, and a
 * pill that can only ever find nothing is noise. It stays when it has a
 * count anyway (the switch could not be read) and while it is the selected
 * view, so the selection never vanishes from under the reader.
 */
export function registerViewChoices(
  viewCounts: ApiRegisterViewCounts,
  screen?: { repairRequestsEnabled: boolean; selected?: string },
): { value: string; label: string; count: number }[] {
  return REGISTER_VIEWS.flatMap((view) => {
    const count = viewCounts[view.value === "" ? "all" : view.value]
    if (count === undefined) return []
    if (
      screen &&
      view.value === "notOrdered" &&
      screen.selected !== view.value &&
      !screen.repairRequestsEnabled &&
      count === 0
    ) {
      return []
    }
    return [{ value: view.value, label: view.label, count }]
  })
}

/** The dropdowns' choices: the server's, over the whole listed register. */
export type RegisterFacets = {
  plants: { plantId: string; name: string }[]
  /** `value` is what the filter takes: a vendor code, or `none`. */
  vendors: { value: string; label: string }[]
  /** In lifecycle order. */
  repairStatuses: string[]
  // No `criticalities` since 7-Dec-2026: the filter it fed is gone. The
  // backend still sends the facet -- nothing there changed -- it is simply
  // not read any more.
  /** The departments that raised the listed repairs, by code, named when the
   *  department list knows the code (3-Nov-2026). */
  departments: { value: string; label: string }[]
}

export type RegisterPage = {
  chains: RepairChain[]
  /** Matching the filters. */
  total: number
  /** The listed register's counts, whatever the filters -- the caption's. */
  meta: ApiRegisterMeta
  facets: RegisterFacets
  referenceDate: string
  agingBands: string[]
  sourceLoadedAt: string | null
  /** The backend serves repair PRs with no PO yet as rows. */
  repairRequestsEnabled: boolean
  /** Each quick view's count over the filtered lines; null from a backend
   *  older than the quick views, when the buttons show no numbers. */
  viewCounts: ApiRegisterViewCounts | null
  /** The imported register being shown, or null for this environment's own.
   *  The page shows it: a borrowed register dated weeks ago must not be
   *  mistaken for today's, and its `referenceDate` above is the import's. */
  importedFrom: ApiRegisterImportSummary | null
}

type FetchRegister = typeof getRegister

const TEXT_FILTERS = [
  "q",
  "raisedFrom",
  "raisedTo",
  "plant",
  "vendor",
  "repairStatus",
  "overdue",
  "declarationStatus",
  "aging",
  "stageAging",
  "lateAging",
  "department",
  "view",
  "lineStatus",
  "lineType",
  "assistantUse",
  "verdict",
  "sort",
] as const

export function parseRegisterParams(raw: RawSearchParams): {
  filters: RegisterFilters
  page: number
} {
  const filters: RegisterFilters = {}
  for (const key of TEXT_FILTERS) filters[key] = single(raw[key])
  return { filters, page: parsePage(raw.page) ?? 1 }
}

/** How many filters narrow the register. */
export function activeRegisterFilters(filters: RegisterFilters): number {
  return Object.values(filters).filter(Boolean).length
}

/**
 * The link to one page of the register, keeping the filters. Page 1 drops
 * `page`, so the plain screen and its first page are one URL.
 */
export function registerHref(filters: RegisterFilters, page = 1): string {
  const params = new URLSearchParams()
  for (const key of TEXT_FILTERS) {
    const value = filters[key]
    if (value) params.set(key, value)
  }
  if (page > 1) params.set("page", String(page))
  const query = params.toString()
  return query ? `${REGISTER_PATH}?${query}` : REGISTER_PATH
}

/**
 * The request for what the screen shows.
 *
 * `lineStatus` is passed straight through, including when it is absent: the
 * backend's own default is open, so saying nothing and saying `open` are the
 * same request.
 */
function registerQuery(filters: RegisterFilters, source?: string): RegisterQuery {
  return {
    source,
    q: filters.q,
    raisedFrom: filters.raisedFrom,
    raisedTo: filters.raisedTo,
    plant: filters.plant,
    vendor: filters.vendor,
    status: filters.repairStatus,
    overdueStatus: filters.overdue,
    declarationStatus: filters.declarationStatus,
    agingBucket: filters.aging,
    stageAgingBucket: filters.stageAging,
    lateAgingBucket: filters.lateAging,
    department: filters.department,
    view: filters.view,
    lineStatus: filters.lineStatus,
    lineType: filters.lineType,
    assistantUse: filters.assistantUse,
    verdict: filters.verdict,
    sort: filters.sort,
  }
}

/**
 * The dropdown values, ordered as they always were: plants by name, statuses
 * in lifecycle order, ratings most severe first. "Unknown vendor" and "Not
 * recorded" come last, so the lines with neither stay findable. A backend
 * older than paging sends no facets; the page's rows are then the best there
 * is.
 */
function facetsOf(body: ApiRegisterPage, chains: RepairChain[]): RegisterFacets {
  const facets = body.facets ?? {
    plants: chains.map((c) => c.plant),
    vendors: [
      ...new Map(
        chains.flatMap((c) => (c.vendor ? [[c.vendor, c.vendorName ?? null] as const] : [])),
      ),
    ]
      .map(([vendor, name]) => ({ vendor, name }))
      .sort((a, b) => (a.name ?? a.vendor).localeCompare(b.name ?? b.vendor)),
    hasUnknownVendor: chains.some((c) => !c.vendor),
    repairStatuses: [...new Set(chains.map((c) => c.repairStatus))],
    criticalities: [...new Set(chains.flatMap((c) => (c.criticality ? [c.criticality] : [])))],
    hasUnrated: chains.some((c) => !c.criticality),
  }
  return {
    plants: [...new Map(facets.plants.map((p) => [p.plantId, p.name]))]
      .map(([plantId, name]) => ({ plantId, name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    vendors: [
      ...facets.vendors.map((v) => ({ value: v.vendor, label: v.name ?? v.vendor })),
      ...(facets.hasUnknownVendor ? [{ value: NONE, label: UNKNOWN_VENDOR }] : []),
    ],
    repairStatuses: [...facets.repairStatuses].sort(byKnownOrder(REPAIR_STATUS_ORDER)),
    departments: (body.facets?.departments ?? departmentsOf(chains)).map((department) => ({
      value: department.value,
      label: department.name ? `${department.value} · ${department.name}` : department.value,
    })),
  }
}

/** The departments on a page's rows, for a backend older than the facet. */
function departmentsOf(chains: RepairChain[]): { value: string; name: string | null }[] {
  const names = new Map<string, string | null>()
  for (const chain of chains) {
    if (chain.requester) names.set(chain.requester, chain.requesterName ?? names.get(chain.requester) ?? null)
  }
  return [...names].map(([value, name]) => ({ value, name })).sort((a, b) => a.value.localeCompare(b.value))
}

/**
 * One page of the register, with the counts, dropdown values and aging bands
 * around it.
 *
 * One request for the register: its meta describes the listed register
 * whatever the filters, and the facets are taken before them. The snapshot
 * settings come alongside, best-effort.
 *
 * Throws on failure, so a failed request is never shown as an empty register.
 */
export async function loadRegisterPage(
  filters: RegisterFilters,
  page: number,
  {
    pageSize = DEFAULT_PAGE_SIZE,
    fetchPage = getRegister,
    fetchSnapshot = getSnapshot,
    fetchImport = getRegisterImportSummary,
  }: {
    pageSize?: number
    fetchPage?: FetchRegister
    fetchSnapshot?: typeof getSnapshot
    fetchImport?: typeof getRegisterImportSummary
  } = {},
): Promise<RegisterPage> {
  // The summary first, because it decides which register the other two
  // requests are about. It never throws -- null simply means this
  // environment's own data, which is what the register has always served.
  const imported = await fetchImport()
  const source = imported?.source
  const [body, settings] = await Promise.all([
    fetchPage({ ...registerQuery(filters, source), page, pageSize }),
    loadRegisterSettings(fetchSnapshot),
  ])
  const chains = body.items.map(toRepairChain)
  return {
    chains,
    total: body.total,
    meta: body.meta,
    facets: facetsOf(body, chains),
    referenceDate: body.referenceDate,
    ...settings,
    viewCounts: body.viewCounts ?? null,
    importedFrom: imported,
  }
}

/** The four cards above the register, as the screen reads them. The API's
 *  shape, kept verbatim -- there is nothing to map. */
export type RegisterVerdictSummary = ApiRegisterVerdictSummary

/**
 * The cards' figures: over the whole register, never the filters.
 *
 * Its own request, deliberately. Changing a filter redraws the table and must
 * not make the backend read the verdict table again, and a card that is a
 * programme total has no business being recomputed per filter anyway.
 *
 * Returns null rather than throwing, unlike `loadRegisterPage`: a register
 * that cannot be fetched must say so, but cards that cannot be fetched should
 * simply not draw. A backend older than the route answers 404, which lands
 * here as the same null.
 */
export async function loadRegisterVerdictSummary(
  fetchSummary: typeof getRegisterVerdictSummary = getRegisterVerdictSummary,
): Promise<RegisterVerdictSummary | null> {
  try {
    return await fetchSummary()
  } catch {
    return null
  }
}

/**
 * Every line the filters match, for the export: the register, not the page.
 *
 * Fetched in the largest pages the backend serves and deduplicated by id, in
 * case the register is rebuilt while the export runs.
 */
export async function fetchAllRegisterLines(
  filters: RegisterFilters,
  fetchPage: FetchRegister = getRegister,
  source?: string,
): Promise<RepairChain[]> {
  const byId = new Map<string, RepairChain>()
  for (let page = 1; page <= MAX_EXPORT_PAGES; page++) {
    const body = await fetchPage({ ...registerQuery(filters, source), page, pageSize: PAGE_SIZE })
    for (const chain of body.items.map(toRepairChain)) {
      if (!byId.has(chain.id)) byId.set(chain.id, chain)
    }
    if (body.items.length < PAGE_SIZE || page * PAGE_SIZE >= body.total) break
  }
  return [...byId.values()]
}
