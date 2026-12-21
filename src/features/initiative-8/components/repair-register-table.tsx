"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useEffect, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react"
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Loader2, MessagesSquare, Plus } from "lucide-react"

import { StickyScrollTable } from "@/components/shared/sticky-scroll-table"
import { TablePagination } from "@/components/shared/table-pagination"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { TableBody, TableHeader, TableRow } from "@/components/ui/table"
import { I08Cell as Cell, I08Head as Head } from "@/features/initiative-8/components/kit/table"
import { InfoPopover, PopoverButton } from "@/features/initiative-8/components/kit/info-popover"
import {
  ClearFiltersAction,
  FilterChips,
  MaterialCell,
  QuickViews,
  ResultsCard,
} from "@/features/initiative-8/components/kit/list"
import { Dot, I08Page } from "@/features/initiative-8/components/kit/page"
import { RegisterCards } from "@/features/initiative-8/components/register-cards"
import { StatusDot } from "@/features/initiative-8/components/kit/status"
import { UrlSearchInput, UrlSelect, useUrlFilters, withSelected } from "@/features/initiative-8/components/url-filters"
import {
  REGISTER_PATH,
  fetchAllRegisterLines,
  registerHref,
  registerViewChoices,
  type RegisterFacets,
  type RegisterFilters,
  type RegisterVerdictSummary,
} from "@/features/initiative-8/data/live-register"
import type { RegisterLineType, RepairChain } from "@/features/initiative-8/types/repair"
import { i08Date, i08Quantity, plantShort, plural, stageLabel } from "@/features/initiative-8/utils/format"
import { REGISTER_CSV_HEADERS, registerRowsToCsv } from "@/features/initiative-8/utils/register-view"
import { DECLARATION_DISPLAY } from "@/features/initiative-8/utils/declaration"
import {
  NO_PO_YET,
  REPAIR_REQUESTED_SHORT,
  repairRequestsNote,
  requestedAgo,
  requestedAgoShort,
} from "@/features/initiative-8/utils/repair-request"
import { repairPrLabel } from "@/features/initiative-8/utils/repair-line"
import {
  NO_RESERVATION_TITLE,
  NO_USER_TEXT,
  closedLineText,
  hasNoReservation,
  prRaisedBy,
  registerCreatedBy,
  registerRequester,
  reservationLabel,
  type Person,
} from "@/features/initiative-8/utils/sap-user"
import {
  OVERDUE_STATUS_LABEL,
  isPrOnly,
  overdueStatusOf,
  vendorLabel,
} from "@/features/initiative-8/utils/status"
import type {
  ApiRegisterImportSummary,
  ApiRegisterMeta,
  ApiRegisterViewCounts,
} from "@/lib/api/i8"
import { cn, downloadExcel, formatCount } from "@/lib/utils"

export type RepairRegisterTableProps = {
  /** One page of the register — always from the backend. There is no fixture
   *  fallback: a failure is reported by the page, never as an empty table. */
  chains: RepairChain[]
  /** Matching the filters, across every page. */
  total: number
  meta: ApiRegisterMeta
  page: number
  pageSize: number
  /** The dropdowns' choices, from the server: one page of rows would offer
   *  only what is on it. */
  facets: RegisterFacets
  filters: RegisterFilters
  viewCounts: ApiRegisterViewCounts | null
  /** The four cards above the filters. Null where the route failed or an
   *  older backend answered; the cards then do not draw at all. */
  verdictSummary?: RegisterVerdictSummary | null
  /** The backend serves PRs raised for repair with no PO yet as rows. False
   *  on an older backend, or when its settings could not be read. */
  repairRequestsEnabled?: boolean
  /** Set when these rows are another environment's, loaded here for
   *  testing. Null -- the usual case -- is this environment's own data and
   *  draws nothing. */
  importedFrom?: ApiRegisterImportSummary | null
}

/** The repair detail page for one register line. */
export function repairHref(chain: Pick<RepairChain, "id">): string {
  return `/repairable-spares/repair-register/${chain.id}`
}

/** Where the repair page's breadcrumb goes back to: the register as it was left. */
export const REGISTER_RETURN_KEY = "i08.register.lastHref"

/**
 * What the Verdict filter offers, worst news first (9-Dec-2026).
 *
 * The words themselves, because the backend filters on the word it serves --
 * there is no code behind the Verdict column to send instead, and inventing
 * one here would need the same list kept in step on both sides anyway. The
 * backend holds the matching tuple (`VERDICT_FILTER_WORDS`) and matches
 * case-insensitively, so this list and a hand-typed URL both work.
 *
 * "We disagree" leads because it is the only entry anyone opens this filter
 * to find; the rest are there so a reader can see what was checked and
 * cleared, not just what was questioned.
 *
 * No entry for a line the assistant raised: its column shows a session ID,
 * not a word. The AI / Non-AI filter beside this one finds those.
 */
const VERDICT_CHOICES = [
  { value: "We disagree", label: "We disagree" },
  { value: "No concern", label: "No concern" },
  { value: "Awaiting price", label: "Awaiting price" },
  { value: "NA", label: "NA (not judged)" },
] as const

/**
 * The columns that are off by default, behind the "+" at the end of the header.
 *
 * "Repair PR" and "Repair PO" left on 23-Nov-2026. The PR is now a column of
 * its own, always on, so an optional copy of it duplicated the row's own name;
 * the PO it duplicated too, for every row that had one, and belongs on the
 * detail page where a row with no PO can say so properly.
 */
/**
 * What the Sort control offers (10-Dec-2026).
 *
 * "Days open" was sortable by clicking its header and nothing else was, so
 * "what did we question most money on" could only be answered by paging. The
 * values are the backend's `sort` parameter verbatim; a leading minus is
 * descending.
 *
 * The header click and this select write the same URL key, so they stay in
 * step without either knowing about the other.
 */
const SORT_CHOICES = [
  { value: "daysOpen", label: "Days open, low to high" },
  { value: "-daysOpen", label: "Days open, high to low" },
  { value: "avoidedValue", label: "Savings, low to high" },
  { value: "-avoidedValue", label: "Savings, high to low" },
] as const

const OPTIONAL_COLUMNS = [
  // The date the window above filters on. Off by default, but offered since
  // 11-Dec-2026: filtering on a value the table never shows is hard to trust,
  // and "Days open" is the same fact as a count rather than a date.
  { value: "raised", label: "Raised" },
  { value: "qty", label: "Outstanding" },
  { value: "po", label: "Repair PO" },
] as const
type OptionalColumn = (typeof OPTIONAL_COLUMNS)[number]["value"]

/**
 * Widths, in %, of the default columns and the "+" that ends the header, in
 * header order: Material, Type, Repair PR, Reservation, Plant, Vendor, Stage,
 * Expected back, Days open, "+". Requisitioner went on
 * 2-Dec-2026 -- it is on the line's own page, where there is room to say
 * which of the two things AFNAM is holding. The Exceptions column
 * went on 3-Nov-2026; the Repair PR column took the repair line's place on
 * 27-Nov-2026, and Reservation arrived with the closed lines.
 *
 * They fit the page at `BASE_MIN_WIDTH`; narrower, the table scrolls sideways
 * under its frozen Material column rather than cutting a document number
 * short.
 */
