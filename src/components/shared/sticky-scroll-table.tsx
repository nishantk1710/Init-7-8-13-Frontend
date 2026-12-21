"use client"

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"

/**
 * A wide table whose sideways scrollbar stays on screen.
 *
 * A table wider than the page scrolls sideways inside its own box, and the
 * browser draws that box's scrollbar under the last row. With 25 rows to a
 * page that is below the fold, so moving right meant scrolling down to the
 * bottom, dragging, and scrolling back up to the rows you wanted. Shift + wheel
 * and a trackpad swipe always worked, but the people using the I08 screens did
 * not know that (22-Oct-2026).
 *
 * So the table's own scrollbar is hidden and a second one is drawn under it,
 * `position: sticky` to the bottom of the window. While any of the table is on
 * screen, that bar is at the bottom of the screen; at the end of the table it
 * settles into the place the old one had. The two are kept at the same
 * position both ways, so a trackpad swipe on the rows moves the bar too. The
 * bar is only shown when the table is wider than the page.
 *
 * A cell marked `data-frozen-column` (the Material column, on both its header
 * and its cells) stays at the left edge while the rest scroll under it, so a
 * row can still be told apart once you are a few columns to the right. The
 * styling for both lives in globals.css.
 *
 * Takes the table's contents (header and body) and draws the `<table>` itself,
 * with the shared Table's classes, rather than wrapping `<Table>`: that one
 * brings its own sideways-scroll box, and the scroll has to happen in this one.
 *
 * `stickyHeader` (I08, 21-Dec-2026, user review observation 18): the header
 * row stays on screen while the rows scroll. A sticky `<thead>` cannot work
 * in the mode above: `overflow-x: auto` makes the box a scroll container in
 * both directions, so the header sticks to a box that never scrolls up or down
 * while the page scrolls around it. So in this mode the box itself scrolls
 * both ways, and its parent must give it a bounded height (a flex column with
 * `min-h-0` all the way up, as `I08Page fill` does); the page does not scroll.
 * The box's own scrollbars are then always at the bottom and right of the
 * window, so the pinned copy above is not drawn.
 */
