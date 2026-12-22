"use client"

// How an OAR recommendation's reorder point and max stock were sized -- the method, why, the flags a reviewer should
// know about, and what the other methods would have said. Everything shown is what the backend sent (see
// utils/sizing-info.ts for the wording); nothing here works out a method, a flag or a number.

import type { ReactNode } from "react"
import { Gauge } from "lucide-react"

import { StatusBadge } from "@/components/shared/status-badge"
import { formatCount } from "@/lib/utils"
import type { Recommendation, SizingInfo } from "@/features/initiative-7/types/inventory"
import {
  fallbackChainText,
  sizingFlagInfo,
  sizingFlagsOf,
  sizingMethodLabel,
  sizingMethodWithModel,
} from "@/features/initiative-7/utils/sizing-info"

/** The review flags of a recommendation as badges, each with its plain description on hover and in the text below. */
export function SizingFlagBadges({ flags }: { flags: readonly string[] | undefined }) {
  const shown = sizingFlagsOf(flags)
  if (shown.length === 0) return null
  return (
    <>
      {shown.map((flag) => {
        const info = sizingFlagInfo(flag)
        return (
          <span key={flag} title={info.description}>
            <StatusBadge tone={info.tone}>{info.label}</StatusBadge>
          </span>
        )
      })}
    </>
  )
}

function figure(value: number | null): ReactNode {
  return value === null ? <span className="text-muted-foreground">—</span> : formatCount(value)
}

/** The own-usage reason: what the backend wrote for the method, for a row not sized from similar materials. */
export function SizingReason({ sizing }: { sizing: SizingInfo | undefined }) {
  if (!sizing || sizing.methodUsed === "similarity" || !sizing.reason) return null
  return <p className="text-[13px] leading-relaxed text-foreground">{sizing.reason}</p>
}

/**
 * The sizing card of the review panel. Renders nothing for a stock item or a row from a backend that sends no sizing
 * block, unless the list row alone says something worth showing (a flag).
 */
export function SizingSection({ rec }: { rec: Recommendation }) {
  const sizing = rec.sizing
  const flags = sizingFlagsOf(sizing?.reviewFlags ?? rec.sizingReviewFlags)
  if (!sizing && flags.length === 0) return null

  const method = sizing ? sizingMethodWithModel(sizing.methodUsed, sizing.modelType) : sizingMethodLabel(rec.sizingMethodUsed)
  const asked = sizing && sizing.methodRequested !== sizing.methodUsed ? sizingMethodLabel(sizing.methodRequested) : null
  const chain = sizing ? fallbackChainText(sizing.fallbackChain) : null

  return (
    <div className="rounded-lg border border-border bg-background p-3">
      <h4 className="flex items-center gap-1.5 text-xs font-medium tracking-[0.5px] text-muted-foreground uppercase">
        <Gauge className="size-3.5" />
        How this was sized
      </h4>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <StatusBadge tone="default">{method}</StatusBadge>
        <SizingFlagBadges flags={flags} />
      </div>

      {flags.length > 0 && (
        <ul className="mt-2 list-disc space-y-0.5 pl-4.5 text-[12px] text-muted-foreground">
          {flags.map((flag) => (
            <li key={flag}>{sizingFlagInfo(flag).description}</li>
          ))}
        </ul>
      )}

      {sizing && (asked || chain) && (
        <p className="mt-2 text-[12px] text-muted-foreground">
          {asked && <>Asked for: {asked}. </>}
          {chain && <>Fallback: {chain}.</>}
        </p>
      )}

      {sizing && sizing.keyValues.length > 0 && (
        <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-border pt-2.5 sm:grid-cols-3">
          {sizing.keyValues.map((item) => (
            <div key={item.label} className="min-w-0">
              <dt className="text-[11px] font-medium tracking-[0.5px] text-muted-foreground uppercase">{item.label}</dt>
              <dd className="mt-0.5 text-[13px] break-words text-foreground">{item.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {sizing && sizing.shadow.length > 0 && (
        <div className="mt-2.5 border-t border-border pt-2.5">
          <p className="text-[11px] font-medium tracking-[0.5px] text-muted-foreground uppercase">
            What the other methods would have said
          </p>
          <ul className="mt-1 space-y-0.5 text-[12px] text-muted-foreground">
            {sizing.shadow.map((row) => (
              <li key={row.method}>
                <span className="text-foreground">{sizingMethodLabel(row.method)}</span>
                {": "}
                {row.rop !== null || row.maxStock !== null ? (
                  <>
                    ROP {figure(row.rop)}, Max {figure(row.maxStock)}
                  </>
                ) : (
                  (row.status ?? "no value")
                )}
                {row.note && <> ({row.note})</>}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-[11px] text-muted-foreground">For comparison only; they are not the recommended values.</p>
        </div>
      )}
    </div>
  )
}
