"use client"

import Link from "next/link"
import { useSyncExternalStore, type ReactNode } from "react"
import {
  Calendar,
  Check,
  CircleCheck,
  ClipboardList,
  Clock,
  Copy,
  FileClock,
  SquarePen,
  TriangleAlert,
  Truck,
  Warehouse,
} from "lucide-react"
import { toast } from "sonner"

import type { TimelineEvent } from "@/components/shared/timeline"
import { buttonVariants } from "@/components/ui/button"
import { InfoPopover } from "@/features/initiative-8/components/kit/info-popover"
import { Card, Dot, I08Page, type Crumb } from "@/features/initiative-8/components/kit/page"
import { Actor, StatusDot } from "@/features/initiative-8/components/kit/status"
import { REGISTER_RETURN_KEY } from "@/features/initiative-8/components/repair-register-table"
import { REGISTER_PATH } from "@/features/initiative-8/data/live-register"
import { isRepairRequestId } from "@/features/initiative-8/data/live-repair-detail"
import type {
  RepairChain,
  RepairVerdictFigures,
  RepairVerdictTable,
} from "@/features/initiative-8/types/repair"
import { conditionLabel, i08Date, i08Quantity, isUnsigned, plural, stageLabel } from "@/features/initiative-8/utils/format"
import {
  NO_PR_TEXT,
  NO_PR_TITLE,
  NO_RESERVATION_TITLE,
  NO_USER_TEXT,
  closedLineText,
  hasNoPr,
  hasNoReservation,
  poCreatedBy,
  prRaisedBy,
  registerCreatedBy,
  registerRequester,
  reservationLabel,
  type Person,
} from "@/features/initiative-8/utils/sap-user"
import { NO_PO_YET, repairRequestBanner, requesterText } from "@/features/initiative-8/utils/repair-request"
import { declarationDisplay, declarationLinkLabel } from "@/features/initiative-8/utils/declaration"
import {
  hasNoDueDate,
  isOpenRepair,
  isPrOnly,
  isRepairOverdue,
  vendorLabel,
} from "@/features/initiative-8/utils/status"
import type { MaterialHistoryRow } from "@/features/initiative-8/data/live-repair-detail"
import { cn, formatMoney } from "@/lib/utils"

export type RepairDetailPageProps = {
  repairId: string
  /**
   * The line and its lifecycle, fetched by the route. Absent means the backend
   * answered and has no such line, which renders the not-found state.
   */
  detail?: {
    chain: RepairChain
    timeline: TimelineEvent[]
    history?: MaterialHistoryRow[]
  }
  /** Set when the fetch failed. Rendered as a failure, never as "not found". */
  loadError?: string | null
}

const noSubscription = () => () => {}

/** The register as it was left, read from this tab's session. */
function storedRegisterHref(): string {
  try {
    return window.sessionStorage.getItem(REGISTER_RETURN_KEY) ?? REGISTER_PATH
  } catch {
    // Storage can be blocked; the plain register is the right fallback.
    return REGISTER_PATH
  }
}

/** Where the breadcrumb goes back to: the register as it was left. */
function useRegisterHref(): string {
  return useSyncExternalStore(noSubscription, storedRegisterHref, () => REGISTER_PATH)
}

/**
 * One repair line -- I08_Live_UI_Redesign_Plan.md, L3 and Q8.
 *
 * A breadcrumb back to the register as it was left (it had no way back but the
 * browser's). Lateness said once, in the banner; each fact once.
 *
 * Read-only since 3-Nov-2026: a declaration is made in the reservation
 * assistant, so the page offers no Declare or Amend, and the "Exceptions on
 * this line" and "Justification" cards went with the exception queue (the
 * reasons for buying new are on the Justifications page).
 *
 * The timeline reads plainly: a recorded step is filled, a step SAP does not
 * record is hollow and grey, and red means late. The colours used to run the
 * other way, with the one real event in grey. The SAP evidence behind each
 * step -- which document, which movement -- is behind its ⓘ.
 *
 * A PR raised for repair with no PO yet (a PR row, `PR-{BANFN}-{BNFPO}`, since
 * 27-Oct-2026) has no vendor and no return date: it says "No PO yet" in a
 * banner and its timeline starts at "PR raised", with "Repair PO raised" still
 * to come.
 *
 * A Historical line (raised before declarations began, 27-Oct-2026) waits for
 * nothing: its declaration step says so in grey.
 */
