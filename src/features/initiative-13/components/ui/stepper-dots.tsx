import { Check } from "lucide-react"

import { cn } from "@/lib/utils"

/** `date`: when the step's document was created, shown under its detail;
 *  `by`: who created it, "Name (ID)" or the ID alone (8 Dec 2026). */
export type Step = {
  key: string
  label: string
  reached: boolean
  detail?: string
  date?: string | null
  by?: string | null
}

function readOut(steps: Step[]): string {
  return steps.map((s) => `${s.label}: ${s.reached ? "reached" : "not reached"}`).join(", ")
}

/**
 * A chain of steps as connected dots: filled green with a tick once reached,
 * a hollow grey ring before. Shape and colour both say it, and the count
 * beside the dots says it in words.
 */
export function StepperDots({ steps, className }: { steps: Step[]; className?: string }) {
  const reached = steps.filter((s) => s.reached).length
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <ol role="img" aria-label={`Journey: ${readOut(steps)}`} className="flex items-center">
        {steps.map((step, i) => (
          <li key={step.key} className="flex items-center" title={`${step.label}: ${step.reached ? "reached" : "not reached"}`}>
            {i > 0 && (
              <span
                aria-hidden
                className={cn("h-0.5 w-3", step.reached && steps[i - 1].reached ? "bg-success" : "bg-border")}
              />
            )}
            <span
              aria-hidden
              className={cn(
                "flex size-3.5 items-center justify-center rounded-full border-2",
                step.reached ? "border-success bg-success" : "border-muted-foreground/40 bg-card"
              )}
            />
          </li>
        ))}
      </ol>
      <span className="text-xs font-semibold text-muted-foreground tabular-nums">
        {reached}/{steps.length}
      </span>
    </div>
  )
}

/** The same chain at full size: every step labelled, with its document or date. */
export function Stepper({ steps, className }: { steps: Step[]; className?: string }) {
  return (
    <div className={cn("max-w-full overflow-x-auto", className)}>
      <ol className="flex min-w-[560px]">
        {steps.map((step, i) => (
          <li key={step.key} className="relative flex flex-1 flex-col items-center gap-2 px-2 text-center">
            {i > 0 && (
              <span
                aria-hidden
                className={cn(
                  "absolute top-3.5 right-1/2 h-0.5 w-full -translate-y-1/2",
                  step.reached && steps[i - 1].reached ? "bg-success" : "bg-border"
                )}
              />
            )}
            <span
              className={cn(
                "relative flex size-7 items-center justify-center rounded-full border-2",
                step.reached ? "border-success bg-success text-white" : "border-muted-foreground/40 bg-card text-muted-foreground"
              )}
            >
              {step.reached ? (
                <Check aria-hidden className="size-4" strokeWidth={3} />
              ) : (
                <span aria-hidden className="text-xs font-semibold">
                  {i + 1}
                </span>
              )}
            </span>
            <span className="text-sm font-semibold text-foreground">{step.label}</span>
            <span className="sr-only">{step.reached ? "Reached." : "Not reached."}</span>
            {step.detail && (
              <span className={cn("text-xs", step.reached ? "text-foreground" : "text-muted-foreground")}>{step.detail}</span>
            )}
            {step.date && <span className="text-xs text-muted-foreground">{step.date}</span>}
            {step.by && (
              <span className="text-xs text-muted-foreground" title="The SAP user who created it (ERNAM), named from SAP's user master">
                by {step.by}
              </span>
            )}
          </li>
        ))}
      </ol>
      {/* What the dots mean (user review, 24 Dec 2026). */}
      <p className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-full bg-success" /> Done
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-full border-2 border-muted-foreground/40 bg-card" /> Not reached yet
        </span>
      </p>
    </div>
  )
}