// Rebalanced 2-Dec-2026 for two columns that were being CUT, not squeezed --
// the table is `table-fixed`, so anything past its column is clipped and the
// reader never learns it was there. Type holds a chip reading "Sent for
// repair" and had 100px at the minimum width, about 11px short. Days open had
// 71px and now has to fit a two-line header plus a sort arrow.
// Ten columns and the "+". Declaration left the register on 3-Dec-2026 and
// its 10% went back to the rest; the row still totals 100.
// Material, Type, Repair PR, Reservation, Requester, Created by, PR raised by,
// Plant, Vendor, Stage, Expected back, Days open, "+". The two people joined on
// 7-Dec-2026 and the rest gave up a little each: a name needs more room than
// a code, and Material still leads by a distance. Requester joined later the
// same day, with the table's floor raised to make room rather than squeezing.
// Session joined after Reservation on 8-Dec-2026 (the assistant session behind
// an AI reservation), and Reservation widened for RSNUM/RSPOS.
// "Would have avoided" joined after AI / Non-AI on 9-Dec-2026. These are
// relative weights, normalised against their own total, so one more entry
// shrinks the rest in proportion -- but there must be exactly one per column
// or every <col> from the new one rightwards lines up against the wrong cell.
const DEFAULT_WIDTHS = [14, 9, 12, 10, 11, 7, 9, 10, 10, 9, 6, 11, 9.5, 10, 9, 3]
const OPTIONAL_WIDTHS: Record<OptionalColumn, number> = { raised: 9, qty: 6, po: 10 }

/**
 * The floor the table will not shrink below, and what each added column adds
 * to it.
 *
 * It grows per column on purpose. A single flat floor for "any optional
 * column at all" was the bug this replaces: one extra column and all of them
 * shared the same 1440px, so turning them all on squeezed the ten default
 * columns instead of widening the table, and the frozen Material column had
 * nothing to scroll.
 */
// 1180 until 7-Dec-2026, when Requested by and PR raised by joined: two name
// columns at the same floor would have squeezed the rest rather than widened
// the table, and the sticky scrollbar is there precisely so it may widen.
// 1700 until 8-Dec-2026, when the Session column started carrying the
// verdict: "Not enough to tell" needs about 140px and had 104. The floor
// rose in step with the column (8 -> 11 of 130.5) so every OTHER column
// keeps the pixel width it had -- this table is fixed-layout, and taking
// the space off its neighbours would have clipped them instead.
// 1740 until 9-Dec-2026, when the AI / Non-AI tag got its own column.
// Raised in step with it (7 of 133.5) so every other column keeps the
// pixel width it had: this table is fixed-layout, and taking the space
// off its neighbours clips them rather than shrinking them.
const BASE_MIN_WIDTH_PX = 1961
const PER_OPTIONAL_COLUMN_PX = 130

/** Shared with the queue and the repair page; Historical reads muted. */
const DECLARATION: Record<string, { tone: "warn" | "good" | "crit" | "muted"; label: string; hint?: string }> =
  DECLARATION_DISPLAY

/**
 * The Repair Register (FR-10) -- I08_Live_UI_Redesign_Plan.md, L2.
 *
 * One row per repair PO line SAP still has open. Nine columns by default: it
 * was fourteen across 2,125px, and the sideways scrollbar sat under the 25th
 * row. The material number comes first and the description once (it was shown
 * twice per row). The repair PR (`2000028756/10`) and the department that
 * asked tell rows of the same part apart (28-Oct-2026: seven lines for one
 * material looked identical); it replaced the repair line on 27-Nov-2026,
 * which held a PO on one row and a PR on the next under one heading.
 * Lateness is said once, as "113 days late" under the expected date. Colour
 * only where it asks for something: "PO issued" is plain text.
 *
 * No Exceptions column since 3-Nov-2026: the exception queue was removed, and
 * overdue repairs say so under their expected date.
 *
 * Quick views (Overdue, At vendor, No PO yet) sit above the search and three
 * filters -- plant, vendor and stage. Criticality was the fourth filter
 * until 7-Dec-2026 and an optional column until 15-Dec-2026, both taken out
 * at the client's request (its fact left the detail page on 10-Dec); the
 * rating is still served and still an Excel column.
 * "Not declared" was a quick view until 15-Dec-2026 and
 * went the same way -- the declarations screen is where a line waiting on
 * one is chased. "More
 * filters" (declaration, due date, days open) went on 4-Nov-2026: the quick
 * views cover the first two. Every filter that is set shows as a removable
 * chip -- including the ones the Overview's links and older links set
 * (department, days past the expected return, days open). The "+" at the end of the
 * header (3-Nov-2026; it was a "Columns" button above the table) brings back
 * the raised date, the outstanding quantity and the PO, and only then does
 * the table scroll
 * sideways -- with the pinned scrollbar and the frozen Material column
 * (`StickyScrollTable`). The "+" stays pinned to the right edge. The Excel
 * export stays wide whatever is on screen.
 *
 * A PR raised for repair with no PO yet (a PR row, served since 27-Oct-2026)
 * is listed after the PO lines. It reads "PR raised", with "No PO yet" where
 * the expected date would be, and no vendor.
 *
 * The filters, the view and the columns live in the URL, so a filtered
 * register is a link somebody can send, and back and forward work. The server
 * searches, filters, counts and pages (`loadRegisterPage`).
 */
