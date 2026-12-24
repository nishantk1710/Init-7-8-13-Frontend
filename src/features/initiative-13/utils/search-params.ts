/**
 * Initiative 13's filters live in the URL.
 *
 * ## Why, when Initiative 8's do not
 *
 * I8's register fetches all 1,225 rows once and filters them in the browser
 * with `useMemo`. That is the simpler pattern and it is right there. It does not
 * transfer: the WATCH mart holds 7,184 rows today against an OAR population of
 * 44,394, and `/api/i13/*` already filters server-side. Pulling the whole
 * population into a browser to filter it there would be a worse screen, not a
 * simpler one.
 *
 * So the server component does the fetching, which means the filter state has
 * to be somewhere the server can read: `searchParams`. Three things follow, and
 * two of them are improvements rather than costs.
 *
 *   - A filtered dashboard becomes a **link somebody can send**. On a screen
 *     built for UAT that is worth more than it sounds — "look at 1500's
 *     non-movers" stops being a set of instructions.
 *   - Back and forward work through filter changes, for free.
 *   - The filter controls stay client components, because typing is client
 *     work. They write the URL; they do not hold the answer.
 */

import { isoDay } from "@/features/initiative-13/utils/created-range"
import { parsePage } from "@/lib/pagination"

/** What every OAR screen can be narrowed by. Not every screen uses all of them. */
export type I13SearchParams = {
  plant?: string
  material?: string
  agingBand?: string
  acquiredVsPlanStatus?: string
  type?: string
  status?: string
  /** Ledger screen, procurement view: filtered by the backend over every line. */
  procurementStatus?: string
  utilisationStatus?: string
  deliveryStatus?: string
  /** Ledger screen, procurement view: a PR or PO number (exact; leading zeros optional). */
  document?: string
  /** Ledger screen, procurement view: `yes` keeps lines a reservation raised, `no` the stock refills. */
  reservationCreated?: string
  /** Ledger screen: `reservations` shows the reservation-anchored ledger. */
  view?: string
  /** Ledger screen: only reservations whose item text names this session. */
  session?: string
  /** Ledger screen, reservations view: one reservation number (exact match). */
  reservation?: string
  /** Ledger screen, reservations view: one lifecycle value (`RESERVED`, `ISSUED`, ...). */
  reservationStatus?: string
  /** Ledger screen, reservations view: `NOT_ISSUED`, `PARTIALLY_ISSUED` or `FULLY_ISSUED`. */
  issued?: string
  /** Ledger screen, reservations view: `ai` or `non-ai` (8 Dec 2026). */
  origin?: string
  /** Ledger screen, reservations view: one Verdict preview class (`disagree`, `covered`, ...). */
  verdict?: string
  /** Ledger screen, both views: created on or after / on or before (`YYYY-MM-DD`, 10 Dec 2026). */
  createdFrom?: string
  createdTo?: string
  /** Ledger screen, reservations view: required (RESB-BDTER) on or after / before -- future lines (user review, Dec 2026). */
  requiredFrom?: string
  requiredTo?: string
  /** Ledger screen, procurement lines: PO created at (EKKO-AEDAT) on or after / before (24 Dec 2026). */
  poCreatedFrom?: string
  poCreatedTo?: string
  /** GR not issued: months since the last goods receipt (`UP_TO_3M`, `3_TO_6M`, `6_TO_12M`, `OVER_12M`). */
  ageBand?: string
  /** GR not issued: `yes` keeps lines past their due date. */
  outstanding?: string
  /** Dashboard, Acquired vs required tab: `ASSISTANT` or `SAP` (old links; the tab now shows both tables). */
  source?: string
  /** Dashboard, Acquired vs required tab: one row status (`NOT_ISSUED`, `PARTIALLY_ISSUED`, ...). */
  planStatus?: string
  /** Dashboard, Acquired vs required tab: `1` keeps captured plans that are Planned Consumption Overdue. */
  overdue?: string
  /** Dashboard, Acquired vs required tab: `assistant` opens Via assistant; absent (or anything else) is Direct from SAP. */
  planView?: string
  /** Dashboard, Acquired vs required tab: one material, for its two tables only (the KPI cards keep `material`). */
  planMaterial?: string
  tab?: string
  /** Validation screen: the ZMM065 report month (`YYYY-MM`) to reconcile against. */
  month?: string
  /** Server-paged screens: the 1-based page. Absent means page 1. */
  page?: number
}

