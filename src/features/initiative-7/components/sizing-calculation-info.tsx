"use client"

// The "i" button in the "Move from OAR to Min-Max ordering" card. It opens how the reorder point and max stock were calculated,
// as a step-by-step walkthrough: formula, then the numbers filled in, then the result. The steps are written by the backend from the
// stored trace (deterministic, not AI); this only lays them out. The raw trace sits in a collapsed "Technical details" section.
// Nothing shows when the backend sent no calculation (an older backend).

import { useState } from "react"
import { Info } from "lucide-react"

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { SizingInfo, SizingStep } from "@/features/initiative-7/types/inventory"
import { fallbackChainText, sizingMethodWithModel } from "@/features/initiative-7/utils/sizing-info"

function Step({ step, index }: { step: SizingStep; index: number }) {
  return (
    <li className="space-y-1" data-testid="sizing-step">
      <p className="text-[13px] font-semibold text-foreground">
        {index + 1}. {step.title}
      </p>
      {step.formula && <p className="font-mono text-[12px] text-muted-foreground">{step.formula}</p>}
      {step.numbers && <p className="font-mono text-[12px] text-foreground">{step.numbers}</p>}
      {step.result && <p className="text-[13px] font-semibold text-primary">{step.result}</p>}
      {step.table && (
        <table className="mt-1 text-[12px] tabular-nums">
          <thead>
            <tr>
              {step.table.headers.map((header) => (
                <th key={header} className="pr-4 pb-0.5 text-left font-medium text-muted-foreground">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {step.table.rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex} className="pr-4 py-0.5 text-foreground">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {step.note && <p className="text-[12px] leading-relaxed text-muted-foreground">{step.note}</p>}
    </li>
  )
}

/** The walkthrough itself: the steps in order, a note on a fallback, and the collapsed technical details. Exported so it can be
 * rendered on its own (the dialog around it opens on a click). */
export function SizingCalculationBody({ sizing }: { sizing: SizingInfo }) {
  const calculation = sizing.calculation
  if (!calculation) return null
  const chain = fallbackChainText(sizing.fallbackChain)
  return (
    <>
      <ol className="space-y-4">
        {calculation.steps.map((step, index) => (
          <Step key={`${index}-${step.title}`} step={step} index={index} />
        ))}
      </ol>

      {chain && <p className="text-[12px] text-muted-foreground">A simpler method answered: {chain}.</p>}

      {calculation.technical.length > 0 && (
        <details className="border-t border-border pt-3" data-testid="sizing-technical-details">
          <summary className="cursor-pointer text-[12px] font-medium text-muted-foreground">Technical details</summary>
          <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
            {calculation.technical.map((item) => (
              <div key={item.label} className="min-w-0">
                <dt className="text-[11px] font-medium tracking-[0.5px] text-muted-foreground uppercase">{item.label}</dt>
                <dd className="mt-0.5 text-[12px] break-words text-foreground">{item.value}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </>
  )
}

export function SizingCalculationInfo({ sizing }: { sizing: SizingInfo | undefined }) {
  const [open, setOpen] = useState(false)
  if (!sizing || !sizing.calculation) return null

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
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl" data-testid="sizing-calculation-dialog">
          <DialogHeader>
            <DialogTitle>How the reorder point was calculated</DialogTitle>
            <DialogDescription>
              Method: {sizingMethodWithModel(sizing.methodUsed, sizing.modelType)}. The figures are this material&apos;s own.
            </DialogDescription>
          </DialogHeader>

          <SizingCalculationBody sizing={sizing} />
        </DialogContent>
      </Dialog>
    </>
  )
}