export function RepairRegisterTable({
  chains,
  total,
  meta,
  page,
  pageSize,
  facets,
  filters,
  viewCounts,
  verdictSummary = null,
  repairRequestsEnabled = false,
  importedFrom = null,
}: RepairRegisterTableProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { push, isPending } = useUrlFilters(REGISTER_PATH)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)

  // Read in OPTIONAL_COLUMNS order, NOT the order the URL happens to list
  // them in. The header renders them in a fixed order while `widths` follows
  // this array, so `?cols=qty,raised` lined every <col> from the first
  // optional column rightwards up against the wrong cell. toggleColumn always
  // wrote them in order, which is why the table never showed it (11-Dec-2026).
  const selected = new Set((searchParams.get("cols") ?? "").split(","))
  const columns = OPTIONAL_COLUMNS.map((c) => c.value).filter((value) => selected.has(value))
  // The "+" column is last in DEFAULT_WIDTHS, so an optional column has to go
  // in before it rather than onto the end: appended, every <col> from the
  // first optional column rightwards lined up against the wrong cell, and the
  // "+" took a data column's width.
  const widths = [
    ...DEFAULT_WIDTHS.slice(0, -1),
    ...columns.map((c) => OPTIONAL_WIDTHS[c]),
    DEFAULT_WIDTHS[DEFAULT_WIDTHS.length - 1],
  ]
  const widthTotal = widths.reduce((sum, w) => sum + w, 0)
  const minWidthPx = BASE_MIN_WIDTH_PX + columns.length * PER_OPTIONAL_COLUMN_PX

  // The repair page's breadcrumb returns here, to the same filters and page.
  useEffect(() => {
    try {
      window.sessionStorage.setItem(REGISTER_RETURN_KEY, `${REGISTER_PATH}?${searchParams.toString()}`)
    } catch {
      // Storage can be blocked; the breadcrumb then opens the plain register.
    }
  }, [searchParams])

  /** Every line the filters match, not the page on screen. */
  async function exportExcel() {
    setExporting(true)
    setExportError(null)
    try {
      const all = await fetchAllRegisterLines(filters, undefined, importedFrom?.source)
      const built = await downloadExcel("i08-repair-register.xlsx", REGISTER_CSV_HEADERS, registerRowsToCsv(all))
      if (!built) setExportError("The Excel file could not be built.")
    } catch (error) {
      setExportError(error instanceof Error ? error.message : String(error))
    } finally {
      setExporting(false)
    }
  }

  function toggleColumn(column: OptionalColumn, on: boolean) {
    const next = OPTIONAL_COLUMNS.map((c) => c.value).filter((c) =>
      c === column ? on : columns.includes(c),
    )
    push({ cols: next.join(",") || undefined })
  }

  function choices(options: { value: string; label: string }[], selected?: string) {
    const labels = new Map(options.map((o) => [o.value, o.label]))
    return withSelected(options.map((o) => o.value), selected).map((value) => ({
      value,
      label: labels.get(value) ?? value,
    }))
  }

  // The backend sends `viewCounts` exactly when it understands `view` and
  // `stageAgingBucket` -- they arrived together. An older one ignores both
  // without a word, and a selected pill over an unfiltered list would be a
  // wrong answer that looks right: so no pills then, and a chip from an
  // Overview link says it is not applied.
  const viewsWork = viewCounts !== null
  const plantName = (id?: string) => facets.plants.find((p) => p.plantId === id)?.name ?? id
  const vendorName = (code?: string) => facets.vendors.find((v) => v.value === code)?.label ?? code
  const chips = [
    filters.q && { key: "q", label: `Search: “${filters.q}”` },
    filters.assistantUse && {
      key: "assistantUse",
      label: filters.assistantUse === "AI" ? "AI" : "Non-AI",
    },
    filters.verdict && { key: "verdict", label: `Verdict: ${filters.verdict}` },
    filters.lineType && {
      key: "lineType",
      label: filters.lineType === "NEW_PURCHASE" ? "New purchase" : "Sent for repair",
    },
    // One chip per end, not one for the window: each is its own URL key, so
    // each comes off on its own without the chip row having to special-case a
    // pair.
    filters.raisedFrom && { key: "raisedFrom", label: `Raised from ${i08Date(filters.raisedFrom)}` },
    filters.raisedTo && { key: "raisedTo", label: `Raised to ${i08Date(filters.raisedTo)}` },
    filters.plant && { key: "plant", label: `Plant: ${plantName(filters.plant)}` },
    filters.vendor && { key: "vendor", label: `Vendor: ${vendorName(filters.vendor)}` },
    filters.repairStatus && { key: "repairStatus", label: `Stage: ${stageLabel(filters.repairStatus)}` },
    filters.stageAging && {
      key: "stageAging",
      label: `${filters.stageAging.replace("-", "–")} days in stage${viewsWork ? "" : " (not applied)"}`,
    },
    !viewsWork && filters.view && { key: "view", label: `${filters.view} (not applied)` },
    filters.declarationStatus && {
      key: "declarationStatus",
      label: `Declaration: ${DECLARATION[filters.declarationStatus]?.label ?? filters.declarationStatus}`,
    },
    filters.overdue && {
      key: "overdue",
      label: `Due date: ${OVERDUE_STATUS_LABEL[filters.overdue as keyof typeof OVERDUE_STATUS_LABEL] ?? filters.overdue}`,
    },
    filters.aging && { key: "aging", label: `${filters.aging.replace("-", "–")} days open` },
    filters.lateAging && {
      key: "lateAging",
      label: `${filters.lateAging.replace("-", "–")} days past expected return${viewsWork ? "" : " (not applied)"}`,
    },
    filters.department && {
      key: "department",
      label: `Requisitioner: ${facets.departments.find((d) => d.value === filters.department)?.label ?? filters.department}`,
    },
  ].filter((chip): chip is { key: string; label: string } => Boolean(chip))

  // What the header shows, and what a click asks for next. The cycle starts
  // DESCENDING: the question a reader opens this column with is "what has been
  // waiting longest", not "what is newest".
  const daysOpenOrder: "ascending" | "descending" | "none" =
    filters.sort === "daysOpen" ? "ascending" : filters.sort === "-daysOpen" ? "descending" : "none"

  // Back to how the page opens: open lines, every type, plant, vendor and
  // stage, no pill. Open / Closed included since 8 Dec 2026 -- the chips'
  // "Clear all" left a Closed lines pick in place.
  const filtersActive =
    chips.length > 0 || Boolean(filters.view) || Boolean(filters.lineStatus && filters.lineStatus !== "open")

  function clearAll() {
    push({
      q: undefined,
      raisedFrom: undefined,
      raisedTo: undefined,
      lineStatus: undefined,
      lineType: undefined,
      assistantUse: undefined,
      verdict: undefined,
      sort: undefined,
      plant: undefined,
      vendor: undefined,
      repairStatus: undefined,
      overdue: undefined,
      declarationStatus: undefined,
      aging: undefined,
      stageAging: undefined,
      lateAging: undefined,
      department: undefined,
      view: undefined,
    })
  }

  /**
   * A click anywhere on the row opens the repair. Clicks on a link are left to
   * the link -- ctrl/cmd-click and middle-click into a new tab included -- and
   * a click that ends a text selection is not a request to navigate.
   */
  function openFromRow(event: MouseEvent<HTMLTableRowElement>, href: string) {
    if (event.button !== 0 && event.button !== 1) return
    if ((event.target as HTMLElement).closest("a")) return
    if (window.getSelection()?.toString()) return
    if (event.metaKey || event.ctrlKey || event.button === 1) {
      window.open(href, "_blank", "noopener")
      return
    }
    router.push(href)
  }

  function openFromKeyboard(event: KeyboardEvent<HTMLTableRowElement>, href: string) {
    if (event.target !== event.currentTarget || event.key !== "Enter") return
    event.preventDefault()
    router.push(href)
  }

  const notShown = [
    [meta.excludedDeliveryCompletedLines, "delivery completed"],
    [meta.excludedBlockedLines, "blocked"],
    [meta.excludedDeletedLines, "deleted"],
    [meta.excludedRfqLines, "on a request for quotation"],
  ].filter((entry): entry is [number, string] => Boolean(entry[0]))
  const requestsNote = repairRequestsNote(repairRequestsEnabled, meta.openRepairRequests)

  return (
    <I08Page
      crumbs={[{ label: "Repairable Spares", href: "/repairable-spares" }, { label: "Repair Register" }]}
      title="Repair Register"
      fill
      summary={
        <>
          {/* The caption describes the table under it. Until 2-Dec-2026 it
              said "40 open repair lines" above 11,562 rows, because every
              figure came from the repair half of a register that now holds
              both. `total` is what is listed under the filters in force;
              openLines is the subset SAP still has open. */}
          {importedFrom && (
            <>
              <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-900">
                {importedFrom.source} data
                {importedFrom.referenceDate ? ` as at ${i08Date(importedFrom.referenceDate)}` : ""}
              </span>
              <Dot />
            </>
          )}
          <span>{plural(total, "line")}</span>
          <Dot />
          <span>{plural(meta.openLines, "open in SAP")}</span>
          {requestsNote && <span className="text-muted-foreground">{requestsNote}</span>}
          <Dot />
          <span>{plural(meta.distinctMaterials, "material")}</span>
          <InfoPopover title="What this list holds">
            <p>
              Every 80-series requisition line SAP holds: sent for repair and bought new, still open and
              already received. A line is here whether or not it ever became a purchase order.
            </p>
            <p>
              Lines SAP has flagged for deletion are left out, and so are requests for quotation and lines
              SAP has blocked.
            </p>
            {repairRequestsEnabled && (
              <p>
                A repair asked for with no PO yet shows its PR. It has no vendor or return date until the
                order is raised, and is not counted among the lines open in SAP.
              </p>
            )}
            {notShown.length > 0 && (
              <p>Not shown: {notShown.map(([count, what]) => `${formatCount(count)} ${what}`).join(", ")}.</p>
            )}
          </InfoPopover>
        </>
      }
      actions={
        <>
          {exportError && (
            <span role="alert" className="text-[12.5px] text-i08-crit-ink">
              Export failed: {exportError}
            </span>
          )}
          <Button size="lg" variant="outline" className="px-3.5 border-action bg-action/10 font-semibold text-action shadow-sm hover:bg-action/20 hover:text-action" onClick={() => void exportExcel()} disabled={exporting || total === 0}>
            {exporting ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
            Export Excel
          </Button>
        </>
      }
    >
      {/* The cards sit above the quick views, as the ledger's do: what the
          register is worth before how to narrow it. They count the whole
          register, not the filters -- only the first card follows them, and
          it says so. */}
      <RegisterCards
        summary={verdictSummary}
        sessionsOnPage={chains.filter((c) => c.assistantUse === "AI").length}
        pageRows={chains.length}
      />
      {viewsWork && (
        <QuickViews
          choices={registerViewChoices(viewCounts, { repairRequestsEnabled, selected: filters.view })}
          value={filters.view ?? ""}
          onSelect={(value) => push({ view: value || undefined })}
        />
      )}

      <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border-2 border-action/40 bg-card p-3 shadow-lg">
        {/* The browser's own find sees one page; this looks through every
            line, and since 9-Dec-2026 through everything the row SHOWS --
            vendor, reservation and the three people as well as the numbers.
            The people columns had arrived on 7-Dec unsearchable: a reader
            could see who wanted a unit and could not find their other
            repairs. */}
        <UrlSearchInput
          value={filters.q ?? ""}
          onCommit={(value) => push({ q: value })}
          placeholder="Search material, PO, PR, vendor, reservation or person"
          ariaLabel="Search the repair register"
          className="w-full sm:w-96"
        />
        {/*
          All / Open / Closed, with `emptyValue` saying that an absent
          parameter means OPEN -- not everything, as it does on every other
          filter here. Without that the select renders its own "all" entry
          too and "Open lines" appears twice (24-Nov-2026).

          `neutralValue` then says which of the three narrows nothing, and it
          is "all", not the absent one. The tint was backwards until
          16-Dec-2026: the register opens on open lines, which IS a filter,
          but it is also the empty parameter -- so the state that was hiding
          closed lines looked untouched, while "All lines", which hides
          nothing, was tinted because `all` gets written to the URL.
        */}
        <UrlSelect
          value={filters.lineStatus ?? ""}
          onChange={(value) => push({ lineStatus: value || undefined })}
          allLabel="Open lines"
          emptyValue="open"
          neutralValue="all"
          options={[
            { value: "all", label: "All lines" },
            { value: "open", label: "Open lines" },
            { value: "closed", label: "Closed lines" },
          ]}
          className="sm:w-44"
        />
        <UrlSelect
          value={filters.lineType ?? ""}
          onChange={(value) => push({ lineType: value })}
          allLabel="Repairs and purchases"
          options={[
            { value: "REPAIR", label: "Sent for repair" },
            { value: "NEW_PURCHASE", label: "New purchase" },
          ]}
          className="sm:w-52"
        />
        {/*
          AI / Non-AI (9-Dec-2026). "AI" returns an empty page until somebody
          raises a repair through the assistant -- which is the point of
          offering it, not a reason to leave it out. The "everything" choice
          reads All, never "AI and Non-AI" (user, 10 Dec 2026).
        */}
        <UrlSelect
          value={filters.assistantUse ?? ""}
          onChange={(value) => push({ assistantUse: value })}
          allLabel="All repairs"
          options={[
            { value: "AI", label: "AI" },
            { value: "Non-AI", label: "Non-AI" },
          ]}
          className="sm:w-44"
        />
        {/*
          The verdict itself, beside the AI / Non-AI tag it was split from.
          "We disagree" is the whole reason it exists: the column arrived on
          8-Dec-2026 and the only way to reach the questioned lines was to
          page through twelve thousand rows looking for a red chip.

          The server filters, over every matching row and before the page is
          cut -- narrowing the 25 rows a page holds would have been a filter
          that agreed with itself and nothing else.
        */}
        <UrlSelect
          value={filters.verdict ?? ""}
          onChange={(value) => push({ verdict: value })}
          allLabel="All verdicts"
          options={[...VERDICT_CHOICES]}
          className="sm:w-52"
        />
        {/*
          Sorting, not filtering -- but it lives in the same bar because it is
          the same URL and the same mental act: narrowing a twelve-thousand
          row list to what you came for. "Default" is the backend's own order,
          PO rows then PRs.
        */}
        <UrlSelect
          value={filters.sort ?? ""}
          onChange={(value) => push({ sort: value })}
          allLabel="Default order"
          options={[...SORT_CHOICES]}
          className="sm:w-60"
        />
        <UrlSelect
          value={filters.plant ?? ""}
          onChange={(value) => push({ plant: value })}
          allLabel="All plants"
          options={choices(facets.plants.map((p) => ({ value: p.plantId, label: p.name })), filters.plant)}
          className="sm:w-48"
        />
        <UrlSelect
          value={filters.vendor ?? ""}
          onChange={(value) => push({ vendor: value })}
          allLabel="All vendors"
          options={choices(facets.vendors, filters.vendor)}
          className="sm:w-56"
        />
        <UrlSelect
          value={filters.repairStatus ?? ""}
          onChange={(value) => push({ repairStatus: value })}
          allLabel="All stages"
          options={choices(
            facets.repairStatuses.map((s) => ({ value: s, label: stageLabel(s) })),
            filters.repairStatus,
          )}
          className="sm:w-40"
        />
        {/*
          The raised-date window (9-Dec-2026), and I08's only date filter:
          every screen listed newest first and offered no way to ask for a
          month. Inclusive at both ends.

          "Raised" is the requisition's date (EBAN.BADAT) -- the clock Days
          open counts from, so the window agrees with the column beside it.

          It used to read "the PO line's creation date, or the requisition date
          on a line with no order yet". EKPO.ERDAT is not in the feed at all,
          so that was always the PO HEADER's date, which on a framework order
          is when the CONTRACT was set up: PO 4600000235's lines were all dated
          2016 (11-Dec-2026). Uncontrolled with a `key`,
          as the audit log's range is: the URL is the value, and re-keying
          re-syncs the box when Clear or the back button changes it.
        */}
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground">
            Raised from
            <Input
              key={filters.raisedFrom ?? "no-raised-from"}
              type="date"
              className="h-9 w-[9.5rem] bg-background"
              aria-label="Earliest raised date"
              defaultValue={filters.raisedFrom ?? ""}
              max={filters.raisedTo}
              onChange={(e) => push({ raisedFrom: e.target.value || undefined })}
            />
          </label>
          <label className="flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground">
            to
            <Input
              key={filters.raisedTo ?? "no-raised-to"}
              type="date"
              className="h-9 w-[9.5rem] bg-background"
              aria-label="Latest raised date"
              defaultValue={filters.raisedTo ?? ""}
              min={filters.raisedFrom}
              onChange={(e) => push({ raisedTo: e.target.value || undefined })}
            />
          </label>
          <InfoPopover title="Raised date">
            <p>
              When the part was asked for: the date on the requisition the line was raised
              from. The same clock &ldquo;Days open&rdquo; counts from.
            </p>
            <p>
              Both ends are included. A line raised from no requisition &mdash; bought straight
              off a contract &mdash; has no date, so it is left out while either end is set. It
              is undated, not early or late. Turn on the &ldquo;Raised&rdquo; column to see the
              date each line is being placed by.
            </p>
          </InfoPopover>
        </div>
        {/* No criticality anywhere on screen. The filter went 7-Dec-2026, the
            detail page's fact 10-Dec, the optional column 15-Dec -- all three
            at the client's request, though FR-10 asks for the filter and the
            register carried it from the start. The rating is still served and
            still an Excel column, so nothing is lost but the narrowing.
            Put the filter back by restoring this control, its chip, its
            clearAll key and `criticality` in RegisterFilters: the backend
            still accepts the parameter and still sends the facet. The column
            is one OPTIONAL_COLUMNS entry, one width, one Head and one Cell --
            and its I08_COLUMN_SOURCES entry, removed with it. */}
        <ClearFiltersAction active={filtersActive} onClear={clearAll} className="sm:ml-auto" />
      </div>

      <FilterChips chips={chips} onRemove={(key) => push({ [key]: undefined })} />

      <ResultsCard pending={isPending}>
        {total === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
            <p className="text-[15px] font-semibold text-foreground">No repair lines match</p>
            <p className="text-[13.5px] text-muted-foreground">Change or clear the filters to see more lines.</p>
            <Button variant="outline" size="lg" className="mt-1" onClick={clearAll}>
              Clear filters
            </Button>
          </div>
        ) : (
          <>
            <StickyScrollTable tableClassName="table-fixed" minWidth={minWidthPx} stickyHeader scrollKey={page}>
              <colgroup>
                {widths.map((width, index) => (
                  <col key={index} style={{ width: `${((width / widthTotal) * 100).toFixed(2)}%` }} />
                ))}
              </colgroup>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <Head frozen source="material">Material</Head>
                  <Head source="lineType">Type</Head>
                  <Head source="repairPr">Repair PR</Head>
                  <Head source="reservation">Reservation</Head>
                  <Head wrap source="session">Session / Verdict</Head>
                  <Head wrap source="assistantUse">AI / Non-AI</Head>
                  {/* Beside the verdict it belongs to. Only a line we disagree
                      with carries one, so most rows are blank -- which is the
                      answer, not a gap. */}
                  <Head right wrap source="avoidedValue">
                    Savings
                  </Head>
                  {/* The people, as Initiative 13 shows them (7-Dec-2026):
                      Requester (who the unit is for) and Created by (who
                      raised the reservation), then the PR's typist. All before
                      the "how it is going" columns, as Type and Repair PR are
                      -- they say what the row IS. */}
                  <Head wrap source="requester">Requester</Head>
                  <Head wrap source="createdBy">Reservation created by</Head>
                  <Head wrap source="prRaisedBy">PR raised by</Head>
                  <Head source="plant">Plant</Head>
                  <Head source="vendor">Vendor</Head>
                  <Head source="stage">Stage</Head>
                  <Head source="expectedBack">Expected back</Head>
                  <Head right wrap source="daysOpen" sort={daysOpenOrder}>
                    <SortButton
                      order={daysOpenOrder}
                      onClick={() => push({ sort: nextDaysOpenSort(filters.sort) })}
                    >
                      Days open
                    </SortButton>
                  </Head>
                  {columns.includes("raised") && <Head source="raisedAt">Raised</Head>}
                  {columns.includes("qty") && (
                    <Head right source="qtyUnderRepair">
                      Outstanding
                    </Head>
                  )}
                  {columns.includes("po") && <Head source="repairPo">Repair PO</Head>}
                  <th
                    data-pinned-right=""
                    className="sticky right-0 z-[2] h-[42px] bg-(--i08-head) px-1 text-center align-middle"
                  >
                    <ColumnPicker columns={columns} onToggle={toggleColumn} />
                  </th>
                </TableRow>
              </TableHeader>
              <TableBody>
                {chains.map((c) => {
                  const href = repairHref(c)
                  const overdue = overdueStatusOf(c)
                  const late = c.daysRemainingInRepair !== undefined && c.daysRemainingInRepair < 0 ? -c.daysRemainingInRepair : 0
                  // A repair requested with no PO yet: no vendor and no date.
                  const requested = isPrOnly(c)
                  const closed = c.lineStatus === "CLOSED"
                  // Nothing still out means the units came back. A closed line
                  // keeps whatever is outstanding, so this separates the lines
                  // that were received from the ones SAP simply shut.
                  const received = closed && c.qtyUnderRepair === 0
                  return (
                    <TableRow
                      key={c.id}
                      data-i08-row
                      tabIndex={0}
                      aria-label={`Open repair ${c.id}`}
                      onClick={(event) => openFromRow(event, href)}
                      onAuxClick={(event) => openFromRow(event, href)}
                      onKeyDown={(event) => openFromKeyboard(event, href)}
                      className="cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                    >
                      <Cell frozen>
                        <MaterialCell
                          code={c.material.materialCode}
                          description={c.material.description}
                          href={href}
                          extra={
                            c.qtyUnderRepair > 1 && !columns.includes("qty") ? (
                              <span className="rounded-full bg-accent px-1.5 font-sans text-xs font-semibold text-accent-foreground">
                                × {formatCount(c.qtyUnderRepair)}
                              </span>
                            ) : undefined
                          }
                        />
                      </Cell>
                      <Cell>
                        <LineTypeTag lineType={c.lineType} />
                      </Cell>
                      <Cell>
                        <span
                          className="font-mono text-[12.5px] whitespace-nowrap"
                          title={
                            requested
                              ? "The PR raised for this repair; no PO yet"
                              : "The PR this repair PO line was raised from"
                          }
                        >
                          {repairPrLabel(c)}
                        </span>
                      </Cell>
                      <Cell>
                        {/* RSNUM/RSPOS (8-Dec-2026); NA on a line raised
                            directly as a PR, where none can exist. */}
                        {c.reservation ? (
                          <span
                            className="font-mono text-[12.5px] whitespace-nowrap"
                            title="The repair order's reservation and item (RESB.RSNUM / RSPOS)"
                          >
                            {reservationLabel(c)}
                          </span>
                        ) : (
                          <span className="text-muted-foreground" title={NO_RESERVATION_TITLE}>
                            NA
                          </span>
                        )}
                      </Cell>
                      <Cell>
                        {/* The assistant session behind the line, as Initiative
                            13's Reservations tab shows it (8-Dec-2026): how an
                            AI reservation is told from one raised in SAP.
                            Since the verdict (8-Dec-2026) this column carries
                            the rest of the same question -- and it is ONE
                            column, not two, because "did the assistant see
                            this, and if not what do we make of it" is one
                            thought. A second column would have repeated
                            Non-AI beside itself on every row. */}
                        {c.declarationSessionId ? (
                          <Link
                            href={`/assistant/sessions/${encodeURIComponent(c.declarationSessionId)}`}
                            className="inline-flex items-center gap-1 font-mono text-[11.5px] text-i08-link underline-offset-4 hover:underline"
                            title="Open the assistant session"
                          >
                            <MessagesSquare className="size-3 shrink-0" aria-hidden="true" />
                            {c.declarationSessionReference ?? c.declarationSessionId}
                          </Link>
                        ) : (
                          <VerdictCell row={c} />
                        )}
                      </Cell>
                      <Cell>
                        <AssistantUseTag use={c.assistantUse} />
                      </Cell>
                      <Cell right>
                        <AvoidedValueCell row={c} />
                      </Cell>
                      <Cell wrap>
                        <PersonCell
                          person={registerRequester(c)}
                          purchase={hasNoReservation(c)}
                          naTitle={NO_RESERVATION_TITLE}
                          // A reservation whose goods recipient (WEMPF) SAP
                          // has blank: nobody typed one (user, 8-Dec-2026).
                          emptyText={c.declarationSessionId ? undefined : NO_USER_TEXT}
                          emptyTitle={
                            c.declarationSessionId
                              ? "Raised through the assistant, but no name was typed in its Requester box."
                              : "SAP's goods recipient (RESB.WEMPF) is blank on this line's reservation."
                          }
                          knownTitle={
                            c.declarationSessionId
                              ? "As typed in the assistant's Requester box."
                              : "SAP's goods recipient (RESB.WEMPF) on the reservation, as typed in SAP."
                          }
                        />
                      </Cell>
                      <Cell wrap>
                        <PersonCell
                          person={registerCreatedBy(c)}
                          purchase={hasNoReservation(c)}
                          naTitle={NO_RESERVATION_TITLE}
                          emptyTitle="SAP sent no user on this line's reservation (RESB.USNAM)."
                          knownTitle={
                            c.declarationSessionId && c.createdByUser
                              ? "Signed in to Spares AI when the assistant was used for this line."
                              : "Who created the reservation in SAP (RESB.USNAM)."
                          }
                        />
                      </Cell>
                      <Cell wrap>
                        {/* Never NA: every line is raised from a requisition,
                            so ERNAM always has a value. On a new purchase it
                            is usually a desk (REP, GINCO, OAR) rather than a
                            person, and that desk is the only name the line
                            has. */}
                        <PersonCell
                          person={prRaisedBy(c.raisedBy, c.raisedByName)}
                          purchase={false}
                          emptyTitle="SAP sent no user on this requisition (EBAN.ERNAM)."
                          knownTitle="Who keyed the requisition in (EBAN.ERNAM), named from SAP's user master. Not necessarily who wanted the part."
                        />
                      </Cell>
                      <Cell wrap>
                        <span title={c.plant.name}>{plantShort(c.plant.name)}</span>
                      </Cell>
                      <Cell>
                        {requested ? (
                          <span className="text-muted-foreground" title="No PO yet, so no vendor">
                            —
                          </span>
                        ) : (
                          <span className="block truncate" title={c.vendor ? `${vendorLabel(c)} (vendor ${c.vendor})` : vendorLabel(c)}>
                            {vendorLabel(c)}
                          </span>
                        )}
                      </Cell>
                      <Cell>
                        {requested ? (
                          <span title={stageLabel(c.repairStatus)}>{REPAIR_REQUESTED_SHORT}</span>
                        ) : (
                          stageLabel(c.repairStatus)
                        )}
                      </Cell>
                      <Cell wrap>
                        {requested ? (
                          <div className="flex flex-col gap-0.5 leading-snug" title={`PR ${requestedAgo(c.daysOpen)}`}>
                            <span className="text-muted-foreground">{NO_PO_YET}</span>
                            <StatusDot tone="muted" small>
                              {requestedAgoShort(c.daysOpen)}
                            </StatusDot>
                          </div>
                        ) : closed ? (
                          /*
                           * A closed line's promised date is spent: it is behind
                           * the line whatever happened, so showing it invites the
                           * reader to judge lateness on something already settled
                           * (23-Nov-2026).
                           *
                           * "Received" is only written where the units came back
                           * -- ELIKZ is SAP saying no further delivery is
                           * expected, which a buyer can also tick by hand on a
                           * line nothing returned on. Measured on the production
                           * copy: 574 of 5,112 closed repair lines, 11.2%, have
                           * no goods receipt at all. Those read "Closed, not received", which
                           * is all the flag actually says.
                           */
                          <StatusDot tone="muted" small wrap>
                            <span
                              title={
                                received
                                  ? "SAP closed the line and the units were received"
                                  : "SAP closed the line (Delivery completed) with no goods receipt against it"
                              }
                            >
                              {closedLineText(c)}
                            </span>
                          </StatusDot>
                        ) : (
                          <div className="flex flex-col gap-0.5 leading-snug">
                            <span>{c.expectedReturn ?? <span className="text-muted-foreground">No date</span>}</span>
                            {overdue === "OVERDUE" ? (
                              <StatusDot tone="crit" strong small>
                                {late ? `${plural(late, "day")} late` : "Late"}
                              </StatusDot>
                            ) : overdue === "NO_DUE_DATE" ? (
                              <StatusDot tone="warn" small>
                                No date agreed
                              </StatusDot>
                            ) : c.daysRemainingInRepair !== undefined && c.daysRemainingInRepair >= 0 ? (
                              <StatusDot tone="muted" small>
                                due in {plural(c.daysRemainingInRepair, "day")}
                              </StatusDot>
                            ) : null}
                          </div>
                        )}
                      </Cell>
                      <Cell right wrap>
                        {/* A closed line is not open for any number of days
                            (7-Dec-2026): it says what became of it instead,
                            the words Expected back uses. */}
                        {closed ? (
                          <span
                            className="text-muted-foreground"
                            title={
                              received
                                ? "SAP closed the line and the units were received"
                                : "SAP closed the line (Delivery completed) with no goods receipt against it"
                            }
                          >
                            {closedLineText(c)}
                          </span>
                        ) : c.daysOpen === undefined ? (
                          // No requisition, so no clock. Blank, never 0 --
                          // 0 reads as "raised today" (11-Dec-2026).
                          <span className="text-muted-foreground" title="Raised from no requisition, so there is no date to count from. Not a missing value.">
                            &mdash;
                          </span>
                        ) : (
                          formatCount(c.daysOpen)
                        )}
                      </Cell>
                      {columns.includes("raised") && (
                        <Cell>
                          {c.raisedAt ?? (
                            <span
                              className="text-muted-foreground"
                              title="Raised from no requisition, so there is no date to show. Not a missing value."
                            >
                              No PR
                            </span>
                          )}
                        </Cell>
                      )}
                      {columns.includes("qty") && <Cell right>{formatCount(c.qtyUnderRepair)}</Cell>}
                      {columns.includes("po") && (
                        <Cell>
                          {c.repairPO ? (
                            <span className="font-mono text-[13px]">
                              {c.repairPO.documentNumber}
                              {c.repairPO.line ? `/${c.repairPO.line}` : ""}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">Not yet raised</span>
                          )}
                        </Cell>
                      )}
                      {/* Under the "+": nothing per row. */}
                      <td aria-hidden="true" />
                    </TableRow>
                  )
                })}
              </TableBody>
            </StickyScrollTable>
            <div className="border-t border-border px-4 py-2.5">
              <TablePagination
                page={page}
                pageSize={pageSize}
                total={total}
                count={chains.length}
                noun="repair lines"
                hrefFor={(p) => withColumns(registerHref(filters, p), columns)}
              />
            </div>
          </>
        )}
      </ResultsCard>
    </I08Page>
  )
}

