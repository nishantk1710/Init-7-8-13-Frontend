"use client"

import Link from "next/link"
import type { ReactNode } from "react"
import { RotateCcw, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn, formatCount } from "@/lib/utils"

/**
 * The pieces every I08 list screen is built from (I08_Live_UI_Redesign_Plan.md,
 * L0): quick views, tabs, filter chips and the card the table sits in.
 *
 * They write nothing themselves. Each screen owns one `useUrlFilters` and
 * passes its `push` in, so a click on any of them goes through the same
 * transition -- and the results card can show that one pending state.
 */

export type Choice = { value: string; label: string; count?: number }

/**
 * Preset filters as a row of pills, each with its count: "Overdue 104".
 * The selected one is filled. The value "" is "All".
 */
export function QuickViews({
  choices,
  value,
  onSelect,
  label = "Quick views",
}: {
  choices: Choice[]
  value: string
  onSelect: (value: string) => void
  label?: string
}) {
  return (
    <div role="group" aria-label={label} className="mt-5 flex flex-wrap gap-2">
      {choices.map((choice) => {
        const active = choice.value === value
        return (
          <button
            key={choice.value || "all"}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(choice.value)}
            className={cn(
              "inline-flex h-[34px] items-center gap-2 rounded-full border px-3 text-[13.5px] font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              active
                ? "border-action bg-action/10 font-semibold text-action"
                : "border-border bg-card text-muted-foreground hover:border-foreground/25 hover:text-foreground",
            )}
          >
            {choice.label}
            {choice.count !== undefined && <Count value={choice.count} inverted={active} />}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Tabs along a hairline, the selected one underlined: "To declare 104".
 *
 * `oneRow` keeps a long row of tabs on one line, a little tighter, scrolling
 * sideways when the screen is too narrow for it rather than wrapping a lone
 * tab onto a second line (the exception types did, at 1440px).
 */
export function Tabs({
  choices,
  value,
  onSelect,
  label,
  end,
  oneRow = false,
}: {
  choices: Choice[]
  value: string
  onSelect: (value: string) => void
  label: string
  /** Something on the right of the tab row, e.g. the Open / Closed switch. */
  end?: ReactNode
  oneRow?: boolean
}) {
  return (
    <div
      className={cn(
        "mt-5 flex items-end gap-x-1 gap-y-2 border-b border-border",
        oneRow ? "flex-nowrap" : "flex-wrap",
      )}
    >
      <div
        role="tablist"
        aria-label={label}
        className={cn(
          "flex items-end gap-1",
          oneRow ? "min-w-0 flex-1 flex-nowrap overflow-x-auto [scrollbar-width:thin]" : "flex-wrap",
        )}
      >
        {choices.map((choice) => {
          const active = choice.value === value
          return (
            <button
              key={choice.value || "all"}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelect(choice.value)}
              className={cn(
                "relative inline-flex h-11 items-center gap-2 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                oneRow ? "shrink-0 px-3 whitespace-nowrap" : "px-3.5",
                "after:absolute after:inset-x-2.5 after:-bottom-px after:h-0.5 after:origin-center after:rounded-full after:bg-primary after:transition-transform after:duration-200",
                active ? "text-foreground after:scale-x-100" : "text-muted-foreground after:scale-x-0 hover:text-foreground",
              )}
            >
              {choice.label}
              {choice.count !== undefined && <Count value={choice.count} accent={active} />}
            </button>
          )
        })}
      </div>
      {end && <div className="ml-auto shrink-0 pb-1.5">{end}</div>}
    </div>
  )
}

/** A two-way switch: "Open 207 | Closed 0". */
export function Segmented({
  choices,
  value,
  onSelect,
  label,
}: {
  choices: Choice[]
  value: string
  onSelect: (value: string) => void
  label: string
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex gap-0.5 rounded-lg bg-muted p-[3px]">
      {choices.map((choice) => {
        const active = choice.value === value
        return (
          <button
            key={choice.value}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(choice.value)}
            className={cn(
              "inline-flex h-[30px] items-center gap-1.5 rounded-md px-3 text-[13px] font-medium transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              active ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {choice.label}
            {choice.count !== undefined && <span className="tabular-nums opacity-80">{formatCount(choice.count)}</span>}
          </button>
        )
      })}
    </div>
  )
}

function Count({ value, inverted = false, accent = false }: { value: number; inverted?: boolean; accent?: boolean }) {
  return (
    <span
      className={cn(
        "rounded-full px-1.5 text-[12.5px] tabular-nums",
        inverted ? "bg-action/15 text-action" : accent ? "bg-accent text-accent-foreground" : "bg-muted text-muted-foreground",
      )}
    >
      {formatCount(value)}
    </span>
  )
}

/**
 * What the list is filtered by, each removable: "Plant: Gamsberg ✕".
 * Says nothing when nothing is set.
 */
export function FilterChips({
  chips,
  onRemove,
}: {
  chips: { key: string; label: string }[]
  onRemove: (key: string) => void
}) {
  if (chips.length === 0) return null
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
      {chips.map((chip) => (
        <span
          key={chip.key}
          className="inline-flex h-7 items-center gap-1 rounded-full bg-accent pr-1 pl-2.5 text-[13px] font-medium text-accent-foreground"
        >
          {chip.label}
          <button
            type="button"
            onClick={() => onRemove(chip.key)}
            aria-label={`Remove filter ${chip.label}`}
            className="grid size-[22px] place-items-center rounded-full transition-colors outline-none hover:bg-primary/15 focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </span>
      ))}
    </div>
  )
}

/**
 * Clear filters, at the end of a filter bar (8 Dec 2026): the button
 * Initiatives 7 and 13 have -- always there, outlined in the action blue,
 * dimmed while there is nothing to clear. It replaced the chips' "Clear all",
 * which only appeared once two filters were set.
 */
export function ClearFiltersAction({
  active,
  onClear,
  className,
}: {
  /** Whether anything differs from how the page opens. */
  active: boolean
  onClear: () => void
  className?: string
}) {
  return (
    <Button
      type="button"
      size="lg"
      variant="outline"
      disabled={!active}
      onClick={onClear}
      className={cn(
        "shrink-0 px-3.5 border-action bg-action/10 font-semibold text-action shadow-sm hover:bg-action/20 hover:text-action",
        className,
      )}
    >
      <RotateCcw className="size-4" />
      Clear filters
    </Button>
  )
}

/**
 * The white card a table sits in. While the next page or filter loads, a thin
 * bar runs along its top and the rows stay on screen, dimmed: the click is
 * answered at once and nothing jumps.
 *
 * `overflow-clip`, not `overflow-hidden`: hidden would make the card a scroll
 * box, and the table's pinned sideways scrollbar sticks to the page's.
 *
 * A flex column that may shrink (`min-h-0`), as is the box inside it: on an
 * `I08Page fill` screen the card is squeezed to the height left in the window
 * and passes that on to the table, which then scrolls inside it with the
 * pagination row kept below. Elsewhere it is just as tall as what it holds.
 */
export function ResultsCard({
  pending = false,
  className,
  children,
}: {
  pending?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <section
      aria-busy={pending || undefined}
      data-results-card=""
      className={cn(
        "relative mt-3.5 flex min-h-0 flex-col overflow-clip rounded-xl border border-border bg-card shadow-xs",
        className,
      )}
    >
      <div aria-hidden="true" data-on={pending ? "" : undefined} className="i08-progress absolute inset-x-0 top-0 z-30 h-0.5" />
      <div className={cn("flex min-h-0 flex-col transition-opacity duration-150", pending && "opacity-50")}>
        {children}
      </div>
    </section>
  )
}

/**
 * A material as SAP people find it: the number first, in a fixed-width face,
 * then the description. The number used to be 11px grey under an upper-case
 * description, which is the wrong way round for anyone searching by it.
 */
export function MaterialCell({
  code,
  description,
  href,
  extra,
}: {
  code: string
  description?: string | null
  /** Where the material opens -- its repair page -- when there is one. */
  href?: string
  extra?: ReactNode
}) {
  const text = description && description !== code ? description : null
  const body = (
    <>
      <span className="flex items-center gap-1.5 font-mono text-[13.5px] font-medium tracking-tight text-foreground">
        {code}
        {extra}
      </span>
      {text && (
        <span className="block truncate text-[13px] text-muted-foreground" title={text}>
          {text}
        </span>
      )}
    </>
  )
  return href ? (
    <Link href={href} className="flex min-w-0 flex-col leading-snug hover:[&>span:first-child]:text-i08-link hover:[&>span:first-child]:underline">
      {body}
    </Link>
  ) : (
    <div className="flex min-w-0 flex-col leading-snug">{body}</div>
  )
}

/** A field inside a filter panel: its label above the control. */
export function PanelField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1">
      <span className="text-[12.5px] font-medium text-muted-foreground">{label}</span>
      {children}
    </div>
  )
}
