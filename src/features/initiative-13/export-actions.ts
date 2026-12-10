"use server"

import {
  getI13ActUtilisationList,
  getI13PlanVsIssuedList,
  type PlanVsIssuedRow,
  type WatchMetric,
} from "@/lib/api/i13"
import type { PlanVsIssuedFilters, WatchFilters } from "@/features/initiative-13/data/live-loaders"
import { fetchUpTo, type Fetched } from "@/features/initiative-13/export-fetch"

/**
 * The dashboard's Excel exports, as Server Actions.
 *
 * The tables show one page of 25 rows, fetched by the server. An export covers
 * the first `EXPORT_ROW_LIMIT` rows the filters match, not the page on screen,
 * asked for at the moment the button is pressed -- in the same order the screen
 * pages through them -- with the full count, so the button can say what was
 * left out.
 *
 * Read-only. Nothing here writes, so nothing here revalidates.
 */

/** The routes' own maximum page: one request covers the whole export limit. */
const EXPORT_PAGE = 5000

/** The first `EXPORT_ROW_LIMIT` OAR WATCH rows the filters match, most recent activity first. */
export async function exportWatchRows(filters: WatchFilters = {}): Promise<Fetched<WatchMetric>> {
  return fetchUpTo(
    (limit, offset) =>
      getI13ActUtilisationList({
        plant: filters.plant || undefined,
        material: filters.material || undefined,
        agingBand: filters.agingBand || undefined,
        acquiredVsPlanStatus: filters.acquiredVsPlanStatus || undefined,
        limit,
        offset,
      }),
    EXPORT_PAGE
  )
}

/**
 * The non-moving OAR positions the filters match. An aging-band filter other
 * than NON_MOVING leaves nothing, as on screen.
 */
export async function exportNonMoverRows(filters: WatchFilters = {}): Promise<Fetched<WatchMetric>> {
  if (filters.agingBand && filters.agingBand !== "NON_MOVING") return { rows: [], total: 0 }
  return exportWatchRows({ ...filters, agingBand: "NON_MOVING" })
}

/** The first `EXPORT_ROW_LIMIT` acquired-vs-plan tab rows the filters match, latest due date first. */
export async function exportPlanVsIssuedRows(filters: PlanVsIssuedFilters = {}): Promise<Fetched<PlanVsIssuedRow>> {
  return fetchUpTo(
    (limit, offset) =>
      getI13PlanVsIssuedList({
        plant: filters.plant || undefined,
        material: filters.material || undefined,
        source: filters.source || undefined,
        status: filters.status || undefined,
        reservation: filters.reservation || undefined,
        overdue: filters.overdue || undefined,
        limit,
        offset,
      }),
    EXPORT_PAGE
  )
}