/** Longest-waiting first, then shortest, then back to the register's own
 *  order. Three states rather than two, so a reader can always get back to
 *  what they saw when they arrived. */
export function nextDaysOpenSort(current: string | undefined): string | undefined {
  if (current === "-daysOpen") return "daysOpen"
  if (current === "daysOpen") return undefined
  return "-daysOpen"
}

/** A column header that sorts. The arrow says which way, and says nothing at
 *  all when the column is not the one in force. */
function SortButton({
  order,
  onClick,
  children,
}: {
  order: "ascending" | "descending" | "none"
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 rounded-sm font-medium outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
      title={
        order === "descending"
          ? "Sorted longest open first. Click for shortest first."
          : order === "ascending"
            ? "Sorted shortest open first. Click to clear."
            : "Sort by days open, longest first"
      }
    >
      {children}
      {order === "none" ? (
        <ArrowUpDown className="size-3 opacity-40" aria-hidden="true" />
      ) : order === "descending" ? (
        <ArrowDown className="size-3" aria-hidden="true" />
      ) : (
        <ArrowUp className="size-3" aria-hidden="true" />
      )}
    </button>
  )
}

/**
 * Repair or new purchase, as a chip.
 *
 * The register held only repairs until 1-Dec-2026, so this is the column that
 * makes the rest of the row readable: "Stage", "Expected back" and
 * "Declaration" all describe a repair, and on a new-buy row they are empty or
 * beside the point. Naming the kind first is what stops that reading as
 * missing data.
 *
 * Repair takes the accent; a purchase is deliberately quieter. Most rows are
 * purchases (5,392 of 7,889 on the 24-Nov-2026 export), and tinting the
 * majority would make the table louder without saying anything.
 */