export function RepairDetailPage({
  repairId,
  detail,
  loadError = null,
}: RepairDetailPageProps) {
  const registerHref = useRegisterHref()
  const crumbs: Crumb[] = [
    { label: "Repairable Spares", href: "/repairable-spares" },
    { label: "Repair Register", href: registerHref },
    { label: repairId },
  ]
  const chain = detail?.chain

  if (loadError) {
    // NOT the not-found state: a line that does not exist and a backend that
    // cannot be reached are different answers.
    return (
      <I08Page crumbs={crumbs} title={`Repair ${repairId}`}>
        <div role="alert" className="mt-6 rounded-xl border border-i08-crit-border bg-i08-crit-tint p-8 text-center text-sm">
          <p className="font-medium text-foreground">This repair could not be loaded.</p>
          <p className="mt-1 text-muted-foreground">{loadError}</p>
          <p className="mt-3 text-[13px] text-muted-foreground">
            This is not a missing repair, it is a failed request. Try again in a minute.
          </p>
        </div>
      </I08Page>
    )
  }

  if (!chain || !detail) {
    // A repair request leaves the register when its PO is raised (the PO line
    // takes its place) or when SAP closes it -- a different story from a PO
    // line, so a different sentence.
    const request = isRepairRequestId(repairId)
    return (
      <I08Page crumbs={crumbs} title="Repair not found">
        <div className="mt-6 flex flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-card px-6 py-14 text-center">
          <p className="text-[15px] font-semibold text-foreground">
            No open {request ? "repair PR" : "repair line"} &ldquo;{repairId}&rdquo;
          </p>
          <p className="max-w-md text-[13.5px] text-muted-foreground">
            {request
              ? "This PR now has a PO, or SAP has closed it. Search the register for its PR number to find the PO line."
              : "The register lists only the repair lines SAP still has open. This one may since have been marked delivery completed, blocked or deleted in SAP."}
          </p>
          <Link href={registerHref} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "mt-1 px-3.5")}>
            Back to the register
          </Link>
        </div>
      </I08Page>
    )
  }

  const late = chain.daysRemainingInRepair !== undefined && chain.daysRemainingInRepair < 0 ? -chain.daysRemainingInRepair : 0
  // SAP has settled a closed line, so it is not late and nobody needs to
  // chase its vendor -- the banners below are all about work in flight
  // (24-Nov-2026).
  const closed = chain.lineStatus === "CLOSED"
  const received = closed && chain.qtyUnderRepair === 0
  const overdue = !closed && isRepairOverdue(chain)
  // No PO yet: nothing to declare against, no vendor to chase, no date agreed.
  const requested = isPrOnly(chain)
  const isPurchase = chain.lineType === "NEW_PURCHASE"
  // No requisition behind the line at all, which is not the same as one whose
  // date SAP never sent -- see hasNoPr. Both the Repair PR row and the date
  // below it read off this.
  const noPr = hasNoPr(chain)
  const banner = requested ? repairRequestBanner(chain) : null
  // The split only when the backend knows it: false means only the total is
  // known, and the total is then what the page shows.
  const stockSplit =
    chain.stockConditionKnown !== false && (chain.usableStock !== undefined || chain.damagedStock !== undefined)

  return (
    <I08Page
      crumbs={crumbs}
      title={chain.material.description}
      summary={
        <>
          <span className="inline-flex items-center gap-0.5">
            <span className="font-mono text-[14px] font-medium text-foreground">{chain.material.materialCode}</span>
            <CopyButton value={chain.material.materialCode} label="material number" />
          </span>
          <Dot />
          <span>
            {chain.plant.name}
            {chain.plant.plantId !== "—" ? ` (${chain.plant.plantId})` : ""}
          </span>
          <Dot />
          <span>{requested ? NO_PO_YET : vendorLabel(chain)}</span>
        </>
      }
    >
      {banner && (
        <Banner tone="info" icon={<FileClock className="mt-0.5 size-[18px] shrink-0" />}>
          <b className="font-semibold">{banner.lead}</b> {banner.rest}
        </Banner>
      )}
      {overdue && (
        <Banner tone="crit" icon={<Clock className="mt-0.5 size-[18px] shrink-0" />}>
          <b className="font-semibold">{late ? `${plural(late, "day")} late.` : "Late."}</b> Expected back{" "}
          {chain.expectedReturn ?? "on an unrecorded date"}. Follow up with {vendorLabel(chain)}.
        </Banner>
      )}
      {closed && (
        <Banner tone="info" icon={<Check className="mt-0.5 size-[18px] shrink-0" />}>
          <b className="font-semibold">{received ? "Received." : "Closed in SAP."}</b>{" "}
          {received
            ? "The units came back and SAP marked the line Delivery completed. It is here as history, not as work in hand."
            : "SAP marked the line Delivery completed with nothing received against it — a buyer closed it rather than a goods receipt doing so."}
        </Banner>
      )}
      {!closed && !overdue && !requested && hasNoDueDate(chain) && isOpenRepair(chain) && (
        // Its own state, not "on time": nobody agreed a return date, so there
        // is nothing to be late against and nothing will chase it.
        <Banner tone="warn" icon={<Calendar className="mt-0.5 size-[18px] shrink-0" />}>
          <b className="font-semibold">No return date agreed.</b> This line can never read as late, so nothing will
          chase it.{chain.daysOpen !== undefined && ` It has been open ${plural(chain.daysOpen, "day")}.`}
        </Banner>
      )}
      {chain.declarationStatus === "Flagged" && (
        <Banner tone="crit" icon={<TriangleAlert className="mt-0.5 size-[18px] shrink-0" />}>
          <b className="font-semibold">Sent for repair against the assessment.</b> The part was declared{" "}
          {conditionLabel(chain.condition).toLowerCase()}, and the repair went ahead. Confirm the decision with whoever
          declared it.
        </Banner>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1.5 text-sm text-muted-foreground">
        <span>
          Stage <b className="font-medium text-foreground">{stageLabel(chain.repairStatus)}</b>
          {chain.daysInCurrentStage !== undefined ? `, for ${plural(chain.daysInCurrentStage, "day")}` : ""}
        </span>
        {/* A closed line is not open (7-Dec-2026): it says what became of it. */}
        <span title={chain.daysOpen === undefined ? "Raised from no requisition, so there is no date to count from. Not a missing value." : undefined}>
          {closed
            ? closedLineText(chain)
            : chain.daysOpen === undefined
              ? "Open, no date to count from"
              : `Open ${plural(chain.daysOpen, "day")}`}
        </span>
        <span className="inline-flex items-center gap-1.5">
          Declaration
          <StatusDot tone={declarationDisplay(chain.declarationStatus).tone}>
            <span title={declarationLinkLabel(chain.declarationLink) ?? declarationDisplay(chain.declarationStatus).hint}>
              {declarationDisplay(chain.declarationStatus).label}
            </span>
          </StatusDot>
        </span>
        {chain.declarationSessionId && (
          // The session whose R-reference links the declaration to this line.
          <Link
            href={`/assistant/sessions/${encodeURIComponent(chain.declarationSessionId)}`}
            className="font-medium text-i08-link hover:underline"
          >
            {chain.declarationSessionReference && chain.declarationSessionReference !== chain.declarationSessionId
              ? `Requested in request line ${chain.declarationSessionReference}`
              : `Requested in assistant session ${chain.declarationSessionId}`}
          </Link>
        )}
      </div>

      <div className="mt-5 grid items-start gap-4 xl:grid-cols-[1.15fr_1fr]">
        <Card className="px-5 pt-4.5 pb-5">
          <h2 className="text-[15.5px] font-semibold text-foreground">Repair progress</h2>
          <p className="mt-0.5 mb-4 text-[13px] text-muted-foreground">From the SAP documents on this line.</p>
          <RepairTimeline chain={chain} stages={detail.timeline} />
        </Card>

        <div className="flex flex-col gap-4">
          <Card className="px-5 pt-4.5 pb-5">
            <h2 className="text-[15.5px] font-semibold text-foreground">Facts</h2>
            <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3.5">
              {/* The documents first, each beside who created it (user,
                  8-Dec-2026): reservation, PR, PO -- the order a repair
                  happens in -- then everything else. The people are the ERNAM
                  / USNAM codes as SAP holds them, except on an assistant line,
                  which shows who used the assistant.

                  A line with no reservation behind it (a repair raised
                  straight as a PR) reads NA, as the register does: nothing
                  can be there. A new purchase hides the reservation facts
                  altogether -- a fact that is not there asks no question,
                  where a row reading NA invites one. */}
              {!isPurchase && (
                <>
                  <Fact label="Reservation">
                    {chain.reservation ? (
                      <span className="font-mono text-[13.5px]" title="SAP: RESB-RSNUM / RSPOS">
                        {reservationLabel(chain)}
                      </span>
                    ) : (
                      <Faint title={NO_RESERVATION_TITLE}>NA</Faint>
                    )}
                  </Fact>
                  <Fact label="Reservation created by">
                    <PersonFact
                      na={hasNoReservation(chain)}
                      person={registerCreatedBy(chain)}
                      title={
                        chain.declarationSessionId && chain.createdByUser
                          ? "Signed in to Spares AI when the assistant was used for this line."
                          : "Who created the reservation in SAP (RESB-USNAM)."
                      }
                      emptyTitle="Who created the reservation (RESB-USNAM). SAP sent none on this one."
                    />
                  </Fact>
                </>
              )}
              {/* A line with no requisition rendered an EMPTY cell here until
                  11-Dec-2026 -- the backend sends documentNumber "" and
                  docRef returned "". A blank reads as a field somebody forgot;
                  it is the commonest shape on the new-purchase half. */}
              <Fact label="Repair PR">
                {noPr ? (
                  <Faint title={NO_PR_TITLE}>{NO_PR_TEXT}</Faint>
                ) : (
                  <span className="font-mono text-[13.5px]">{docRef(chain.repairPR)}</span>
                )}
              </Fact>
              <Fact label="PR raised by">
                <PersonFact
                  person={prRaisedBy(chain.raisedBy, chain.raisedByName)}
                  title="SAP user who keyed the requisition in (EBAN-ERNAM), named from SAP's user master. Not necessarily who wanted the part."
                  emptyTitle="SAP sent no user on this requisition (EBAN-ERNAM)."
                />
              </Fact>
              <Fact label="Repair PO">
                {chain.repairPO ? <span className="font-mono text-[13.5px]">{docRef(chain.repairPO)}</span> : <Faint>Not yet raised</Faint>}
              </Fact>
              <Fact label="PO created by">
                {chain.repairPO ? (
                  <PersonFact
                    person={poCreatedBy(chain.poCreatedBy, chain.poCreatedByName)}
                    title="SAP user who created the purchase order (EKKO-ERNAM), named from SAP's user master."
                    emptyTitle="SAP sent no user on this purchase order (EKKO-ERNAM), or its header is older than the extract."
                  />
                ) : (
                  <Faint title="No purchase order yet, so nobody has created one.">No PO yet</Faint>
                )}
              </Fact>
              {!isPurchase && (
                <>
                  {/* "Created", not a base date. RESB.CRDAT is RKPF-RSDAT
                      only for a manual reservation; for an order component --
                      which most repair reservations are -- it is the
                      maintenance order's creation date. */}
                  <Fact label="Reservation created">
                    {!chain.reservation ? (
                      <Faint title={NO_RESERVATION_TITLE}>NA</Faint>
                    ) : chain.reservationDate ? (
                      <span title="RESB-CRDAT. The maintenance order's creation date where the reservation is an order component.">
                        {i08Date(chain.reservationDate)}
                      </span>
                    ) : (
                      <Faint title="RESB-CRDAT. SAP sent no creation date on this reservation.">Not recorded</Faint>
                    )}
                  </Fact>
                  <Fact label="Requester">
                    <PersonFact
                      na={hasNoReservation(chain)}
                      person={registerRequester(chain)}
                      emptyText={chain.declarationSessionId ? undefined : NO_USER_TEXT}
                      title={
                        chain.declarationSessionId
                          ? "As typed in the assistant's Requester box."
                          : "SAP's goods recipient (RESB-WEMPF) on the reservation, as typed in SAP."
                      }
                      emptyTitle={
                        chain.declarationSessionId
                          ? "Raised through the assistant, but no name was typed in its Requester box."
                          : "SAP's goods recipient (RESB-WEMPF) is blank on this reservation."
                      }
                    />
                  </Fact>
                </>
              )}
              {/* AFNAM is the department code on a repair PR and a desk tag
                  (REP, GINCO, OAR) on a new-buy one, so the label changes with
                  the row rather than calling a desk a department. */}
              <Fact label={isPurchase ? "Raised for" : "Department"} wrap>
                {chain.requester ? (
                  <span title={requesterText(chain)}>
                    <span className="font-mono text-[13.5px]">{chain.requester}</span>
                    {chain.requesterName && ` · ${chain.requesterName}`}
                  </span>
                ) : (
                  <Faint>Not recorded</Faint>
                )}
              </Fact>
              {/* Was `requested ? "PR raised on" : "Open since"` over
                  `poIssuedAt ?? raisedAt` until 11-Dec-2026, so every PO row
                  showed the PO header's date (EKKO.AEDAT) under a label about
                  being open -- a different question from the one it looked
                  like it was answering, and never the PR's date even though
                  the PR is two rows above. Ruled by the user: show when the
                  part was asked for, on every row, or say why there is none.

                  The PO's own date is still on the page, in the timeline.

                  NB the old value was the PO HEADER date whatever the code
                  looked like. `raisedAt` reads EKPO.ERDAT and falls back to
                  the header, and SAP does not send ERDAT at all -- it is not
                  among raw_ekpo's 20 columns, so the view serves it null on
                  all 543,308 rows (checked 11-Dec-2026). `poIssuedAt` and
                  `raisedAt` are therefore the same date on every PO line, and
                  "Days open" counts from it too. */}
              <Fact label="PR raised on">
                {chain.prRaisedAt ? (
                  <span title="EBAN-BADAT: the day the requisition was raised in SAP.">
                    {chain.prRaisedAt}
                  </span>
                ) : noPr ? (
                  <Faint title={NO_PR_TITLE}>{NO_PR_TEXT}</Faint>
                ) : (
                  // Nothing on the 2-Dec-2026 copy reaches this: BADAT is set
                  // on all 12,769 in-scope 80-series PRs. Kept because 0 today
                  // is not 0 forever, and a PR whose date went missing is a
                  // feed gap -- which is what this wording means.
                  <Faint title="EBAN-BADAT. This line has a PR, but SAP sent no date on it.">
                    Not recorded
                  </Faint>
                )}
              </Fact>
              {/* Usable and damaged have to land on ONE row -- they are read
                  against each other. "Under repair" sat between them and the
                  pair fell across two rows, so it moved below them
                  (10-Dec-2026). */}
              {stockSplit ? (
                // Usable and damaged, as the assistant shows them, when the
                // backend knows the split; the total alone when it does not.
                <>
                  <Fact label="Usable stock">
                    {chain.usableStock !== undefined ? i08Quantity(chain.usableStock) : <Faint>Not recorded</Faint>}
                  </Fact>
                  <Fact label="Damaged stock">
                    {chain.damagedStock !== undefined ? i08Quantity(chain.damagedStock) : <Faint>Not recorded</Faint>}
                  </Fact>
                </>
              ) : (
                <Fact label="Stock on hand">
                  {chain.stockOnHand !== undefined ? i08Quantity(chain.stockOnHand) : <Faint>Not recorded</Faint>}
                </Fact>
              )}
              {/* Three numbers, not one (user, 11-Dec-2026). "Under repair"
                  alone could not tell a line that came back from one SAP shut
                  with nothing received -- both read 0 once Outstanding is
                  zeroed on a closed line. Received is what separates them.

                  Three facts replace one, so the grid stays even and keeps no
                  hole (the 10-Dec-2026 fix). */}
              <Fact label="Ordered">
                {chain.orderedQty ? (
                  i08Quantity(chain.orderedQty)
                ) : (
                  <Faint title="No purchase order on this line yet, so nothing has been ordered.">
                    Not ordered yet
                  </Faint>
                )}
              </Fact>
              <Fact label="Received">
                {chain.receivedQty === undefined ? (
                  <Faint>Not recorded</Faint>
                ) : (
                  i08Quantity(chain.receivedQty)
                )}
              </Fact>
              {/* "Outstanding", not "Under repair": the same column covers new
                  purchases, where nothing is being repaired. */}
              <Fact label="Outstanding">
                <span
                  title={
                    closed
                      ? "SAP has closed this line, so nothing more is expected. Compare Ordered with Received to see what came back."
                      : "Ordered less received: what has still to come."
                  }
                >
                  {i08Quantity(chain.qtyUnderRepair)}
                </span>
              </Fact>
              <Fact label="Reorder point">
                {chain.reorderPoint !== undefined ? i08Quantity(chain.reorderPoint) : <Faint>Not recorded</Faint>}
              </Fact>
              {/* Unknown when the PO line has no net price: R 0.00 would read as a free repair.
                  In the PO's own currency, and a placeholder price is named as one. */}
              <Fact label="Repair cost">
                {chain.repairCost !== undefined ? (
                  formatMoney(chain.repairCost, chain.repairCostCurrency)
                ) : chain.repairCostPlaceholder !== undefined ? (
                  <Faint>
                    Placeholder price on the PO ({formatMoney(chain.repairCostPlaceholder, chain.repairCostCurrency)})
                  </Faint>
                ) : (
                  <Faint>{requested ? NO_PO_YET : "No price on the PO"}</Faint>
                )}
              </Fact>
              {/* 0 is what SAP holds when nobody set a planned delivery time:
                  "0 days" would read as a new unit arriving at once. */}
              <Fact label="New-unit lead time">
                {chain.newUnitLeadTimeDays === undefined ? (
                  <Faint>Not recorded</Faint>
                ) : chain.newUnitLeadTimeDays === 0 ? (
                  <Faint>Not set in SAP</Faint>
                ) : (
                  plural(chain.newUnitLeadTimeDays, "day")
                )}
              </Fact>
              {/* No Criticality here since 10-Dec-2026, ruled off the screen.
                  It left the register's filters on 7-Dec and this was the last
                  place it still showed. The field is still served and still in
                  the export -- only the fact is gone. */}
            </dl>
          </Card>
        </div>
      </div>

      <WhatWeWouldHaveSaid row={chain} />
      <MaterialHistory rows={detail.history ?? []} material={chain.material.materialCode} />
    </I08Page>
  )
}

/**
 * What the register noticed about this part, and what says so.
 *
 * The green state is not filler. Most lines are fine -- 94% of decisions were
 * agreed in the 19-Nov-2026 backtest -- and a panel that appears only when
 * something is wrong leaves the reader of a good line wondering whether it was
 * checked at all. Saying "nothing to query" is the answer, not the absence of
 * one.
 *
 * The evidence under each signal is the point. Every one of these questions a
 * decision somebody made, and the first thing they will ask is "says who?".
 */
/**
 * What the assistant would have said on the day this line was raised, and
 * whether we stand behind the decision taken instead.
 *
 * Shown only where there is something to say. A line raised before the cutover
 * has no verdict and gets no card — an empty "we have no opinion" box on 7,000
 * historical rows would be noise.
 *
 * Distinct from "What the register noticed" below it, and the difference is
 * worth keeping: that card is about the PART at this plant, this one is about
 * THIS decision on the day it was taken. Same shape, different question.
 */
/**
 * The documents a finding was reached from (9-Dec-2026).
 *
 * The TL's ruling: "14 already ordered, across 2 line(s)" could be believed or
 * disbelieved and never checked. These are the orders, so a reader can take a
 * row into SAP and look at it.
 *
 * Every cell is formatted by the backend. Nothing here works a figure out --
 * a screen that recomputed a total would be a second place for it to be
 * wrong, and the one underneath is summed from the rows above it.
 */
function VerdictWorking({ table }: { table: RepairVerdictTable }) {
  if (table.rows.length === 0) return null

  return (
    <div className="mt-2.5 border-t border-foreground/10 pt-2.5">
      {/* Scrolls rather than wraps: six columns of document numbers and dates
          squeezed into a phone width turn every row into four lines. */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-[12.5px]">
          <thead>
            <tr className="text-left text-muted-foreground">
              {table.columns.map((column) => (
                <th key={column} className="pr-3 pb-1 font-medium whitespace-nowrap">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((cells, index) => (
              <tr key={`${cells[0]}-${index}`} className="border-t border-foreground/10">
                {cells.map((cell, cellIndex) => (
                  <td
                    key={cellIndex}
                    className={
                      cellIndex === 0
                        ? "py-1 pr-3 font-medium whitespace-nowrap text-foreground"
                        : "py-1 pr-3 text-foreground"
                    }
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.total ? (
        <p className="mt-1.5 text-[12.5px] font-semibold text-foreground">{table.total}</p>
      ) : null}
      {table.note ? (
        <p className="mt-1 text-[12.5px] text-muted-foreground">{table.note}</p>
      ) : null}
    </div>
  )
}

/**
 * The shelf and the order book as they stood the day the line was raised.
 *
 * These were stored from the first day the verdict existed and shown nowhere,
 * so the card could say "we disagree" without ever saying what it had looked
 * at (9-Dec-2026). They are a record, not an opinion: a rule change rewrites
 * the verdict over them and never touches them.
 */
function TheDaysFigures({ figures }: { figures: RepairVerdictFigures }) {
  const cells: Array<{ label: string; value: string; note?: string }> = [
    {
      label: "Stock on hand",
      value: i08Quantity(figures.stockOnDay),
      note: figures.stockIsFloor
        ? "The movement history ran out, so this is a floor, not a count"
        : figures.stockConditionUnknown
          ? "Damaged units on the shelf and no valuation type in SAP, so how many were usable cannot be known"
          : undefined,
    },
    {
      label: "Reorder point",
      value: i08Quantity(figures.reorderPoint),
      note: figures.reorderPoint ? undefined : "This part is not planned to one",
    },
    {
      label: "Already on order",
      value: figures.poDatingKnown
        ? `${i08Quantity(figures.openPoOnDay)}${
            figures.openPoLines ? ` on ${plural(figures.openPoLines, "line")}` : ""
          }`
        : "Unknown",
      note: figures.poDatingKnown
        ? figures.openPoAll && figures.openPoAll !== figures.openPoOnDay
          ? `${i08Quantity(figures.openPoAll)} was open in all; the rest was late or had no promised date`
          : undefined
        : "No order line of this part carried a creation date",
    },
  ]

  return (
    <div className="mt-3 rounded-lg border border-border bg-muted/30 px-4 py-3">
      <p className="text-[12.5px] font-semibold text-foreground">
        {figures.day ? `What we looked at, as at ${i08Date(figures.day)}` : "What we looked at"}
      </p>
      <div className="mt-2 grid gap-x-6 gap-y-2.5 sm:grid-cols-3">
        {cells.map((cell) => (
          <div key={cell.label}>
            <p className="text-[12px] text-muted-foreground">{cell.label}</p>
            <p className="text-[14px] font-semibold text-foreground">{cell.value}</p>
            {cell.note ? (
              <p className="mt-0.5 text-[11.5px] text-muted-foreground">{cell.note}</p>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  )
}

function WhatWeWouldHaveSaid({ row }: { row: RepairChain }) {
  const verdict = row.verdict
  if (!verdict || verdict === "Non-AI" || verdict === "NA") return null

  const findings = row.verdictFindings ?? []
  const disagrees = verdict === "We disagree"

  return (
    <Card className="mt-4 px-5 pt-4.5 pb-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="text-[15.5px] font-semibold text-foreground">What we would have said</h2>
        {/* The same ⓘ the register's column headers carry: where every figure
            on this card comes from in SAP, and how the money is worked out.
            Asked for 10-Dec-2026, before the card went in front of a client --
            the first question any of these findings invites is "says who?". */}
        <InfoPopover title="Where these figures come from" align="start">
          <p>
            <strong className="text-foreground">The day.</strong> The repair order&rsquo;s creation
            date (RESB-CRDAT) where one dated the line, otherwise the requisition date
            (EBAN-BADAT).
          </p>
          <p>
            <strong className="text-foreground">Stock on hand.</strong> MARD-LABST, unrestricted
            stock summed across every storage location at that plant. SAP keeps no history for it,
            so today&rsquo;s balance is taken and each movement (MSEG) posted on or after the day is
            undone. The table under the finding shows that sum.
          </p>
          <p>
            <strong className="text-foreground">Reorder point.</strong> MARC-MINBE at that plant,
            and only where it is maintained &mdash; 295 of 3,256 parts. It is read as it stands
            today; SAP keeps no history for it either.
          </p>
          <p>
            <strong className="text-foreground">Repair cost.</strong> EKPO-NETPR divided by
            EKPO-PEINH on the purchase order the requisition became.
          </p>
          <p>
            <strong className="text-foreground">New price.</strong> MBEW-VERPR divided by
            MBEW-PEINH, from the NEW valuation row where the part is split valuated. The R1.00
            placeholder is excluded, and a split part with no NEW row is left out rather than
            guessed at.
          </p>
          <p>
            <strong className="text-foreground">What it would have avoided.</strong> Enough on the
            shelf &mdash; the whole purchase, quantity &times; unit price. Repair dearer than new
            &mdash; the excess only, quantity &times; (repair &minus; new). No currency is applied:
            the purchase order is priced in the vendor&rsquo;s currency and MBEW in the
            plant&rsquo;s.
          </p>
        </InfoPopover>
        {/* Where the day's figures came from. An inference must never be read
            as a record, so the card says which it was rather than leaving the
            reader to assume. */}
        {row.verdictCaptured ? (
          <span className="text-[12px] text-muted-foreground">
            {row.verdictCaptured === "Captured"
              ? "Stock and open orders read when the line was raised"
              : "Stock and open orders worked back from today’s figures"}
          </span>
        ) : null}
      </div>

      {row.verdictFigures ? <TheDaysFigures figures={row.verdictFigures} /> : null}

      {verdict === "Awaiting price" ? (
        /* NOT the green tick. This line has not been judged yet -- its
           purchase order has not brought a price -- and a clean result is a
           thing we have not reached, not a thing we found. The figures above
           are real and are shown; the verdict over them is not. Caught
           9-Dec-2026, when those figures went on the card and sat directly
           above a tick saying nothing argued against the line. */
        <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-border bg-muted/40 px-4 py-3">
          <Clock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div>
            <p className="text-[14px] font-semibold text-foreground">{verdict}</p>
            <p className="mt-0.5 text-[13px] text-foreground">
              The figures above were taken down on the day. This line is waiting for its purchase
              order to bring a price before it is judged against what a new one costs.
            </p>
          </div>
        </div>
      ) : findings.length === 0 ? (
        <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-i08-good-border bg-i08-good-tint px-4 py-3">
          <CircleCheck className="mt-0.5 size-4 shrink-0 text-i08-good-ink" aria-hidden="true" />
          <div>
            <p className="text-[14px] font-semibold text-i08-good-ink">{verdict}</p>
            <p className="mt-0.5 text-[13px] text-foreground">
              Nothing about the stock on hand or the orders already running argues against this
              line.
            </p>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-2.5">
          {findings.map((finding) => (
            <div
              key={finding.code}
              className={
                disagrees
                  ? "rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3"
                  : "rounded-lg border border-i08-warn-border bg-i08-warn-tint px-4 py-3"
              }
            >
              <div className="flex items-start gap-2.5">
                <TriangleAlert
                  className={
                    disagrees
                      ? "mt-0.5 size-4 shrink-0 text-destructive"
                      : "mt-0.5 size-4 shrink-0 text-i08-warn-ink"
                  }
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p
                    className={
                      disagrees
                        ? "text-[14px] font-semibold text-destructive"
                        : "text-[14px] font-semibold text-i08-warn-ink"
                    }
                  >
                    {finding.headline}
                  </p>
                  <p className="mt-0.5 text-[13px] text-foreground">{finding.detail}</p>
                  {finding.evidence.length > 0 && (
                    <ul className="mt-2.5 border-t border-foreground/10 pt-2.5 text-[12.5px] text-muted-foreground">
                      {finding.evidence.map((line) => (
                        <li key={line} className="mt-1 first:mt-0">
                          {line}
                        </li>
                      ))}
                    </ul>
                  )}
                  {finding.table ? <VerdictWorking table={finding.table} /> : null}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* A repair whose order never arrived was judged without a price. Say so
          rather than letting the reader assume the check passed. */}
      {row.verdictPriceChecked === false ? (
        <p className="mt-3 text-[12.5px] text-muted-foreground">
          No purchase order ever brought a price for this line, so it was not compared against what
          a new one costs.
        </p>
      ) : null}
    </Card>
  )
}

/**
 * Every repair and purchase of this part, newest first.
 *
 * The panel the unified register exists to make possible. One line's own
 * story is rarely the interesting one; what a reader is after is whether this
 * part keeps going out for repair, keeps being replaced, or -- the case worth
 * finding -- was being repaired and bought at the same time.
 *
 * Hidden when there is nothing else to show, rather than drawn empty: on a
 * part with one record the panel would say nothing and still take the space.
 */
function MaterialHistory({ rows, material }: { rows: MaterialHistoryRow[]; material: string }) {
  if (rows.length <= 1) return null

  const repairs = rows.filter((row) => row.lineType === "REPAIR").length
  const purchases = rows.length - repairs

  return (
    <Card className="mt-4 px-5 pt-4.5 pb-5">
      <h2 className="text-[15.5px] font-semibold text-foreground">Every requisition for {material}</h2>
      <p className="mt-0.5 mb-4 text-[13px] text-muted-foreground">
        {repairs === 1 ? "1 repair" : `${repairs} repairs`} and{" "}
        {purchases === 1 ? "1 new purchase" : `${purchases} new purchases`} on record, newest first.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-[13.5px]">
          <thead>
            <tr className="border-b border-border text-left text-[12.5px] text-muted-foreground">
              <th className="py-2 pr-3 font-semibold">Raised</th>
              <th className="py-2 pr-3 font-semibold">Type</th>
              <th className="py-2 pr-3 font-semibold">PR</th>
              <th className="py-2 pr-3 font-semibold">PO</th>
              <th className="py-2 pr-3 font-semibold">Status</th>
              <th className="py-2 text-right font-semibold">Value</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr
                key={`${row.document}-${row.purchaseOrder}-${index}`}
                className={cn(
                  "border-b border-border/70 last:border-0",
                  // The line the reader came from, so the row they already
                  // know is the one they can find again.
                  row.isThisLine && "bg-accent/40",
                )}
              >
                <td className="py-2 pr-3 whitespace-nowrap text-muted-foreground">{row.raisedAt}</td>
                <td className="py-2 pr-3">
                  <span
                    className={cn(
                      "inline-flex h-[21px] items-center whitespace-nowrap rounded-md border px-1.5 text-[11.5px] font-semibold",
                      row.lineType === "NEW_PURCHASE"
                        ? "border-border bg-muted-foreground/10 text-muted-foreground"
                        : "border-accent-foreground/20 bg-accent text-accent-foreground",
                    )}
                  >
                    {row.lineType === "NEW_PURCHASE" ? "New purchase" : "Repair"}
                  </span>
                </td>
                <td className="py-2 pr-3 font-mono text-[12.5px] whitespace-nowrap">
                  {row.document || <Faint>—</Faint>}
                </td>
                <td className="py-2 pr-3 font-mono text-[12.5px] whitespace-nowrap">
                  {row.purchaseOrder || <Faint>—</Faint>}
                </td>
                <td className="py-2 pr-3 whitespace-nowrap">{row.status}</td>
                <td className="py-2 text-right tabular-nums whitespace-nowrap">
                  {/* Blank, not zero: a requisition nobody has ordered has no
                      price, and a nought here would be read as one. */}
                  {row.value || <Faint>—</Faint>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

function docRef(doc: { documentNumber: string; line?: string }): string {
  return doc.line ? `${doc.documentNumber}/${doc.line}` : doc.documentNumber
}

function Faint({ children, title }: { children: ReactNode; title?: string }) {
  // `title` says WHY a value is missing on hover. "Not recorded" on its own
  // reads as a gap in the data; on these rows it is a field SAP does not send
  // us yet, which is a different thing and worth being able to find out.
  return (
    <span className="font-normal text-muted-foreground" title={title}>
      {children}
    </span>
  )
}

/**
 * A SAP user as a fact: the name, with SAP's own ID under it where there is
 * one to show. The ID stays visible because it is what someone looks the
 * person up by in SAP, and it is all there is when SAP knows no name.
 */
function PersonFact({
  person,
  title,
  emptyTitle,
  na = false,
  emptyText = "Not recorded",
}: {
  person: Person | null
  title: string
  emptyTitle: string
  /** What an empty fact says; "No user text" for a blank WEMPF (8-Dec-2026). */
  emptyText?: string
  /** Nothing CAN be here -- a line raised directly as a PR, with no
   *  reservation (8-Dec-2026): NA rather than Not recorded. */
  na?: boolean
}) {
  if (!person && na) return <Faint title={NO_RESERVATION_TITLE}>NA</Faint>
  if (!person) return <Faint title={emptyTitle}>{emptyText}</Faint>
  return (
    <span className="flex flex-col gap-0.5" title={title}>
      <span className="text-[14.5px] leading-tight break-words">{person.name}</span>
      {person.detail && (
        <span className="font-mono text-[12px] leading-tight font-normal break-words text-muted-foreground">
          {person.detail}
        </span>
      )}
    </span>
  )
}

/**
 * One fact. `wrap` lets a long value run onto a second line instead of being
 * cut.
 *
 * It used to span both columns to do that, which left a hole beside it in the
 * grid -- very visible on a short value like "GINCO", where half a row sat
 * empty for no reason (10-Dec-2026). Wrapping inside its own column says the
 * same thing and keeps every row full.
 */
function Fact({ label, wrap = false, children }: { label: string; wrap?: boolean; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12.5px] text-muted-foreground">{label}</dt>
      <dd className={cn("mt-0.5 text-[14.5px] font-medium text-foreground", wrap ? "break-words" : "truncate")}>
        {children}
      </dd>
    </div>
  )
}

/** `info` is a fact with nothing late or missing in it: muted, not a warning. */
function Banner({ tone, icon, children }: { tone: "crit" | "warn" | "info"; icon: ReactNode; children: ReactNode }) {
  return (
    <div
      role="status"
      className={cn(
        "mt-4 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm",
        tone === "crit" && "border-i08-crit-border bg-i08-crit-tint text-i08-crit-ink",
        tone === "warn" && "border-i08-warn-border bg-i08-warn-tint text-i08-warn-ink",
        tone === "info" && "border-border bg-muted/50 text-foreground",
      )}
    >
      {icon}
      <div>{children}</div>
    </div>
  )
}

function CopyButton({ value, label }: { value: string; label: string }) {
  return (
    <button
      type="button"
      aria-label={`Copy the ${label}`}
      title={`Copy the ${label}`}
      onClick={() => {
        navigator.clipboard?.writeText(value).then(
          () => toast.success(`Copied ${value}`),
          () => toast.error("Could not copy: the browser blocked it."),
        )
      }}
      className="grid size-7 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-i08-link"
    >
      <Copy className="size-3.5" />
    </button>
  )
}

const STAGE_TITLE: Record<string, string> = {
  pr_raised: "PR raised",
  attested: "Condition declared",
  po_raised: "Repair PO raised",
  dispatched: "Sent to vendor",
  at_vendor: "At vendor",
}

const STAGE_ICON: Record<string, typeof Check> = {
  pr_raised: ClipboardList,
  attested: SquarePen,
  po_raised: Check,
  dispatched: Truck,
  at_vendor: Warehouse,
}

type Step = {
  key: string
  title: string
  note: ReactNode
  when?: string
  evidence?: string
  /** `pending`: still to come, nothing anyone has missed -- an empty circle,
   *  no mark in it. */
  state: "done" | "missing" | "todo" | "late" | "pending"
  icon: typeof Check
}

/** The lifecycle, one step per stage the backend reports, then the return. */
function RepairTimeline({ chain, stages }: { chain: RepairChain; stages: TimelineEvent[] }) {
  const requested = isPrOnly(chain)
  const steps: Step[] = stages.map((stage) => {
    const happened = stage.timestamp !== "Not recorded"
    const title = STAGE_TITLE[stage.id] ?? stage.label
    const base = { key: stage.id, title, evidence: stage.description, icon: STAGE_ICON[stage.id] ?? Check }
    switch (stage.id) {
      case "pr_raised": {
        const by = requesterText(chain)
        const note = `PR ${docRef(chain.repairPR)}${by ? ` · department ${by}` : ""}`
        return happened
          ? { ...base, icon: Check, state: "done", when: stage.timestamp, note }
          : { ...base, state: "missing", note }
      }
      case "attested":
        if (chain.declarationStatus === "Flagged") {
          return {
            ...base,
            icon: TriangleAlert,
            state: "late",
            when: chain.declaredAt ?? stage.timestamp,
            note: `${conditionLabel(chain.condition)}, declared by ${isUnsigned(chain.declaredBy) ? "someone not signed in" : chain.declaredBy}${declarationLinkLabel(chain.declarationLink) ? ` · ${declarationLinkLabel(chain.declarationLink)}` : ""}`,
          }
        }
        if (happened || chain.declarationStatus === "Completed") {
          return {
            ...base,
            icon: Check,
            state: "done",
            when: chain.declaredAt ?? stage.timestamp,
            note: (
              <>
                {conditionLabel(chain.condition)}, declared by <Actor actor={chain.declaredBy} />
                {declarationLinkLabel(chain.declarationLink) && <> · {declarationLinkLabel(chain.declarationLink)}</>}
              </>
            ),
          }
        }
        // Raised before declarations began: nobody was asked, so nothing is
        // waiting. Grey, not the warning colour.
        if (chain.declarationStatus === "Historical") {
          return { ...base, state: "missing", note: "Raised before declarations began" }
        }
        // Declared in the reservation assistant since 3-Nov-2026, never here.
        return { ...base, state: "todo", note: "Not declared yet" }
      case "po_raised":
        // Done when the PO exists. Not always "done" any more: a repair
        // request's timeline carries this step with no date and no PO. A PO
        // line whose date SAP did not record is still raised -- the PO is
        // there -- so it stays done, undated, as before.
        if (!happened && requested) {
          // Still to come: an empty circle, never a check mark.
          return { ...base, state: "pending", note: `${NO_PO_YET} · from PR ${docRef(chain.repairPR)}` }
        }
        return {
          ...base,
          icon: Check,
          state: "done",
          when: happened ? stage.timestamp : undefined,
          note: `PO ${chain.repairPO ? docRef(chain.repairPO) : "not yet raised"} · from PR ${docRef(chain.repairPR)}`,
        }
      case "dispatched":
        return happened
          ? { ...base, icon: Check, state: "done", when: stage.timestamp, note: vendorLabel(chain) }
          : { ...base, state: "missing", note: "Not recorded in SAP" }
      case "at_vendor":
        return happened
          ? {
              ...base,
              icon: Check,
              state: "done",
              when: stage.timestamp,
              note: chain.daysInCurrentStage !== undefined ? `For ${plural(chain.daysInCurrentStage, "day")}` : "At the vendor",
            }
          : { ...base, state: "missing", note: "Not recorded in SAP" }
      default:
        return happened
          ? { ...base, icon: Check, state: "done", when: stage.timestamp, note: stage.description ?? "" }
          : { ...base, state: "missing", note: "Not recorded" }
    }
  })

  // Where the repair began (8 Dec 2026): the reservation that took the unit
  // off the machine and raised this line's PR. First, and only when there is
  // one -- a line raised straight as a PR has no such step to miss. Done
  // whether or not SAP dated it: the reservation is there, as an undated PO
  // is still raised.
  if (chain.reservation) {
    const creator = registerCreatedBy(chain)
    steps.unshift({
      key: "reservation",
      title: "Reservation created",
      icon: Check,
      state: "done",
      when: chain.reservationDate ? i08Date(chain.reservationDate) : undefined,
      evidence:
        "SAP: the reservation (RESB-RSNUM) whose PR this is, created on RESB-CRDAT by RESB-USNAM. For an order component, CRDAT is the maintenance order's creation date.",
      note: (
        <>
          Reservation <span className="font-mono">{reservationLabel(chain)}</span>
          {creator && (
            <>
              {" "}
              · created by {creator.name}
              {creator.detail && ` (${creator.detail})`}
            </>
          )}
        </>
      ),
    })
  }

  const closed = chain.lineStatus === "CLOSED"
  const received = closed && chain.qtyUnderRepair === 0
  // A closed line is not late, whatever its promised date says: SAP has
  // settled it (24-Nov-2026). Same rule as the register's column.
  const overdue = !closed && isRepairOverdue(chain)
  const late = chain.daysRemainingInRepair !== undefined && chain.daysRemainingInRepair < 0 ? -chain.daysRemainingInRepair : 0
  steps.push(
    closed
      ? {
          key: "expected",
          title: received ? "Received" : "Closed in SAP",
          icon: Check,
          state: "done",
          // No date: EKPO carries the flag, not the day it was set, and the
          // goods receipt's date is not read here. Saying when would mean
          // inventing it.
          note: received
            ? "The units came back and SAP closed the line"
            : "SAP closed the line (Delivery completed) with nothing received against it",
        }
      : {
          key: "expected",
          title: "Expected back",
          icon: overdue ? Clock : Calendar,
          state: overdue ? "late" : "missing",
          when: chain.expectedReturn,
          note: overdue
            ? late
              ? `${plural(late, "day")} late`
              : "Late"
            : chain.expectedReturn
              ? "From the PO delivery schedule"
              : requested
                ? `${NO_PO_YET}, so no date`
                : "No date agreed",
        },
  )

  return (
    <ol className="flex flex-col">
      {steps.map((step, index) => {
        const Icon = step.icon
        return (
          <li
            key={step.key}
            style={{ animationDelay: `${index * 70}ms` }}
            className="i08-settle relative grid grid-cols-[24px_minmax(0,1fr)_auto] gap-3 pb-5 last:pb-0"
          >
            {index < steps.length - 1 && (
              <span aria-hidden="true" className="absolute top-6 bottom-0 left-[11px] w-0.5 bg-border" />
            )}
            <span
              aria-hidden="true"
              className={cn(
                "relative z-[1] grid size-6 place-items-center rounded-full border-2 [&_svg]:size-3.5 [&_svg]:stroke-[2.5]",
                step.state === "done" && "border-primary bg-primary text-primary-foreground",
                step.state === "late" && "border-i08-crit bg-i08-crit text-white",
                step.state === "todo" && "border-i08-warn bg-i08-warn-tint text-i08-warn-ink",
                step.state === "pending" && "border-i08-warn bg-card",
                step.state === "missing" && "border-dashed border-border bg-card text-muted-foreground",
              )}
            >
              {step.state !== "pending" && <Icon />}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1 text-[14px] font-medium text-foreground">
                {step.title}
                <span className="sr-only">
                  {step.state === "done"
                    ? "(recorded)"
                    : step.state === "late"
                      ? "(late)"
                      : step.state === "todo"
                        ? "(to do)"
                        : step.state === "pending"
                          ? "(not yet)"
                          : "(not recorded)"}
                </span>
                {step.evidence && (
                  <InfoPopover title={step.title}>
                    <p>{step.evidence}</p>
                  </InfoPopover>
                )}
              </div>
              <div className="mt-0.5 text-[13px] text-muted-foreground">{step.note}</div>
            </div>
            <div
              className={cn(
                "text-right text-[13px] whitespace-nowrap",
                step.state === "late" ? "font-medium text-i08-crit-ink" : "text-muted-foreground",
              )}
            >
              {step.when}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
