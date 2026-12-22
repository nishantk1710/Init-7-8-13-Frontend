"use client"

// The "i" button in the "Move from OAR to Min-Max ordering" card. It opens how the reorder point and max stock were calculated for
// a row sized from the material's own usage. Nothing shows for a row sized from similar materials. Every number is what the backend
// sent; the wording of the rule is in utils/sizing-info.ts.

import { useState } from "react"
import { Info } from "lucide-react"

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { SizingInfo } from "@/features/initiative-7/types/inventory"
import { fallbackChainText, sizingCalculation } from "@/features/initiative-7/utils/sizing-info"

export function SizingCalculationInfo({ sizing }: { sizing: SizingInfo | undefined }) {
  const [open, setOpen] = useState(false)
  const calculation = sizingCalculation(sizing)
  if (!sizing || !calculation) return null
  const chain = fallbackChainText(sizing.fallbackChain)

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="How the reorder point was calculated"
        title="How the reorder point was calculated"
        data-testid="sizing-calculation-button"
        className="inline-flex size-5 items-center justify-center rounded-full text-primary hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <Info className="size-4" aria-hidden="true" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl" data-testid="sizing-calculation-dialog">
          <DialogHeader>
            <DialogTitle>How the reorder point was calculated</DialogTitle>
            <DialogDescription>Method: {calculation.method}. The figures are this material&apos;s own.</DialogDescription>
          </DialogHeader>

          {sizing.reason && <p className="text-[13px] leading-relaxed text-foreground">{sizing.reason}</p>}

          {sizing.keyValues.length > 0 && (
            <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 border-t border-border pt-3 sm:grid-cols-2">
              {sizing.keyValues.map((item) => (
                <div key={item.label} className="min-w-0">
                  <dt className="text-[11px] font-medium tracking-[0.5px] text-muted-foreground uppercase">{item.label}</dt>
                  <dd className="mt-0.5 text-[13px] break-words text-foreground">{item.value}</dd>
                </div>
              ))}
            </dl>
          )}

          <div className="space-y-1.5 border-t border-border pt-3 text-[12.5px] leading-relaxed text-muted-foreground">
            <p>{calculation.formula}</p>
            <p>{calculation.maxRule}</p>
            <p>{calculation.safetyNote}</p>
            {chain && <p>A simpler method answered: {chain}.</p>}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