/**
 * A SAP user in a register cell: the name on top, the ID underneath where SAP
 * gives both, the ID alone where it does not.
 *
 * Three states, and the whole point is that they read differently:
 *
 * - a user — the name, with the SAP ID under it;
 * - **"NA"** — this line cannot have one. A new purchase is not raised from a
 *   reservation, so nobody is recorded as having asked for it. Ruled 7-Dec-2026;
 *   the detail page answers the same case by hiding the row, which a fixed
 *   table cannot do;
 * - **"Not recorded"** — this line could have one and SAP did not send it.
 *
 * Collapsing the last two is the mistake to avoid. "Not recorded" on a line
 * where the value can never arrive reads as a gap in the feed, and someone
 * raises a ticket for data that was never going to come.
 */
function PersonCell({
  person,
  purchase,
  naTitle,
  emptyTitle,
  knownTitle,
  emptyText = "Not recorded",
}: {
  person: Person | null
  purchase: boolean
  naTitle?: string
  emptyTitle: string
  knownTitle: string
  /** What an empty cell says; "No user text" for a blank WEMPF. */
  emptyText?: string
}) {
  if (purchase && !person) {
    return (
      <span className="text-muted-foreground" title={naTitle}>
        NA
      </span>
    )
  }
  if (!person) {
    return (
      <span className="text-muted-foreground" title={emptyTitle}>
        {emptyText}
      </span>
    )
  }
  return (
    <span className="flex flex-col gap-0.5" title={knownTitle}>
      <span className="text-[13px] leading-tight [overflow-wrap:anywhere]">{person.name}</span>
      {person.detail && (
        <span className="font-mono text-[11px] leading-tight text-muted-foreground [overflow-wrap:anywhere]">
          {person.detail}
        </span>
      )}
    </span>
  )
}

