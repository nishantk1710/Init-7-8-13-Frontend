import type { ApiList } from "@/lib/api/client"

/**
 * Every I13 Excel export takes at most this many rows (user, 10 Dec 2026): the
 * first ones in the screen's own order, with the screen's filters. Enough for a
 * workbook somebody reads; past it, a filter (plant, material, dates) narrows
 * the export rather than a request running into Azure's 230-second limit.
 */
export const EXPORT_ROW_LIMIT = 5000

/** Pages fetched at once after the first, which tells the total. */
const PARALLEL = 4

export type Fetched<T> = {
  rows: T[]
  /** Every row the filters match, as the route counted them; null when it sent no count. */
  total: number | null
}

/**
 * The first `limit` rows, `pageSize` at a time (the route's own maximum): the
 * first page tells the total, the rest are fetched `PARALLEL` at once. A route
 * that sends no total is paged one by one until a short page or the limit.
 */
export async function fetchUpTo<T>(
  page: (limit: number, offset: number) => Promise<ApiList<T>>,
  pageSize: number,
  limit: number = EXPORT_ROW_LIMIT
): Promise<Fetched<T>> {
  const size = Math.min(pageSize, limit)
  const first = await page(size, 0)
  const rows = [...first.items]
  const total = first.total
  if (first.items.length < size) return { rows, total: total ?? rows.length }

  if (total === null) {
    for (let offset = size; offset < limit; offset += size) {
      const next = await page(Math.min(size, limit - offset), offset)
      rows.push(...next.items)
      if (next.items.length < size) break
    }
    return { rows: rows.slice(0, limit), total: null }
  }

  const target = Math.min(total, limit)
  const offsets: number[] = []
  for (let offset = size; offset < target; offset += size) offsets.push(offset)
  for (let i = 0; i < offsets.length; i += PARALLEL) {
    const pages = await Promise.all(
      offsets.slice(i, i + PARALLEL).map((offset) => page(Math.min(size, target - offset), offset))
    )
    for (const next of pages) rows.push(...next.items)
  }
  return { rows: rows.slice(0, limit), total }
}

/** What the export message says: "Exported 812 rows." or "Exported 5,000 of 42,118 rows. …" */
export function exportedMessage(exported: number, total: number | null): string {
  const n = exported.toLocaleString("en-US")
  if (total !== null && total > exported) {
    return `Exported the first ${n} of ${total.toLocaleString("en-US")} rows. Filter by plant or material to narrow it.`
  }
  if (total === null && exported >= EXPORT_ROW_LIMIT) {
    return `Exported the first ${n} rows. Filter by plant or material to narrow it.`
  }
  return `Exported ${n} ${exported === 1 ? "row" : "rows"}.`
}

/** `oar-exceptions.xlsx` -> `oar-exceptions-2026-12-10.xlsx`, the day it was exported. */
export function datedFilename(file: string, today: Date = new Date()): string {
  const day = today.toLocaleDateString("en-CA", { timeZone: "Africa/Johannesburg" })
  return file.replace(/\.xlsx$/i, "") + `-${day}.xlsx`
}

/** The button's label: says up front when only the first rows will be exported. */
export function exportLabel(total: number | null | undefined): string {
  return total != null && total > EXPORT_ROW_LIMIT
    ? `Export first ${EXPORT_ROW_LIMIT.toLocaleString("en-US")}`
    : "Export Excel"
}