export function StickyScrollTable({
  children,
  className,
  tableClassName,
  widths,
  minWidth,
  wrapCells,
  stickyHeader,
  scrollKey,
}: {
  children: ReactNode
  className?: string
  /** Extra classes for the `<table>` itself, e.g. a fixed layout with a
   *  minimum width that only overflows once more columns are switched on. */
  tableClassName?: string
  /** Column widths as relative weights (any unit; they are normalised to 100%).
   *  Gives the table a fixed layout, so every column fits the page by default
   *  instead of the table growing to its widest cell. Without it the caller
   *  supplies its own `<colgroup>` / layout through `tableClassName`. */
  widths?: number[]
  /** Below this width in px the table stops shrinking and scrolls sideways
   *  (browser zoom, narrow windows). Works with `widths` or with a caller's
   *  own `<colgroup>` — the register's floor grows as columns are switched
   *  on, and it supplies its own colgroup. */
  minWidth?: number
  /** Let cell text wrap (the shared Table's cells are `nowrap`), so a fixed
   *  column shows its whole value rather than spilling into the next one. */
  wrapCells?: boolean
  /** Freeze the header row: the table scrolls inside its own box, which
   *  fills the height its parent leaves it. See above. */
  stickyHeader?: boolean
  /** With `stickyHeader`: when this changes (the page number), the rows go
   *  back to the top, so the next page starts at its first row and not
   *  wherever the last one was left. */
  scrollKey?: string | number
}) {
  const widthTotal = widths?.reduce((sum, w) => sum + w, 0) ?? 0
  const tableClasses = [
    "w-full caption-bottom text-sm",
    widths ? "table-fixed" : "",
    wrapCells ? "[&_td]:whitespace-normal [&_th]:whitespace-normal [&_td]:break-words" : "",
    tableClassName ?? "",
  ]
    .filter(Boolean)
    .join(" ")
  const wrapperRef = useRef<HTMLDivElement>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const tableRef = useRef<HTMLTableElement>(null)
  /** Where the frozen column sits before any scrolling, in px from the left. */
  const frozenLeftRef = useRef(0)
  const [contentWidth, setContentWidth] = useState(0)
  const [overflowing, setOverflowing] = useState(false)

  // The frozen column gets its edge shadow only once it is actually pinned. A
  // first column is pinned as soon as the table moves; a later one (Material
  // is fourth on Exceptions) only once the columns before it are out of view.
  const markPinned = useCallback(() => {
    const wrapper = wrapperRef.current
    const viewport = viewportRef.current
    if (!wrapper || !viewport) return
    if (viewport.scrollLeft > frozenLeftRef.current) {
      wrapper.dataset.frozenPinned = ""
    } else {
      delete wrapper.dataset.frozenPinned
    }
  }, [])

  useEffect(() => {
    const viewport = viewportRef.current
    const table = tableRef.current
    if (!viewport || !table) return

    const measure = () => {
      setContentWidth(viewport.scrollWidth)
      setOverflowing(viewport.scrollWidth > viewport.clientWidth + 1)

      let left = 0
      let cell = table.querySelector("thead [data-frozen-column]")?.previousElementSibling
      while (cell) {
        left += cell.getBoundingClientRect().width
        cell = cell.previousElementSibling
      }
      frozenLeftRef.current = left
      markPinned()
    }

    measure()
    // The viewport changes width with the window; the table changes width
    // when a page or filter brings in longer values.
    const observer = new ResizeObserver(measure)
    observer.observe(viewport)
    observer.observe(table)
    return () => observer.disconnect()
  }, [markPinned])

  // Only the box scrolls in sticky-header mode, so a new page would otherwise
  // open part way down. The first render needs nothing: the box is at the top.
  const lastScrollKeyRef = useRef(scrollKey)
  useEffect(() => {
    if (lastScrollKeyRef.current === scrollKey) return
    lastScrollKeyRef.current = scrollKey
    if (stickyHeader && viewportRef.current) viewportRef.current.scrollTop = 0
  }, [scrollKey, stickyHeader])

  // A hidden bar cannot hold a scroll position, so line it up whenever it
  // appears or its track changes length.
  useLayoutEffect(() => {
    const viewport = viewportRef.current
    const bar = barRef.current
    if (viewport && bar && overflowing) bar.scrollLeft = viewport.scrollLeft
  }, [overflowing, contentWidth])

  // Each side follows the other. Setting a scrollLeft it already has fires no
  // scroll event, and the 1px tolerance stops fractional positions (a zoomed
  // page) from bouncing between the two.
  const onViewportScroll = () => {
    const viewport = viewportRef.current
    const bar = barRef.current
    if (viewport && bar && Math.abs(bar.scrollLeft - viewport.scrollLeft) >= 1) {
      bar.scrollLeft = viewport.scrollLeft
    }
    markPinned()
  }

  const onBarScroll = () => {
    const viewport = viewportRef.current
    const bar = barRef.current
    if (viewport && bar && Math.abs(viewport.scrollLeft - bar.scrollLeft) >= 1) {
      viewport.scrollLeft = bar.scrollLeft
    }
  }

  return (
    <div
      ref={wrapperRef}
      className={[stickyHeader ? "flex min-h-0 flex-col" : "", className ?? ""].filter(Boolean).join(" ") || undefined}
    >
      <div
        ref={viewportRef}
        onScroll={onViewportScroll}
        className={stickyHeader ? "sticky-header-viewport min-h-0" : "sticky-hscroll-viewport"}
      >
        <table
          ref={tableRef}
          data-slot="table"
          className={tableClasses}
          style={minWidth ? { minWidth } : undefined}
        >
          {widths && (
            <colgroup>
              {widths.map((width, index) => (
                <col key={index} style={{ width: `${((width / widthTotal) * 100).toFixed(2)}%` }} />
              ))}
            </colgroup>
          )}
          {children}
        </table>
      </div>
      {/* A copy of the scrollbar for the mouse, so it is hidden from screen
          readers and the keyboard; both still scroll the table itself.
          `-bottom-6` rather than `bottom-0`: a sticky box stops at its scroll
          container's padding, and pages scroll in a `p-6` box, so `bottom-0`
          left the bar 24px above the window with rows showing beneath it.
          Not drawn with `stickyHeader`: the box's own bar is in view. */}
      {!stickyHeader && (
        <div
          hidden={!overflowing}
          aria-hidden="true"
          className="sticky -bottom-6 z-10 bg-background py-1.5"
        >
          <div ref={barRef} onScroll={onBarScroll} tabIndex={-1} className="sticky-hscroll-bar">
            <div style={{ width: contentWidth }} className="h-px" />
          </div>
        </div>
      )}
    </div>
  )
}