/**
 * What the Session column says for a line the assistant never saw.
 *
 * The word comes from the backend -- nothing here decides it -- so there is
 * one place the rules live and this only picks how it reads. Four answers:
 *
 * * `We disagree` — a rule fired. The headline underneath says which; the
 *   line's own page carries the working.
 * * `No concern` — checked, nothing against it.
 * * `Not enough to tell` — not enough in SAP to have an opinion. Muted,
 *   because it is an admission rather than a finding.
 * * `Non-AI` / `NA` — no verdict: raised before the cutover, still waiting for
 *   a price, or a new purchase that no reservation could ever have raised.
 *
 * A backend with the switch off sends nothing, and the column then reads
 * exactly as it did before the verdict existed.
 */
function VerdictCell({ row }: { row: RepairChain }) {
  const verdict = row.verdict
  // An EMPTY verdict is judged-but-undecidable (9-Dec-2026): the backend
  // serves "" where SAP did not hold enough to reach a view. A dash, not a
  // sentence, and never "No concern" -- that would claim a check that could
  // not be made on 502 of 2,088 new purchases. The hover is the only place
  // it is spelled out, and it says so plainly rather than inventing a result.
  const undecidable = verdict === ""
  if (!verdict || verdict === "NA" || verdict === "Awaiting price") {
    return (
      <span
        className="text-[12.5px] text-muted-foreground"
        title={
          verdict === "Awaiting price"
            ? "Captured, waiting for the purchase order to bring a price before it is judged"
            : undecidable
              ? "Judged, but SAP did not hold enough on that day to reach a view"
              : "No verdict: raised before the cutover, so it was never judged"
        }
      >
        {undecidable ? "—" : (verdict ?? "NA")}
      </span>
    )
  }

  // Only "We disagree" and "No concern" reach here now: every other state was
  // handled above. "Not enough to tell" used to be tinted here and no longer
  // has a word to tint.
  const disagrees = verdict === "We disagree"
  // Green, as the line's own page has shown it all along: "What we would have
  // said" draws a clean result in i08-good with a tick, and the column beside
  // it drew the same words in grey (user, 11-Dec-2026). Grey reads as "no
  // answer" next to a red one, which is what "Not enough to tell" and "NA"
  // mean here -- and a checked, clean line is a result, not a blank.
  //
  // Tested on the word rather than on `!disagrees`, so anything that reaches
  // this chip without being one of the two keeps the neutral style instead of
  // being coloured by accident.
  const clear = verdict === "No concern"
  // The verdict only. WHY is the line's own page, which is where the TL put
  // it -- and the reason here is also mechanical: this table is fixed-layout,
  // so a headline sentence in a ~100px column wraps to four or five lines and
  // every row grows to match. The headline rides on the hover instead, where
  // it costs no height, and the page carries it in full with its evidence.
  return (
    <span
      className={cn(
        "inline-flex w-fit min-h-[22px] items-center rounded-md border px-2 py-0.5 text-xs leading-tight font-semibold",
        disagrees && "border-destructive/30 bg-destructive/10 text-destructive",
        clear && "border-i08-good-border bg-i08-good-tint text-i08-good-ink",
        !disagrees && !clear && "border-border bg-muted/40 text-muted-foreground",
      )}
      title={row.verdictHeadline ?? verdict}
    >
      {verdict}
    </span>
  )
}

