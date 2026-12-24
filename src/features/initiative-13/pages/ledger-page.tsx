import { redirect } from "next/navigation"
import { connection } from "next/server"
import { Clock, HandCoins, ListChecks, MessagesSquare, PiggyBank, Rows3, Scale, Unlink } from "lucide-react"

import { TablePagination } from "@/components/shared/table-pagination"
import { DataUpdatedNote } from "@/features/initiative-13/components/data-updated-note"
import { UtilizationLedgerTable } from "@/features/initiative-13/components/ledger-table"
import { LoadFailure } from "@/features/initiative-13/components/load-states"
import { KpiCard } from "@/features/initiative-13/components/ui/kpi-card"
import { SegmentedBar, type BarSegment } from "@/features/initiative-13/components/ui/progress-bar"
import { TONE_FILL } from "@/features/initiative-13/components/ui/tones"
import { InfoChip, OarPageHeader, OarScope, ToolbarRow } from "@/features/initiative-13/components/ui/oar-scope"
import { SegmentedTabs } from "@/features/initiative-13/components/ui/segmented-tabs"
import { SheetExport } from "@/features/initiative-13/components/sheet-export"
import { I13UrlFilters } from "@/features/initiative-13/components/url-filters"
import { ReservationLedgerTable } from "@/features/initiative-13/components/reservation-ledger-table"
import {
  loadLiveLedger,
  loadLiveReservationLedger,
  loadReservationsImportSummary,
} from "@/features/initiative-13/data/live-loaders"
import {
  isVerdictFilter,
  rand,
  VERDICT_FILTER_LABELS,
  VERDICT_FILTERS,
  type ImportSummary,
} from "@/features/initiative-13/utils/reservation-assessment"
import { periodText } from "@/features/initiative-13/utils/created-range"
import { percentLabel } from "@/features/initiative-13/utils/oar-display"
import { pageHref, type I13SearchParams } from "@/features/initiative-13/utils/search-params"
import { formatApiDate, formatApiDateTime } from "@/lib/api/format"
import { getSession } from "@/lib/api/assistant"
import { sessionIdentity } from "@/lib/assistant/trace-format"
import { DEFAULT_PAGE_SIZE, pageCountOf } from "@/lib/pagination"
import { cn, formatCount } from "@/lib/utils"

/**
 * How the lines are stitched, over every matching line (from `/ledger/counts`).
 * The issued / part-issued / not-issued split is not counted by the backend,
 * so the bar shows what is: the linkage the ledger reached.
 */
const LINKAGE_SEGMENTS: { key: string; label: string; tone: BarSegment["tone"] }[] = [
  { key: "FULL_CHAIN", label: "Full chain", tone: "healthy" },
  { key: "RESERVATION_LINKED", label: "Has reservation", tone: "primary" },
  { key: "PR_ONLY", label: "PR only", tone: "neutral" },
  { key: "UNMATCHED", label: "Unmatched", tone: "caution" },
]

/**
 * The period a headline count covers (user review, Dec 2026: "the reference for
 * 280,298 and 298,086 is not clear"). With no created dates picked it is every
 * date the SAP data holds, which is said outright with how to narrow it.
 */
