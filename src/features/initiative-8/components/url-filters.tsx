"use client"

import { useEffect, useState, useTransition } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Loader2, X } from "lucide-react"

import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { cn } from "@/lib/utils"

/**
 * A filter's open list: under its button, at least as wide as it, and wider
 * when a name needs it -- up to 30rem, wrapping beyond that. Long vendor and
 * department names were cut off at the button's width (4-Nov-2026). Exported
 * for the Overview's own dropdowns.
 */
export const FILTER_LIST_CLASS =
  "i08-scope w-auto min-w-(--anchor-width) max-w-[min(30rem,calc(100vw-2rem))] [&_[data-slot=select-item]_*]:whitespace-normal"

/**
 * The filter controls of I08's server-paged screens: Justifications, Repair
 * Declarations and Repair Exceptions.
 *
 * Each of those is a server component that reads its filters and page from
 * `searchParams` and fetches one page. These controls only write the URL, and
 * the server re-renders with the page for it -- the I13 OAR screens' pattern
 * (`initiative-13/components/url-filters.tsx`). A filtered queue is a link
 * somebody can send, and back and forward work.
 *
 * Moved here from the justification log when the two queues began paging, so
 * three screens share one copy.
 */

// Radix needs a non-empty value for the "no filter" entry, and this is it.
// NOT "all": the register's line-status filter has a real option whose value
// is the string "all", and while the sentinel was spelt the same, choosing
// "All lines" was read as "clear the filter" -- the parameter was dropped and
// the backend fell back to its default, open. The register then showed open
// lines under a filter that said All (2-Dec-2026). A sentinel has to be a
// value no filter can legitimately carry.
const NO_FILTER = "__none__"

/**
 * What a dropdown writes to the URL when the reader picks `next`.
 *
 * Empty means "leave the parameter out": a URL carrying the default says the
 * same as one that omits it, and the shorter is the link people paste.
 *
 * The bug this is named for: the register's line-status filter has a real
 * option valued "all", and the sentinel above used to be spelt the same.
 * Choosing "All lines" was therefore read as "clear the filter" -- the
 * parameter was dropped, the backend fell back to its default, and the
 * register showed OPEN lines under a filter that said All.
 */
export function filterValueFor(next: string, emptyValue?: string): string {
  return next === NO_FILTER || next === emptyValue ? "" : next
}
const DEBOUNCE_MS = 400

/**
 * `push(patch)` writes the patch into the URL -- an empty value removes the
 * key -- and starts over at page 1, since page 4 of the old filter means
 * nothing in the new one.
 *
 * Inside a transition, so the rows on screen stay while the next page loads
 * instead of blanking. `isPending` is for the spinner that says so; without it
 * the screen would look frozen.
 */
export function useUrlFilters(path: string) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [isPending, startTransition] = useTransition()

  function push(patch: Record<string, string | undefined>) {
    const next = new URLSearchParams(searchParams.toString())
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    next.delete("page")
    const query = next.toString()
    startTransition(() => {
      router.replace(query ? `${path}?${query}` : path, { scroll: false })
    })
  }

  return { push, isPending }
}

/** Reserved whether or not it spins, so the filter row does not jump. */
export function PendingSpinner({ pending }: { pending: boolean }) {
  return (
    <span className="flex size-4 shrink-0 items-center justify-center">
      {pending && (
        <Loader2
          className="size-4 animate-spin text-muted-foreground"
          aria-label="Loading filtered results"
        />
      )}
    </span>
  )
}

/**
 * A dropdown with "all" as its first option. Choosing it writes no value, so a
 * cleared filter and one never set are the same URL.
 */