/**
 * What a decision we disagree with would have avoided spending (9-Dec-2026).
 *
 * The whole purchase where the shelf could have met it; the excess only where
 * a repair cost more than a replacement. Blank everywhere else, including on
 * a line we disagree with for a reason nobody can put a figure on.
 *
 * NO CURRENCY SYMBOL, deliberately. The two prices behind the figure are not
 * in the same currency -- the order's is the vendor's, SAP's is the plant's --
 * and nothing converts. Printing "R" over that would be inventing a fact. The
 * hover says what the number is; the column is never totalled.
 */
function AvoidedValueCell({ row }: { row: RepairChain }) {
  if (row.verdictAvoidedValue === undefined) {
    return <span className="text-muted-foreground">—</span>
  }
  return (
    <span
      className="text-[12.5px] font-semibold whitespace-nowrap text-foreground"
      title="What this decision would have avoided spending. Avoided cost, not money recovered — the purchase went ahead. No currency is applied: the prices behind it are not all in one."
    >
      {i08Quantity(row.verdictAvoidedValue)}
    </span>
  )
}

/**
 * Whether the reservation assistant raised the line, as its own tag
 * (9-Dec-2026). Its own column so the verdict column carries only the verdict,
 * and so the register can be filtered to one or the other.
 *
 * Every row reads Non-AI today. That is the finding, not a fault: nobody has
 * raised a repair through the assistant, and no reservation raises a new
 * purchase at all. A backend that predates the column sends nothing, and the
 * cell is then blank rather than claiming Non-AI it was never told.
 */