function LinkageBreakdown({ counts, total }: { counts: Record<string, number>; total: number }) {
  const segments = LINKAGE_SEGMENTS.map((s) => ({ ...s, count: counts[s.key] ?? 0 }))
  return (
    <div className="mt-2 flex flex-col gap-2.5">
      <SegmentedBar segments={segments} label="Procurement lines by linkage" className="h-3" />
      <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
        {segments.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <span aria-hidden className={cn("size-2 rounded-full", TONE_FILL[s.tone])} />
            <span className="text-foreground">{s.label}</span>
            <span className="text-muted-foreground tabular-nums">
              {formatCount(s.count)} · {percentLabel(s.count, total)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

const PATH = "/oar-utilization/ledger"

/**
 * The served data was built before created dates were stored (the backend
 * says so on a filtered request), so a created-date range matches nothing
 * however wide it is. Said, rather than shown as an empty table.
 */
function CreatedDatesPending() {
  return (
    <p role="status" className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-foreground">
      Created dates arrive with the next data refresh. Until then the created-date filter finds nothing — clear it to
      see every line.
    </p>
  )
}

/**
 * The Utilization Ledger (FR-5).
 *
 * An async server component, and async only so it can fetch — the same split
 * Initiative 8's register uses:
 *
 *   this page                 fetches, on the server, once
 *   UtilizationLedgerTable    "use client", filters rows it is handed
 *
 * It replaces a `"use client"` page that fetched through `useI13Query` after
 * hydration. Three things follow from the move, and the third is the one that
 * matters beyond this screen:
 *
 *   - no request waterfall: the HTML arrives with the rows in it;
 *   - the plant/material filters live in the URL, so a filtered ledger is a
 *     link somebody can send; and
 *   - `router.refresh()` now works. Against the old page it did nothing at all,
 *     because the rows lived in `useState` inside a client component — which is
 *     why an assistant session could never update anything here.
 *
 * **Live-only, with no fixture fallback.** A ledger of invented document chains
 * is worse than an honest failure: the point of the screen is that the chain is
 * what SAP actually recorded.
 */
export async function UtilizationLedgerPage({
  searchParams,
}: {
  searchParams: I13SearchParams
}) {
  // Opt out of static prerendering. Without it `next build` fetches the ledger
  // once, bakes it into HTML, and serves whatever the data looked like at build
  // time forever -- so a reservation raised afterwards never appears.
  await connection()

  // Reservations first (UAT, 18-Nov-2026): the plain ledger link opens it, and
  // Procurement lines is `?view=lines`. An old `?view=reservations` link still works.
  const reservationsView = searchParams.view !== "lines" || Boolean(searchParams.session)

  return reservationsView ? (
    <ReservationsView searchParams={searchParams} />
  ) : (
    <ProcurementView searchParams={searchParams} />
  )
}

/** Reservations | Procurement lines, keeping the current filters. */
function ViewToggle({ searchParams, active }: { searchParams: I13SearchParams; active: "lines" | "reservations" }) {
  const base = new URLSearchParams()
  if (searchParams.plant) base.set("plant", searchParams.plant)
  if (searchParams.material) base.set("material", searchParams.material)
  // The created range means the same on both tabs: when the item was created in SAP.
  if (searchParams.createdFrom) base.set("createdFrom", searchParams.createdFrom)
  if (searchParams.createdTo) base.set("createdTo", searchParams.createdTo)
  const reservations = base.toString()
  const lines = new URLSearchParams(base)
  lines.set("view", "lines")
  return (
    <SegmentedTabs
      label="Ledger view"
      tabs={[
        { href: `/oar-utilization/ledger${reservations ? `?${reservations}` : ""}`, label: "Reservations", active: active === "reservations" },
        { href: `/oar-utilization/ledger?${lines.toString()}`, label: "Procurement lines", active: active === "lines" },
      ]}
    />
  )
}

/**
 * The heading when the tab is opened from one session, quoted as the requester
 * saw it: a request line is `R…/n` (SAP carries the bare `R…`), only an older
 * single-material session is its own `S…` ID. The URL keeps the session ID --
 * it is what the filter matches on.
 */
async function sessionHeading(sessionId: string | undefined): Promise<string | null> {
  if (!sessionId) return null
  const identity = await getSession(sessionId)
    .then(sessionIdentity)
    .catch(() => null)
  if (identity?.requestId) {
    return `Reservations linked to request line ${identity.label} (item text ${identity.sapText}).`
  }
  return `Reservations whose item text carries session ${identity?.label ?? sessionId}.`
}

/**
 * The saving cards over prod's imported copy (`/i13/reservations-import/summary`),
 * with the list's own filters: what Non-AI reservations could have saved, what
 * the assistant saved, and how the Non-AI ones were judged.
 */
function SavingCards({ summary: t }: { summary: ImportSummary }) {
  const c = t.filterCounts
  return (
    <>
      <KpiCard
        accent="urgent"
        label="Could have saved (Non-AI)"
        icon={<PiggyBank className="size-3.5" aria-hidden />}
        value={rand(t.nonAiSavingValue)}
        hint={
          <>
            {formatCount(t.nonAiWithSaving)} Non-AI reservations bought new more than the assistant would have, and
            more than was used{t.nonAiUnpriced ? ` (${formatCount(t.nonAiUnpriced)} without a price)` : ""}.
          </>
        }
        title="Saving = (bought new − the larger of the assistant's quantity and what was used) × MBEW unit price; bought new = reserved − stock and open PO the day it was created."
      />
      <KpiCard
        accent="healthy"
        label="Saved with the assistant"
        icon={<HandCoins className="size-3.5" aria-hidden />}
        value={rand(t.aiSavingValue)}
        hint={
          <>
            {formatCount(t.aiWithSaving)} of {formatCount(t.aiItems)} assistant reservations: what the requester said
            they needed, less what was locked or reserved{t.aiUnpriced ? ` (${formatCount(t.aiUnpriced)} without a price)` : ""}.
          </>
        }
      />
      <KpiCard
        accent="urgent"
        label="We disagree"
        icon={<Scale className="size-3.5" aria-hidden />}
        value={formatCount(c.disagree)}
        hint={
          <>
            of {formatCount(t.nonAiItems)} Non-AI reservations. Covered by stock {formatCount(c.covered)} · No
            concern {formatCount(c["no-concern"])} · Not judged {formatCount(c["not-judged"])}
          </>
        }
      />
    </>
  )
}

/** Where the tab's rows come from, in place of the snapshot chip, while it shows prod's copy. */
function ImportNote({ summary: t }: { summary: ImportSummary }) {
  const asOf = t.sapAsOf ? `SAP data as of ${formatApiDate(t.sapAsOf)}` : "SAP date not recorded"
  const exported = t.exportedAt ? ` · exported ${formatApiDateTime(t.exportedAt)}` : ""
  return (
    <InfoChip icon={<Clock className="size-3.5" aria-hidden />}>
      {`${t.source === "prod" ? "Prod" : t.source} reservations · ${asOf}${exported}`}
    </InfoChip>
  )
}

/**
 * Server-paged: 105k reservation items is not a list to send to a browser, and
 * the route pages in SQL with a total.
 *
 * Prod's imported copy (15 Dec 2026): while the backend has one loaded, this
 * tab -- and only this tab -- shows prod's reservations, every filter working
 * on them and every row with its verdict and saving. A session's own
 * reservations (`?session=`, opened from a session here) stay on this
 * environment's ledger.
 */
async function ReservationsView({ searchParams }: { searchParams: I13SearchParams }) {
  const page = searchParams.page ?? 1
  const filters = {
    plant: searchParams.plant,
    material: searchParams.material,
    session: searchParams.session,
    reservation: searchParams.reservation,
    reservationStatus: searchParams.reservationStatus,
    issued: searchParams.issued,
    origin: searchParams.origin,
    createdFrom: searchParams.createdFrom,
    createdTo: searchParams.createdTo,
    requiredFrom: searchParams.requiredFrom,
    requiredTo: searchParams.requiredTo,
  }
  const verdict = isVerdictFilter(searchParams.verdict) ? searchParams.verdict : undefined
  // Off, failing or nothing loaded: the tab is the live ledger it always was.
  const summary = searchParams.session
    ? null
    : await loadReservationsImportSummary({ ...filters, verdict }).catch(() => null)
  const source = summary?.source
  const listFilters = { ...filters, source, verdict: source ? verdict : undefined }
  let live: Awaited<ReturnType<typeof loadLiveReservationLedger>> | null = null
  let sessionLabel: string | null = null
  let loadError: string | null = null
  try {
    ;[live, sessionLabel] = await Promise.all([
      loadLiveReservationLedger(listFilters, { page, pageSize: DEFAULT_PAGE_SIZE }),
      sessionHeading(searchParams.session),
    ])
  } catch (error) {
    loadError = error instanceof Error ? error.message : String(error)
  }
  // Past the end goes to the last page. Outside the try: redirect() throws.
  if (live?.total && page > pageCountOf(live.total, DEFAULT_PAGE_SIZE)) {
    redirect(pageHref(PATH, searchParams, pageCountOf(live.total, DEFAULT_PAGE_SIZE)))
  }

  return (
    <OarScope>
        <OarPageHeader
          title="Utilization Ledger"
          meta={summary ? <ImportNote summary={summary} /> : <DataUpdatedNote />}
          subtitle={
            sessionLabel ??
            (summary
              ? "Every prod OAR reservation item, newest created first, with the assistant session its item text (SGTXT) names. Non-AI rows carry the verdict on what the assistant would have suggested the day they were created; assistant rows, what it saved. Details opens the numbers."
              : "Every OAR reservation item, newest created first, with the assistant session its item text (SGTXT) names — the link from a reservation back to the advice given for it.")
          }
          actions={<SheetExport kind="reservations" total={live?.total} filters={listFilters} />}
        />
        {live && (
          <div className={cn("grid grid-cols-1 gap-4 md:grid-cols-2", summary && "xl:grid-cols-5")}>
            <KpiCard
              accent="primary"
              label="Total reservations"
              icon={<ListChecks className="size-3.5" aria-hidden />}
              value={formatCount(live.total ?? live.count)}
              hint={
                <>
                  {summary ? "Every prod OAR reservation item that matches the filters." : "Every OAR reservation item that matches the filters."}{" "}
                  {periodText(searchParams, "Created at (RESB-CRDAT)", summary ? undefined : "Required at")}
                </>
              }
            />
            <KpiCard
              accent="healthy"
              label="With an assistant session"
              icon={<MessagesSquare className="size-3.5" aria-hidden />}
              value={summary ? formatCount(summary.aiItems) : live.linkedCount === null ? "—" : formatCount(live.linkedCount)}
              hint={
                summary
                  ? `of the ${formatCount(summary.aiItems + summary.nonAiItems)} reservation items that match carry a session ID in their item text.`
                  : live.linkedCount === null
                    ? "Could not be counted just now; the table below is unaffected."
                    : `of the ${formatCount(live.total ?? live.count)} reservation items that match carry a session ID in their item text.`
              }
            />
            {summary && <SavingCards summary={summary} />}
          </div>
        )}

        <ToolbarRow>
          <ViewToggle searchParams={searchParams} active="reservations" />
          <I13UrlFilters
            className="flex-1"
            // Required by follows future lines (user review, Dec 2026); prod's imported copy keeps no requirement date.
            fields={[
              "plant", "material", "reservation", "origin", "reservationStatus", "issued", "created",
              ...(summary ? [] : (["required"] as const)), "verdict",
            ]}
            plants={live?.plantOptions}
            verdictOptions={
              summary ? VERDICT_FILTERS.map((value) => ({ value, label: VERDICT_FILTER_LABELS[value] })) : undefined
            }
          />
        </ToolbarRow>

        {live?.createdDatesMissing && <CreatedDatesPending />}

        {live === null ? (
          <LoadFailure what="reservation ledger" message={loadError} />
        ) : (
          <>
            <ReservationLedgerTable rows={live.rows} />
            <TablePagination
              page={page}
              pageSize={DEFAULT_PAGE_SIZE}
              total={live.total}
              count={live.count}
              noun="reservations"
              hrefFor={(p) => pageHref(PATH, searchParams, p)}
            />
          </>
        )}
    </OarScope>
  )
}

/**
 * Server-paged, newest first: 25 lines a page out of the whole OAR ledger
 * (~44k lines), with every filter -- plant, material and the two statuses --
 * applied by the backend. The header's numbers come from `/ledger/counts`, so
 * they describe every matching line rather than the lines on screen.
 */
async function ProcurementView({ searchParams }: { searchParams: I13SearchParams }) {
  const page = searchParams.page ?? 1
  // The try/catch wraps ONLY the fetch. Building JSX inside it would put the
  // render under the same handler as the request, so an error thrown while
  // rendering would be reported as a failed load -- the opposite of this page's
  // point about telling the two apart.
  let live: Awaited<ReturnType<typeof loadLiveLedger>> | null = null
  let loadError: string | null = null
  try {
    live = await loadLiveLedger(
      {
        plant: searchParams.plant,
        material: searchParams.material,
        procurementStatus: searchParams.procurementStatus,
        deliveryStatus: searchParams.deliveryStatus,
        document: searchParams.document,
        reservationCreated: searchParams.reservationCreated,
        createdFrom: searchParams.createdFrom,
        createdTo: searchParams.createdTo,
        poCreatedFrom: searchParams.poCreatedFrom,
        poCreatedTo: searchParams.poCreatedTo,
      },
      { page, pageSize: DEFAULT_PAGE_SIZE }
    )
  } catch (error) {
    loadError = error instanceof Error ? error.message : String(error)
  }
  // Past the end goes to the last page. Outside the try: redirect() throws.
  if (live?.total && page > pageCountOf(live.total, DEFAULT_PAGE_SIZE)) {
    redirect(pageHref(PATH, searchParams, pageCountOf(live.total, DEFAULT_PAGE_SIZE)))
  }

  const unmatched = live?.linkageCounts.UNMATCHED ?? 0
  const totalLines = live ? (live.total ?? live.count) : 0

  return (
    <OarScope>
        <OarPageHeader
          title="Utilization Ledger"
          meta={<DataUpdatedNote />}
          subtitle="Every OAR procurement line, newest first, followed from PR through goods receipt."
          actions={
            <SheetExport
              kind="procurementLines"
              total={live?.total}
              filters={{
                plant: searchParams.plant,
                material: searchParams.material,
                procurementStatus: searchParams.procurementStatus,
                deliveryStatus: searchParams.deliveryStatus,
                document: searchParams.document,
                reservationCreated: searchParams.reservationCreated,
                createdFrom: searchParams.createdFrom,
                createdTo: searchParams.createdTo,
                poCreatedFrom: searchParams.poCreatedFrom,
                poCreatedTo: searchParams.poCreatedTo,
              }}
            />
          }
        />

        {live && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <KpiCard
              accent="primary"
              label="Total procurement lines"
              icon={<Rows3 className="size-3.5" aria-hidden />}
              value={formatCount(totalLines)}
              hint={
                <>
                  <span>
                    Every OAR PR / PO line that matches the filters.{" "}
                    {periodText(searchParams, "PR created at (EBAN-BADAT)", undefined, "PO created at (EKKO-AEDAT)")}
                  </span>
                  <LinkageBreakdown counts={live.linkageCounts} total={totalLines} />
                </>
              }
            />
            <KpiCard
              accent="caution"
              label="Unmatched lines"
              icon={<Unlink className="size-3.5" aria-hidden />}
              value={formatCount(unmatched)}
              hint={
                <>
                  <span className="font-semibold text-warning">{percentLabel(unmatched, totalLines)} of total</span> —
                  these could not be stitched together, so they are shown as unmatched rather than inferred.
                </>
              }
            />
          </div>
        )}

        <ToolbarRow>
          <ViewToggle searchParams={searchParams} active="lines" />
          <I13UrlFilters
            className="flex-1"
            fields={["plant", "material", "document", "deliveryStatus", "reservationCreated", "created", "poCreated"]}
            createdLabel="PR created at"
            plants={live?.plantOptions}
          />
        </ToolbarRow>

        {live?.createdDatesMissing && <CreatedDatesPending />}

        <p className="text-sm text-muted-foreground">
          Stock bought for this material, as SAP recorded it: PR, PO and goods receipt. SAP records goods issues
          against reservations, not PO lines, so what was issued is on the Reservations tab. A line raised by a
          reservation links to it. PR created at is the PR&apos;s date (EBAN-BADAT); PO created at is the PO&apos;s (EKKO-AEDAT), each with its own filter.
        </p>

        {live === null ? (
          // Shown as a failure, never as an empty table. "No reservations" and
          // "cannot reach the server" must not look alike.
          <LoadFailure what="utilization ledger" message={loadError} />
        ) : (
          <>
            <UtilizationLedgerTable entries={live.rows} />
            <TablePagination
              page={page}
              pageSize={DEFAULT_PAGE_SIZE}
              total={live.total}
              count={live.count}
              noun="ledger lines"
              hrefFor={(p) => pageHref(PATH, searchParams, p)}
            />
          </>
        )}
    </OarScope>
  )
}