export function UrlSelect({
  value,
  onChange,
  allLabel,
  options,
  emptyValue,
  neutralValue,
  className,
}: {
  /** The value in the URL; empty for "all". */
  value: string
  onChange: (value: string) => void
  allLabel: string
  options: { value: string; label: string }[]
  /**
   * Which of `options` the empty URL value stands for, when that is not "all".
   *
   * The register's line-status filter is the case this exists for: leaving it
   * out of the URL means OPEN, not everything, because open is what the
   * register has always meant and what the backend defaults to. Without this
   * the implicit "all" entry below is rendered as well as the caller's own
   * "Open lines", and the list shows it twice.
   *
   * With it set, only `options` are rendered, and choosing the empty one
   * clears the parameter rather than writing a value the default already says.
   */
  emptyValue?: string
  /**
   * Which value means "not narrowing anything", when that is not the empty
   * one. Only this value leaves the button untinted.
   *
   * The register's line-status filter is again the case this exists for, and
   * it had the tint exactly backwards (16-Dec-2026). The register opens on
   * OPEN lines, which is a filter, but open is also the absent parameter --
   * so the one state that was narrowing the list was the only one that did
   * not look like it, while "All lines", which narrows nothing, was tinted
   * because `all` happens to be written to the URL.
   *
   * Left unset, this is the empty value and every other filter behaves
   * exactly as before: tinted whenever the URL carries one.
   */
  neutralValue?: string
  className?: string
}) {
  const labels = Object.fromEntries(options.map((o) => [o.value, o.label]))
  const selected = value || emptyValue || ""
  // What the tint asks is "is this list narrowed", not "is there a parameter".
  // The two part company only where `emptyValue` or `neutralValue` is given.
  const narrowed = selected !== (neutralValue ?? "")
  // The whole name on hover: the button keeps to one line.
  const shown = selected ? (labels[selected] ?? selected) : allLabel
  return (
    <Select
      value={selected || NO_FILTER}
      onValueChange={(v) => {
        const next = v ?? NO_FILTER
        // The empty one writes nothing: a URL carrying the default says the
        // same thing as one that leaves it out, and the shorter is the link
        // people paste.
        onChange(filterValueFor(next, emptyValue))
      }}
    >
      {/* A set filter looks set -- tinted, in the link colour -- so a page
          narrowed by one is never mistaken for the whole list. */}
      <SelectTrigger
        title={shown}
        className={cn(
          "h-9 w-full bg-background",
          narrowed && "border-primary/60 bg-accent font-medium text-accent-foreground",
          className
        )}
      >
        <SelectValue placeholder={allLabel}>
          {(shownValue: string) => (shownValue === NO_FILTER ? allLabel : labels[shownValue] ?? shownValue)}
        </SelectValue>
      </SelectTrigger>
      {/* Portalled out of the page, so it carries the I08 look itself. Opens
          under the button rather than over it, so it can be wider. */}
      <SelectContent className={FILTER_LIST_CLASS} alignItemWithTrigger={false} align="start">
        {emptyValue === undefined && <SelectItem value={NO_FILTER}>{allLabel}</SelectItem>}
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/**
 * The search box. It writes the URL once typing settles, not per keystroke:
 * a controlled input reading the URL would re-render from the server on every
 * key and drop characters. Same mechanics as I13's `DebouncedInput`.
 */
export function UrlSearchInput({
  value,
  onCommit,
  placeholder,
  ariaLabel,
  className,
}: {
  value: string
  onCommit: (value: string) => void
  placeholder: string
  ariaLabel: string
  className?: string
}) {
  const [draft, setDraft] = useState(value)

  // Re-sync when the URL changes underneath -- the back button, or Clear.
  // Adjusted during render, React's pattern for state that resets with a prop.
  const [lastValue, setLastValue] = useState(value)
  if (value !== lastValue) {
    setLastValue(value)
    setDraft(value)
  }

  useEffect(() => {
    if (draft === value) return
    const id = setTimeout(() => onCommit(draft.trim()), DEBOUNCE_MS)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft])

  return (
    <div className={cn("relative w-full", className)}>
      <Input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className={cn("h-9 w-full", draft && "pr-8")}
      />
      {draft && (
        <button
          type="button"
          onClick={() => {
            setDraft("")
            onCommit("")
          }}
          aria-label="Clear search"
          title="Clear search"
          className="absolute top-1/2 right-2 flex size-5 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  )
}

/** The values the server says exist, plus the one selected -- so a link to a
 *  value that no longer appears still shows what it is filtering by. */
export function withSelected(values: readonly string[], selected?: string): string[] {
  return selected && !values.includes(selected) ? [...values, selected] : [...values]
}