function AssistantUseTag({ use }: { use?: string }) {
  if (!use) return null
  const ai = use === "AI"
  return (
    <span
      className={cn(
        "inline-flex min-h-[22px] items-center rounded-md border px-2 py-0.5 text-xs leading-tight font-semibold",
        ai
          ? "border-i08-good-border bg-i08-good-tint text-i08-good-ink"
          : "border-border bg-muted-foreground/10 text-muted-foreground",
      )}
      title={
        ai
          ? "Raised through the reservation assistant"
          : "Raised directly in SAP, without the assistant"
      }
    >
      {use}
    </span>
  )
}

function LineTypeTag({ lineType }: { lineType?: RegisterLineType }) {
  const purchase = lineType === "NEW_PURCHASE"
  return (
    <span
      className={cn(
        // Wraps rather than clips. A fixed-layout table cuts anything past
        // the column, so "Sent for repair" on a narrow window lost its end
        // silently; two short lines are worse-looking and better.
        "inline-flex min-h-[22px] items-center rounded-md border px-2 py-0.5 text-xs leading-tight font-semibold",
        purchase
          ? "border-border bg-muted-foreground/10 text-muted-foreground"
          : "border-accent-foreground/20 bg-accent text-accent-foreground",
      )}
    >
      {purchase ? "New purchase" : "Sent for repair"}
    </span>
  )
}

/**
 * The "+" at the end of the header row: adds and removes the optional columns,
 * as the "Columns" button above the table did until 3-Nov-2026. Its badge
 * says how many are on.
 */
function ColumnPicker({
  columns,
  onToggle,
}: {
  columns: OptionalColumn[]
  onToggle: (column: OptionalColumn, on: boolean) => void
}) {
  return (
    <PopoverButton label="Add or remove columns" icon={<Plus />} badge={columns.length || undefined} align="end" iconOnly>
      <p className="mb-2 text-[12.5px] text-muted-foreground">
        Always shown: material, repair PR, plant, vendor, department, stage, expected back, days open and
        declaration.
      </p>
      {OPTIONAL_COLUMNS.map((column) => (
        <label key={column.value} className="flex cursor-pointer items-center gap-2.5 rounded-md px-1 py-1.5 text-sm hover:bg-muted">
          <input
            type="checkbox"
            className="size-4 accent-[var(--primary)]"
            checked={columns.includes(column.value)}
            onChange={(event) => onToggle(column.value, event.target.checked)}
          />
          {column.label}
        </label>
      ))}
    </PopoverButton>
  )
}

/** Keeps the extra columns on when moving between pages. */
function withColumns(href: string, columns: string[]): string {
  if (columns.length === 0) return href
  return `${href}${href.includes("?") ? "&" : "?"}cols=${columns.join(",")}`
}