/** Next hands `searchParams` as a promise of possibly-repeated values. */
export type RawSearchParams = Record<string, string | string[] | undefined>

/**
 * One value, or undefined.
 *
 * A repeated parameter is a malformed link rather than a list to guess from —
 * `?plant=1300&plant=1500` has no defensible single answer, so it gets none.
 * Same rule the assistant's deep-link route applies.
 */
function single(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return undefined
  const trimmed = value?.trim()
  return trimmed && trimmed.length > 0 ? trimmed : undefined
}

export function parseSearchParams(raw: RawSearchParams): I13SearchParams {
  return {
    plant: single(raw.plant),
    material: single(raw.material),
    agingBand: single(raw.agingBand),
    acquiredVsPlanStatus: single(raw.acquiredVsPlanStatus),
    type: single(raw.type),
    status: single(raw.status),
    procurementStatus: single(raw.procurementStatus),
    utilisationStatus: single(raw.utilisationStatus),
    deliveryStatus: single(raw.deliveryStatus),
    document: single(raw.document),
    reservationCreated: single(raw.reservationCreated),
    view: single(raw.view),
    session: single(raw.session),
    reservation: single(raw.reservation),
    reservationStatus: single(raw.reservationStatus),
    issued: single(raw.issued),
    origin: single(raw.origin),
    verdict: single(raw.verdict),
    createdFrom: isoDay(single(raw.createdFrom)),
    createdTo: isoDay(single(raw.createdTo)),
    requiredFrom: isoDay(single(raw.requiredFrom)),
    requiredTo: isoDay(single(raw.requiredTo)),
    poCreatedFrom: isoDay(single(raw.poCreatedFrom)),
    poCreatedTo: isoDay(single(raw.poCreatedTo)),
    ageBand: single(raw.ageBand),
    outstanding: single(raw.outstanding),
    source: single(raw.source),
    planStatus: single(raw.planStatus),
    overdue: single(raw.overdue),
    tab: single(raw.tab),
    month: single(raw.month),
    page: parsePage(raw.page),
    planView: single(raw.planView),
    planMaterial: single(raw.planMaterial),
  }
}

/**
 * Merge a patch into a query string, dropping anything emptied.
 *
 * An empty value removes the key rather than sending `?plant=`, so a cleared
 * filter produces the same URL as one that was never set. Two URLs meaning the
 * same thing is how a "no results" bug that only reproduces on a shared link
 * gets made.
 */
export function mergeSearchParams(
  current: URLSearchParams | Readonly<URLSearchParams>,
  patch: Record<string, string | number | undefined | null>
): string {
  const next = new URLSearchParams(current.toString())
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined || value === null || value === "") next.delete(key)
    else next.set(key, String(value))
  }
  return next.toString()
}

/** True when nothing is set — for an "all positions" vs "filtered" caption. A page is not a filter. */
export function isUnfiltered(params: I13SearchParams): boolean {
  return Object.entries(params).every(([key, value]) => key === "page" || value === undefined)
}

/**
 * The link to one page of a server-paged screen, keeping every other parameter.
 *
 * Page 1 drops `page` entirely, so the plain screen and its first page are one
 * URL — the same rule `mergeSearchParams` applies to an emptied filter.
 */
export function pageHref(pathname: string, params: I13SearchParams, page: number): string {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (key !== "page" && value !== undefined) query.set(key, String(value))
  }
  if (page > 1) query.set("page", String(page))
  const qs = query.toString()
  return qs ? `${pathname}?${qs}` : pathname
}
