import { ListChecks, MessagesSquare, PiggyBank, Scale } from "lucide-react"
import type { ReactNode } from "react"

import { InfoPopover } from "@/features/initiative-8/components/kit/info-popover"
import type { RegisterVerdictSummary } from "@/features/initiative-8/data/live-register"
import { i08Date } from "@/features/initiative-8/utils/format"
import { cn, formatCount } from "@/lib/utils"

/**
 * The four cards above the Repair Register (15-Dec-2026).
 *
 * Asked for so that the register opens on the same four questions the OAR
 * utilisation ledger opens on, in the same order and with the same words:
 * how much is here, how much of it came through the assistant, what the
 * assistant would have saved, and how often we disagree with what was done.
 * Two screens that answer one question each a different way is how a client
 * learns to distrust both.
 *
 * **Not narrowed by the register's filters.** All four are programme totals,
 * as the ledger's are: a card that fell when somebody picked a plant would be
 * read as a per-plant saving, which is not a figure anybody has signed off.
 *
 * "Total lines" followed the filters until 16-Dec-2026, and the open/closed
 * selector was what gave it away -- the headline count moved every time
 * somebody changed the view, so the three cards beside it were a share of a
 * number that would not sit still. It now reads the backend's own
 * `totalLines`, which is the whole register, open and closed, before a single
 * filter. The table underneath says what the filters match; this says what
 * they are matching against.
 *
 * **No currency on the savings.** The Savings column carries none for a
 * reason that does not change on a card: a repair is priced in the vendor's
 * currency and MBEW in the plant's, so summing them gives a magnitude, not an
 * amount of rand. Printing "R" here would be the first place on the screen
 * that claimed otherwise.
 */
export function RegisterCards({
  summary,
  sessionsOnPage,
  pageRows,
}: {
  /** Null where the route failed or a backend older than it answered. The
   *  cards then do not draw at all, rather than drawing zeros. */
  summary: RegisterVerdictSummary | null
  /** Rows on THIS page the assistant raised (`assistantUse` is `AI`), as the
   *  ledger counts them -- it is a per-page figure there and is said to be
   *  one here. */
  sessionsOnPage: number
  pageRows: number
}) {
  if (!summary) return null

  const judged = summary.judged
  const period =
    summary.judgedFrom && summary.judgedTo
      ? `${i08Date(summary.judgedFrom)} – ${i08Date(summary.judgedTo)}`
      : null

  return (
    <div className={cn("mt-5 grid grid-cols-1 gap-4 md:grid-cols-2", summary.enabled && "xl:grid-cols-4")}>
      <Card
        accent="primary"
        icon={<ListChecks className="size-3.5" aria-hidden />}
        label="Total lines"
        value={formatCount(summary.totalLines)}
        hint="Every 80-series line on the register, sent for repair and bought new, open and closed. The filters below do not change it."
      />
      <Card
        accent="healthy"
        icon={<MessagesSquare className="size-3.5" aria-hidden />}
        label="With an assistant session"
        value={formatCount(sessionsOnPage)}
        hint={
          <>
            of the {formatCount(pageRows)} rows on this page were raised through the assistant.
            {summary.enabled && summary.withSession === 0 && (
              <> None of the {formatCount(judged)} judged lines does.</>
            )}
          </>
        }
      />
      {summary.enabled && (
        <>
          <Card
            accent="urgent"
            icon={<PiggyBank className="size-3.5" aria-hidden />}
            label="Savings"
            value={summary.savingValue === null ? "—" : formatCount(Math.round(Number(summary.savingValue)))}
            hint={
              <>
                {formatCount(summary.withSaving)} of the {formatCount(summary.disagree)} lines we disagree with
                carry a figure. Avoided cost, not money recovered — the purchase went ahead.
                {period && <> Lines raised {period}.</>}
              </>
            }
            info={
              <InfoPopover title="Savings">
                <p>
                  The Savings column, summed over the whole register — not the filters, and not this page.
                  Enough on the shelf counts the whole purchase; repair dearer than new counts the excess
                  only.
                </p>
                <p>
                  <strong className="text-foreground">No currency is applied.</strong> The repair price comes
                  from the purchase order, in the vendor&rsquo;s currency, and the new price from MBEW, in the
                  plant&rsquo;s. The figure is a magnitude, not an amount of rand.
                </p>
              </InfoPopover>
            }
          />
          <Card
            accent="urgent"
            icon={<Scale className="size-3.5" aria-hidden />}
            label="We disagree"
            value={formatCount(summary.disagree)}
            hint={
              <>
                of {formatCount(judged)} lines judged: No concern {formatCount(summary.noConcern)} · Awaiting a
                price {formatCount(summary.awaitingPrice)} · Could not tell {formatCount(summary.nothingToSay)}.
                Nothing raised before {i08Date(summary.cutover)} is ever judged.
              </>
            }
          />
        </>
      )}
    </div>
  )
}

type Accent = "primary" | "healthy" | "urgent"

/** The badge tint and the coloured left edge, per tone. */
const BADGE: Record<Accent, string> = {
  primary: "bg-action/10 text-action",
  healthy: "bg-i08-good-tint text-i08-good-ink",
  urgent: "bg-i08-crit-tint text-i08-crit-ink",
}

const EDGE: Record<Accent, string> = {
  primary: "before:bg-action",
  healthy: "before:bg-i08-good-ink",
  urgent: "before:bg-i08-crit-ink",
}

/**
 * One figure: an icon badge and the name on top, the number under it, a line
 * of explanation below.
 *
 * Written out here rather than imported from Initiative 13's `KpiCard`, which
 * is the card this one is modelled on. The two feature folders do not import
 * each other -- I08 reads its tones from the `i08-*` tokens and I13 from its
 * own -- so the shape is copied and the colours are not.
 */
function Card({
  label,
  value,
  hint,
  accent,
  icon,
  info,
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  accent: Accent
  icon?: ReactNode
  info?: ReactNode
}) {
  return (
    <div
      className={cn(
        "relative flex min-w-0 flex-col gap-1 rounded-xl border border-border bg-card px-5 py-4 shadow-xs",
        "before:absolute before:inset-y-4 before:-left-px before:w-[3px] before:rounded-r-full",
        EDGE[accent],
      )}
    >
      <span className="flex min-w-0 items-center gap-2.5 text-sm font-medium text-muted-foreground">
        {icon && (
          <span className={cn("grid size-[30px] shrink-0 place-items-center rounded-lg", BADGE[accent])}>
            {icon}
          </span>
        )}
        <span className="min-w-0">{label}</span>
        {info}
      </span>
      <span className="text-[26px] leading-tight font-semibold tracking-tight text-foreground">{value}</span>
      {hint && <span className="text-[12.5px] leading-snug text-muted-foreground">{hint}</span>}
    </div>
  )
}
