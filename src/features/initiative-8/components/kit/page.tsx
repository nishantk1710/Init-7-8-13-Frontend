import Link from "next/link"
import { Fragment, type ReactNode } from "react"
import { ChevronRight } from "lucide-react"

import { DataFreshness } from "@/features/initiative-8/components/kit/data-freshness"
import { cn } from "@/lib/utils"

/**
 * The frame of every I08 Live screen (I08_Live_UI_Redesign_Plan.md, L0): a
 * breadcrumb, the title, one summary line, the actions, then the screen.
 *
 * One frame so the seven screens cannot drift apart again -- they had three
 * different widths, two different headers and four ways of saying a count.
 *
 * It carries the data-freshness chip (27-Nov-2026) rather than each screen
 * doing so: the question "how old is this?" is the same question on all of
 * them, and a screen that forgot to ask it would be the one screen a reader
 * trusted by mistake.
 *
 * The bottom padding stays `p-6` (24px) on purpose: the tables' pinned
 * sideways scrollbar (`StickyScrollTable`) is offset by exactly that much.
 *
 * `fill` is for the list screens (21-Dec-2026, user review observation 18,
 * "freeze the header rows"): the page stops scrolling and the results card
 * (`ResultsCard`) takes whatever height is left under the title and filters,
 * so the table can scroll inside it with its header row held at the top
 * (`StickyScrollTable stickyHeader`). A short table keeps its own height; it
 * is not stretched to the bottom. Everything else in the frame keeps its
 * natural height. Below `min-h-[34rem]` -- a very short window -- the frame
 * stops shrinking and the page scrolls again, so the rows never get squeezed
 * to nothing under a tall filter bar.
 *
 * `fill` screens also use the whole width of the window (21-Dec-2026). The
 * frame was capped at 1480px, centred, but the register's table needs 1961px
 * before it stops scrolling sideways, so on a wide or zoomed-out window the
 * reader got an empty band either side of a table whose Stage and Days open
 * columns were still off to the right: zooming out bought nothing. The
 * reading screens (Overview, a repair's own page) keep the cap, where long
 * lines of figures and text are the harder thing to read. `ListSkeleton`
 * follows the same rule, so the page does not jump sideways when it lands.
 */
export type Crumb = { label: string; href?: string }

export function I08Page({
  crumbs,
  title,
  summary,
  actions,
  fill,
  children,
}: {
  crumbs: Crumb[]
  title: ReactNode
  /** One line under the title: counts and freshness, joined by dots. */
  summary?: ReactNode
  actions?: ReactNode
  /** The results card fills the window -- its height and its whole width --
   *  and its table scrolls, not the page. */
  fill?: boolean
  children?: ReactNode
}) {
  return (
    <div
      className={cn(
        "min-h-0 flex-1 overflow-y-auto bg-i08-canvas px-6 pt-5 pb-6 lg:px-8",
        fill && "flex flex-col",
      )}
    >
      <div
        className={cn(
          "mx-auto flex w-full flex-col",
          fill ? "min-h-[34rem] flex-1 [&>*:not([data-results-card])]:shrink-0" : "max-w-[1480px]",
        )}
      >
        <Breadcrumbs crumbs={crumbs} />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-2xl leading-tight font-semibold tracking-tight text-foreground">
              {title}
            </h1>
            {summary && (
              <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground">
                {summary}
              </div>
            )}
          </div>
          <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
            {actions && <div className="flex flex-wrap items-center gap-2 sm:justify-end">{actions}</div>}
            <DataFreshness />
          </div>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Breadcrumbs({ crumbs }: { crumbs: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-1.5 flex flex-wrap items-center gap-1 text-[13px] text-muted-foreground">
      {crumbs.map((crumb, index) => (
        <Fragment key={`${crumb.label}-${index}`}>
          {index > 0 && <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />}
          {crumb.href ? (
            <Link href={crumb.href} className="rounded-sm hover:text-i08-link hover:underline">
              {crumb.label}
            </Link>
          ) : (
            <span aria-current={index === crumbs.length - 1 ? "page" : undefined}>{crumb.label}</span>
          )}
        </Fragment>
      ))}
    </nav>
  )
}

/** The dot between two facts in a summary line. */
export function Dot() {
  return (
    <span aria-hidden="true" className="text-muted-foreground/60">
      ·
    </span>
  )
}

/** A white card on the grey page. */
export function Card({ className = "", children }: { className?: string; children: ReactNode }) {
  return (
    <section className={`rounded-xl border border-border bg-card shadow-xs ${className}`}>{children}</section>
  )
}
