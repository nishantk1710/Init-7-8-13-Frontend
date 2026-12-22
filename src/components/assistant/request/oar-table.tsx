"use client"

import { Fragment, useState } from "react"
import {
  AlertTriangle,
  Ban,
  CalendarRange,
  CheckCircle2,
  ChevronDown,
  Info,
  Loader2,
  Lock,
  PiggyBank,
  RefreshCw,
  Sparkles,
  Trash2,
  Undo2,
} from "lucide-react"

import { BlockedNote, Chip, JustificationFields } from "@/components/assistant/request/request-parts"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { ApiReasonCategory } from "@/lib/api/assistant-requests"
import { PATTERN_LABELS, type DemandPattern, type PatternResult } from "@/lib/assistant/request/demand-pattern"
import {
  awaitsWindow,
  choiceOf,
  deliveryTiming,
  headlineQuantityOf,
  highValueOf,
  isAdvisory,
  isGross,
  lineIssues,
  blockedNote,
  blockedStatusOf,
  needsStockCaution,
  oarNeedsJustification,
  openPoLinesOf,
  parseQuantity,
  patternOf,
  purchaseImpactOf,
  requiredOf,
  splitOf,
  suggestionKindOf,
  suggestionSavingOf,
  toNumber,
  withChoice,
  withRequired,
  windowError,
  type HighValue,
  type LineSaving,
  type OarLine,
  type PurchaseImpact,
  type QuantitySplit,
} from "@/lib/assistant/request/lines"
import { justificationPrompt } from "@/lib/assistant/request/suggest"
import { cn, formatIsoDateDMY, formatZAR } from "@/lib/utils"

/**
 * The OAR (I13) rows of a request.
 *
 * Reads left to right in the order the assistant asks: what is on hand, the
 * quantity the requester needs (typed first, 3 Nov), and only then what the
 * assistant suggests -- with a choice to lock the suggestion or their own
 * number, and what the suggestion saves. A reason is asked when their own
 * number is above or below the suggestion; then the consumption window
 * (prefilled from the locked quantity and the usage rate) and the purpose.
 * Every figure is the backend's assessment, exactly as a conversation would
 * show it.
 */
export function OarTable({
  rows,
  patternMode = false,
  lineNumbers,
  showErrors,
  reasons,
  refusedKey,
  onChange,
  onRemove,
}: {
  rows: OarLine[]
  /** Suggestions sized by demand pattern: the window is asked before the suggestion. */
  patternMode?: boolean
  lineNumbers: Map<string, number>
  showErrors: boolean
  reasons: readonly ApiReasonCategory[]
  /** The row submit refused, outlined until it is changed. */
  refusedKey: string | null
  onChange: (next: OarLine) => void
  onRemove: (key: string) => void
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full min-w-[1080px] text-sm">
        <thead className="bg-muted/40 text-left text-[11px] tracking-wide text-muted-foreground uppercase">
          <tr>
            <th className="w-10 px-3 py-2 font-medium">#</th>
            <th className="min-w-36 px-3 py-2 font-medium">Material</th>
            <th className="px-3 py-2 font-medium">On hand</th>
            <th className="w-44 px-3 py-2 font-medium">
              <Step n={1}>You need</Step>
            </th>
            {patternMode ? (
              <>
                <th className="w-40 px-3 py-2 font-medium">
                  <Step n={2}>Consumption window</Step>
                </th>
                <th className="w-56 px-3 py-2 font-medium">
                  <Step n={3}>
                    Suggested <Sparkles className="size-3 text-action" aria-hidden />
                  </Step>
                </th>
              </>
            ) : (
              <>
                <th className="w-48 px-3 py-2 font-medium">
                  <Step n={2}>
                    Suggested <Sparkles className="size-3 text-action" aria-hidden />
                  </Step>
                </th>
                <th className="w-40 px-3 py-2 font-medium">
                  <Step n={3}>Consumption window</Step>
                </th>
              </>
            )}
            <th className="px-3 py-2 font-medium">
              <Step n={4}>Purpose</Step>
            </th>
            <th className="w-36 px-3 py-2 font-medium">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <OarRow
              key={row.key}
              row={row}
              patternMode={patternMode}
              lineNo={lineNumbers.get(row.key) ?? 0}
              showErrors={showErrors}
              reasons={reasons}
              refused={row.key === refusedKey}
              onChange={onChange}
              onRemove={onRemove}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** A numbered step in the column header: the order a row is filled in. */
function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-semibold text-primary-foreground">
        {n}
      </span>
      {children}
    </span>
  )
}

function OarRow({
  row,
  patternMode,
  lineNo,
  showErrors,
  reasons,
  refused,
  onChange,
  onRemove,
}: {
  row: OarLine
  patternMode: boolean
  lineNo: number
  showErrors: boolean
  reasons: readonly ApiReasonCategory[]
  refused: boolean
  onChange: (next: OarLine) => void
  onRemove: (key: string) => void
}) {
  const declined = row.decision === "not_needed"
  const issues = lineIssues(row)
  const blockedStatus = blockedStatusOf(row)
  const quantity = parseQuantity(row.quantity)
  const required = requiredOf(row)
  const choice = choiceOf(row)
  const saving = suggestionSavingOf(row)
  const impact = purchaseImpactOf(row)
  const caution = needsStockCaution(row, impact)
  const justify = oarNeedsJustification(row)
  const kind = suggestionKindOf(row)
  const gross = isGross(row)
  const highValue = highValueOf(row, headlineQuantityOf(row))
  const covered = impact !== null && impact.balance === 0
  // "Use suggested" reserves the plan, or the need when that is smaller (gross plan).
  const suggestedLock =
    row.suggested === null || required === null ? null : gross ? Math.min(row.suggested, required) : row.suggested
  const openPos = openPoLinesOf(row)
  const facts = row.preview.facts ?? {}
  const crossPlant = Array.isArray(facts.crossPlantStock)
    ? (facts.crossPlantStock as { plant: string; stockOnHand: string }[])
    : []
  const err = (name: string) => showErrors && issues.includes(name)
  // Said at the dates as soon as both are entered, not only after "Show what's missing".
  const windowProblem = declined ? null : windowError(row.windowStart, row.windowEnd)

  // The demand pattern behind the suggestion, when the row is sized by one.
  const patternState = row.pattern
  const pattern = patternOf(row)
  const advisory = isAdvisory(row)
  const waiting = awaitsWindow(row)
  const reasonText = pattern?.reason ?? row.preview.suggestion?.reason
  const [showWorking, setShowWorking] = useState(false)

  const suggestedCell = (
    <td className="px-3 py-3">
      {patternState?.status === "loading" ? (
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-border px-2.5 py-2 text-[11px] leading-snug text-muted-foreground">
          <Loader2 className="size-3.5 shrink-0 animate-spin text-action" aria-hidden />
          Checking how this part is used…
        </span>
      ) : required === null ? (
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-border px-2.5 py-2 text-[11px] leading-snug text-muted-foreground">
          <Sparkles className="size-3.5 shrink-0 text-action" aria-hidden />
          {patternMode
            ? "Enter the quantity you need and the consumption window to see the suggestion."
            : "Enter the quantity you need to see the suggestion."}
        </span>
      ) : waiting && pattern ? (
        <span className="inline-flex items-start gap-1.5 rounded-lg border border-dashed border-action/50 px-2.5 py-2 text-[11px] leading-snug text-muted-foreground">
          <CalendarRange className="mt-px size-3.5 shrink-0 text-action" aria-hidden />
          Enter the consumption window: the suggestion depends on how many months it covers.
        </span>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {kind === "suggested" && (
              <span
                className={cn(
                  "inline-flex items-baseline gap-1.5 rounded-lg px-2.5 py-1",
                  advisory ? "bg-notice-tint text-notice-ink" : "bg-accent text-accent-foreground"
                )}
              >
                <span className="text-[11px] font-medium">{advisory ? "Guide" : "Suggested"}</span>
                <span className="font-mono text-lg leading-none font-semibold">{row.suggested}</span>
              </span>
            )}
            {(covered || kind === "covered") && (
              <Chip tone="ready" className="py-1 text-xs">
                <CheckCircle2 className="size-3.5" aria-hidden /> Covered by stock + open PO
              </Chip>
            )}
            {highValue && <HighValueChips value={highValue} />}
            {kind === "none" && (
              <Chip tone="warn" className="py-1 text-xs">
                No suggestion
              </Chip>
            )}
            {advisory && <Chip tone="warn">Engineering review suggested</Chip>}
            {row.changed && (
              <Chip tone="warn" title="The stock figures moved since this row was added; choose again.">
                <RefreshCw className="size-3" /> Updated
              </Chip>
            )}
            {patternState?.status === "error" && (
              <Chip tone="warn" title={patternState.message}>
                Pattern unavailable · today&apos;s rule
              </Chip>
            )}
          </div>
          {reasonText && (
            <p className="text-[11px] leading-snug text-muted-foreground">
              {reasonText}
            </p>
          )}
          {impact && <PurchaseImpactPanel impact={impact} caution={caution} />}
          {kind === "none" ? (
            <div className="flex flex-col gap-1">
              <span className="text-[11px] text-muted-foreground">
                {pattern ? `Your ${required} is used. No reason needed.` : `Your ${required} is used, with a reason.`}
              </span>
              <SplitNote split={splitOf(row, required)} />
            </div>
          ) : (
            <div
              className="flex w-full max-w-60 flex-col gap-1.5"
              role="group"
              aria-label={`Quantity to lock for ${row.materialId}`}
            >
              <LockButton
                due={choice === null}
                chosen={choice === "suggested"}
                onClick={() => onChange(withChoice(row, "suggested"))}
                label={
                  kind === "covered"
                    ? "Not needed"
                    : `Use suggested (${suggestedLock})${advisory ? " · guide" : ""}`
                }
                title={
                  kind === "covered"
                    ? "Stock and open orders already cover it: reserve nothing"
                    : gross && suggestedLock !== row.suggested
                      ? `Reserve ${suggestedLock}: the plan is ${row.suggested}, but never more than you need`
                      : "Reserve the suggested quantity"
                }
              />
              {kind !== "covered" && suggestedLock !== null && <SplitNote split={splitOf(row, suggestedLock)} />}
              <LockButton
                due={choice === null}
                chosen={choice === "own"}
                onClick={() => onChange(withChoice(row, "own"))}
                label={`Use mine (${required})`}
                title="Reserve your own quantity"
              />
              <SplitNote split={splitOf(row, required)} />
            </div>
          )}
          {advisory && (
            <span className="text-[11px] leading-snug text-muted-foreground">
              Advisory: either choice needs no reason, and no saving is counted.
            </span>
          )}
          <SavingStrip
            saving={saving}
            price={toNumber(row.preview.unitPrice?.price)}
            ownChosen={choice === "own"}
            covered={impact !== null && impact.balance === 0}
          />
        </div>
      )}
    </td>
  )
  const windowCell = (
    <td className="px-3 py-3">
      <div className="flex flex-col gap-1">
        <div className="flex flex-col items-start gap-1">
          <Input
            type="date"
            aria-label="Window start"
            value={row.windowStart}
            max={row.windowEnd || undefined}
            disabled={declined}
            aria-invalid={err("window start") || windowProblem !== null}
            aria-describedby={windowProblem ? `window-error-${row.key}` : undefined}
            onChange={(e) =>
              onChange({
                ...row,
                windowStart: e.target.value,
                windowEdited: true,
              })
            }
            className="h-8 w-[8.5rem] text-xs"
          />
          <span className="pl-1 text-[11px] text-muted-foreground">to</span>
          <Input
            type="date"
            aria-label="Window end"
            value={row.windowEnd}
            min={row.windowStart || undefined}
            disabled={declined}
            aria-invalid={err("window end") || windowProblem !== null}
            aria-describedby={windowProblem ? `window-error-${row.key}` : undefined}
            onChange={(e) =>
              onChange({
                ...row,
                windowEnd: e.target.value,
                windowEdited: true,
              })
            }
            className="h-8 w-[8.5rem] text-xs"
          />
        </div>
        {windowProblem && (
          <span id={`window-error-${row.key}`} role="alert" className="text-[11px] font-medium text-destructive">
            {windowProblem}
          </span>
        )}
      </div>
    </td>
  )

  return (
    <Fragment>
      <tr
        className={cn(
          "border-t border-border align-top",
          declined && "bg-muted/30",
          blockedStatus && "bg-destructive/5",
          (refused || blockedStatus) && "outline-2 -outline-offset-2 outline-destructive"
        )}
      >
        <td className="px-3 py-3 font-mono text-xs text-muted-foreground">/{lineNo}</td>
        <td className="px-3 py-3">
          <div className="flex flex-col gap-0.5">
            <span className="font-mono text-xs font-semibold text-foreground">{row.materialId}</span>
            <span className={cn("text-sm text-foreground", declined && "line-through opacity-60")}>
              {row.description ?? <span className="text-muted-foreground italic">No description</span>}
            </span>
            <span className="text-[11px] text-muted-foreground">
              Plant <span className="font-mono">{row.plant}</span>
            </span>
            {blockedStatus && (
              <Chip tone="bad" title="MARC-MMSTA: material status at this plant in SAP">
                Blocked in SAP · status {blockedStatus}
              </Chip>
            )}
            {pattern && (
              <div className="mt-1 flex flex-col items-start gap-1">
                <PatternChip pattern={pattern.classification.pattern} />
                <span className="text-[11px] text-muted-foreground">
                  Issued in {pattern.classification.issueMonths} of {pattern.classification.months} months
                </span>
                <button
                  type="button"
                  aria-expanded={showWorking}
                  onClick={() => setShowWorking((v) => !v)}
                  className="inline-flex items-center gap-0.5 text-[11px] font-medium text-action underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <ChevronDown className={cn("size-3 transition-transform", showWorking && "rotate-180")} aria-hidden />
                  {showWorking ? "Hide usage graph" : "Show usage graph"}
                </button>
              </div>
            )}
          </div>
        </td>
        <td className="px-3 py-3 text-xs text-muted-foreground">
          <dl className="grid grid-cols-[auto_auto] gap-x-2 gap-y-0.5">
            <dt>Stock</dt>
            <dd className="font-mono text-foreground">{figure(facts.stockOnHand)}</dd>
            <dt>Open PO</dt>
            <dd className="font-mono text-foreground">{figure(facts.openPoQuantity)}</dd>
            <dt>Use/month</dt>
            <dd
              className="font-mono text-foreground"
              title={pattern ? "Average of the 24 months of history" : undefined}
            >
              {pattern ? figure(pattern.monthlyUse) : figure(facts.averageMonthlyConsumption)}
            </dd>
            {pattern ? (
              <>
                <dt>Issue months</dt>
                <dd className="font-mono whitespace-nowrap text-foreground">
                  {pattern.classification.issueMonths}/{pattern.classification.months}
                </dd>
              </>
            ) : (
              <>
                <dt>Issues 12m</dt>
                <dd className="font-mono text-foreground">{figure(facts.consumptionCount12m)}</dd>
              </>
            )}
          </dl>
          {openPos.length > 0 && (
            <div className="mt-1.5 flex flex-col gap-0.5 text-[11px]">
              <span className="font-medium text-foreground">Open PO lines</span>
              <ul className="flex flex-col gap-0.5">
                {openPos.map((po) => {
                  const timing = deliveryTiming(po.expectedDate, row.windowStart, row.windowEnd, isoToday())
                  return (
                    <li key={`${po.poNumber}/${po.poItem}`} className="leading-snug">
                      <span className="font-mono text-foreground">
                        {po.poNumber}/{po.poItem.replace(/^0+/, "")}
                      </span>{" "}
                      · {qty(po.openQuantity)} open ·{" "}
                      {po.expectedDate ? `expected ${formatIsoDateDMY(po.expectedDate)}` : "no expected date"}
                      {timing && (
                        <span className={cn(timing === "overdue" ? "font-medium text-notice-ink" : "text-muted-foreground")}>
                          {" "}
                          ({timing})
                        </span>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
          {crossPlant.length > 0 && (
            <div className="mt-1 text-[11px]">
              Other plants: {crossPlant.map((c) => `${figure(c.stockOnHand)} at ${c.plant}`).join(", ")}
            </div>
          )}
        </td>
        <td className="px-3 py-3">
          <Input
            inputMode="numeric"
            aria-label={`Quantity you need for ${row.materialId}`}
            value={row.required ?? ""}
            disabled={declined}
            aria-invalid={err("required quantity")}
            placeholder="Enter"
            onChange={(e) =>
              onChange(withRequired({ ...row, changed: false }, e.target.value, choice === "own" ? "own" : null))
            }
            className={cn(
              // Wide enough for 100,000 and more (user review, Dec 2026).
              "h-8 w-40 font-mono",
              !declined && required === null && "border-action ring-2 ring-action/20"
            )}
          />
        </td>
        {patternMode ? (
          <>
            {windowCell}
            {suggestedCell}
          </>
        ) : (
          <>
            {suggestedCell}
            {windowCell}
          </>
        )}
        <td className="px-3 py-3">
          <Input
            aria-label={`Purpose for ${row.materialId}`}
            value={row.purpose}
            disabled={declined}
            aria-invalid={err("purpose")}
            placeholder="What for"
            onChange={(e) => onChange({ ...row, purpose: e.target.value })}
            className="h-8 w-full min-w-24"
          />
        </td>
        <td className="px-3 py-3">
          <RowStatus declined={declined} issues={issues} />
          <div className="mt-1.5 -ml-2 flex flex-wrap items-center gap-0.5">
            <Button
              type="button"
              variant="ghost"
              size="xs"
              title={declined ? "Needed after all" : "After the assessment, this part is not needed"}
              onClick={() =>
                onChange(
                  declined
                    ? // Back to proceed: a locked "nothing needed" no longer holds.
                      withRequired({ ...row, decision: "proceed" }, row.required ?? "", choice === "own" ? "own" : null)
                    : { ...row, decision: "not_needed" }
                )
              }
            >
              {declined ? <Undo2 /> : <Ban />}
              {declined ? "Undo" : "Not needed"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              title="Remove from request"
              aria-label={`Remove ${row.materialId}`}
              onClick={() => onRemove(row.key)}
            >
              <Trash2 className="text-destructive/80" />
            </Button>
          </div>
        </td>
      </tr>
      {blockedStatus && (
        <tr className="align-top">
          <td />
          <td colSpan={7} className="px-3 pb-3">
            <BlockedNote note={blockedNote(row, blockedStatus)} />
          </td>
        </tr>
      )}
      {pattern && showWorking && (
        <tr className="align-top">
          <td />
          <td colSpan={7} className="px-3 pb-3">
            <UsageGraph result={pattern} />
          </td>
        </tr>
      )}
      {justify && quantity !== null && (
        <tr className="align-top">
          <td />
          <td colSpan={7} className="px-3 pb-3">
            <JustificationFields
              idPrefix={row.key}
              prompt={justificationPrompt(row.suggested, quantity)}
              value={row.justification}
              showErrors={showErrors}
              reasons={reasons}
              onChange={(justification) => onChange({ ...row, justification })}
            />
          </td>
        </tr>
      )}
    </Fragment>
  )
}

/**
 * One of the two quantity choices, a button of its own. Before either is
 * locked both are outlined in the action blue, so the choice reads as due;
 * the locked one fills, the other stays outlined to switch to.
 */
function LockButton({
  due,
  chosen,
  label,
  title,
  onClick,
}: {
  due: boolean
  chosen: boolean
  label: string
  title: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={chosen}
      title={title}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 w-full items-center justify-center gap-1 rounded-md border px-3 text-xs font-medium whitespace-nowrap transition-colors",
        "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
        chosen
          ? "border-primary bg-primary text-primary-foreground shadow-sm"
          : due
            ? "border-action bg-action/5 text-action hover:bg-action/10"
            : "border-border bg-background text-foreground hover:border-action hover:text-action"
      )}
    >
      {chosen && <Lock className="size-3" aria-hidden />}
      {label}
    </button>
  )
}

/** Today in the browser's own calendar, `YYYY-MM-DD` (never toISOString: that is UTC). */
function isoToday(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

/**
 * How a quantity would be met, under its button: stock first, then open PO,
 * and a new PR for the rest with its cost (user review, Dec 2026).
 */
function SplitNote({ split }: { split: QuantitySplit }) {
  const parts = [
    split.fromStock > 0 ? `${qty(split.fromStock)} from stock` : null,
    split.fromOpenPo > 0 ? `${qty(split.fromOpenPo)} from open PO` : null,
    split.newPr > 0 ? `new PR ${qty(split.newPr)}` : "no new PR",
  ].filter(Boolean)
  return (
    <span className="-mt-0.5 pl-1 text-[11px] leading-snug text-muted-foreground">
      {parts.join(" · ")}
      {split.newPr > 0 && split.newPrValue !== null && (
        <span className="text-foreground"> · {formatZAR(split.newPrValue)}</span>
      )}
    </span>
  )
}

/**
 * The one red heading (user review, Dec 2026), "High value procurement": a
 * costly item at any quantity, or a costly reservation of anything (quantity ×
 * unit price). On price alone, even when stock on hand and open PO cover it.
 */
function HighValueChips({ value }: { value: HighValue }) {
  if ((!value.item && !value.procurement) || value.price === null || value.value === null) return null
  const reasons = [
    value.item && value.itemLimit !== null ? `one unit costs ${formatZAR(value.itemLimit)} or more` : null,
    value.procurement && value.procurementLimit !== null
      ? `quantity × unit price is ${formatZAR(value.procurementLimit)} or more`
      : null,
  ].filter(Boolean)
  return (
    <Chip
      tone="bad"
      className="py-1 text-xs whitespace-normal"
      title={reasons.length ? `High value procurement: ${reasons.join("; ")}` : undefined}
    >
      <AlertTriangle className="size-3.5 shrink-0" aria-hidden /> High value procurement · {formatZAR(value.value)}
      {value.item && ` (${rand(value.price)} per unit)`}
    </Chip>
  )
}

/** A unit price with its cents: "R 59,745.08". */
function rand(amount: number): string {
  return `R ${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/** A quantity with thousands separators: 73150 -> "73,150". */
function qty(value: number): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: 2 })
}

/**
 * What the quantity the requester needs means for purchasing (user review,
 * Dec 2026). SAP meets a reservation from stock and open PO first and raises a
 * PR only for the balance, so the cost shown is the balance's, not the whole
 * quantity's. Amber when stock is already there and the PR has no suggestion
 * behind it: a prompt to review the quantity.
 */
function PurchaseImpactPanel({ impact, caution }: { impact: PurchaseImpact; caution: boolean }) {
  const { required, held, stock, openPo, balance, coverMonths, monthlyUse, price, priceNote, balanceValue, requiredValue } =
    impact
  // Wording as VZI's user review (Dec 2026) puts it, observations 1, 3, 4 and 5.
  const lasts =
    coverMonths !== null && monthlyUse !== null
      ? `Available quantity will last about ${num(coverMonths, 1)} month${coverMonths === 1 ? "" : "s"} (usage ${qty(
          Math.round(monthlyUse * 100) / 100
        )}/month).`
      : null
  const holding =
    stock !== null || openPo !== null
      ? `Stock ${qty(stock ?? 0)} and open PO ${qty(openPo ?? 0)}`
      : `Stock and open PO ${qty(held ?? 0)}`
  const costText =
    price !== null
      ? `Cost: ${rand(price)} per unit${requiredValue !== null ? ` · total cost of ${qty(required)}: ${formatZAR(requiredValue)}` : ""}`
      : (priceNote ?? "No price")
  const covered = balance === 0
  return (
    <div
      role={caution ? "alert" : undefined}
      className={cn(
        "flex items-start gap-2 rounded-lg border-l-[3px] px-2.5 py-1.5",
        caution ? "border-notice bg-notice-tint/70" : "border-action bg-accent/40"
      )}
    >
      {caution ? (
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-notice" aria-hidden />
      ) : (
        <Info className="mt-0.5 size-4 shrink-0 text-action" aria-hidden />
      )}
      <div className="flex min-w-0 flex-col gap-0.5 text-[11px] leading-snug text-muted-foreground">
        {covered ? (
          <>
            <span className="text-xs font-semibold text-foreground">No new PR / PO will be created</span>
            <span>
              {holding} cover this reservation of {qty(required)}. No procurement impact – the reservation is only for
              issue.
            </span>
            <span>No further buying recommended at this stage.</span>
          </>
        ) : caution ? (
          <>
            <span className="text-xs font-semibold text-notice-ink">Caution</span>
            <span>
              {qty(held ?? 0)} is already available. This request may trigger a further PR of{" "}
              <span className="font-mono text-foreground">{qty(balance)}</span>. Please review the quantity if genuinely
              required.
            </span>
            {balanceValue !== null && (
              <span className="text-foreground">Financial impact: {formatZAR(balanceValue)}</span>
            )}
          </>
        ) : (
          <>
            <span className="text-xs font-semibold text-foreground">
              PR will be created only for the balance: {qty(balance)}
            </span>
            <span>
              {held !== null && held > 0
                ? `Analysis on the balance quantity only, after ${holding.charAt(0).toLowerCase()}${holding.slice(1)}.`
                : "No stock or open PO: the whole quantity is the balance."}
            </span>
            {balanceValue !== null && (
              <span className="text-foreground">Financial impact: {formatZAR(balanceValue)}</span>
            )}
          </>
        )}
        {lasts && <span>{lasts}</span>}
        <span>{costText}</span>
      </div>
    </div>
  )
}

/**
 * What taking the suggestion saves on the row, under the choice: the rand
 * amount and the sum behind it. Dimmed when the requester keeps their own
 * number, since that saving is then not counted.
 */
function SavingStrip({
  saving,
  price,
  ownChosen,
  covered = false,
}: {
  saving: LineSaving | null
  price: number | null
  ownChosen: boolean
  /** Stock and open PO cover the request: the impact panel already says nothing is bought. */
  covered?: boolean
}) {
  if (saving === null || saving.units === null) return null
  if (saving.units === 0 && covered) return null
  if (saving.units === 0) {
    return <span className="text-[11px] text-muted-foreground">No saving: you need no more than the suggestion.</span>
  }
  const units = `${saving.units} unit${saving.units === 1 ? "" : "s"}`
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-lg border-l-[3px] border-success bg-success/10 px-2.5 py-1.5",
        ownChosen && "opacity-60"
      )}
    >
      <PiggyBank className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
      <div className="flex min-w-0 flex-col">
        <span className="text-sm font-semibold whitespace-nowrap text-success">
          Saves {saving.value === null ? units : formatZAR(saving.value)}
        </span>
        <span className="text-[11px] leading-snug text-muted-foreground">
          {saving.value !== null && price !== null
            ? `${saving.units} × ${rand(price)}`
            : `${units} · ${saving.priceNote ?? "No price"}`}
        </span>
        {ownChosen && (
          <span className="text-[11px] leading-snug text-muted-foreground">Not counted: your own number is used.</span>
        )}
      </div>
    </div>
  )
}

const PATTERN_TONE: Record<DemandPattern, string> = {
  SMOOTH: "border-border bg-muted text-foreground",
  ERRATIC: "border-border bg-muted text-foreground",
  INTERMITTENT: "border-action/30 bg-accent text-accent-foreground",
  LUMPY: "border-notice/60 bg-notice-tint text-notice-ink",
  UNCLASSIFIED: "border-notice/60 bg-notice-tint text-notice-ink",
}

/** MOCK: the demand pattern as a tag under the material. */
function PatternChip({ pattern }: { pattern: DemandPattern }) {
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
        PATTERN_TONE[pattern]
      )}
    >
      {PATTERN_LABELS[pattern]}
    </span>
  )
}

/** Up to two decimals, no trailing zeros: 3.2857 -> "3.29", 2.0 -> "2". */
function num(value: number, digits = 2): string {
  return String(Math.round(value * 10 ** digits) / 10 ** digits)
}

/**
 * The months the suggestion was sized from, as a bar per month: how often and
 * how much the part is issued. A Lumpy part's largest month is marked.
 */
function UsageGraph({ result }: { result: PatternResult }) {
  const c = result.classification
  const max = Math.max(1, ...result.series.map((m) => m.quantity))
  const first = result.series[0]?.month
  const last = result.series[result.series.length - 1]?.month
  return (
    <div className="flex max-w-2xl flex-col gap-2 rounded-lg border border-border bg-muted/30 p-3">
      <span className="text-xs font-semibold text-foreground">
        Issues per month{first && last ? `, ${first} to ${last}` : ""}
      </span>
      <div className="flex h-24 items-end gap-[3px]" role="img" aria-label="Monthly issues">
        {result.series.map((m) => (
          <div
            key={m.month}
            title={`${m.month}: ${num(m.quantity)}`}
            className={cn(
              "min-w-0 flex-1 rounded-t-sm",
              m.quantity <= 0
                ? "h-0.5 bg-border"
                : c.pattern === "LUMPY" && m.quantity === result.largestMonth
                  ? "bg-notice"
                  : "bg-action"
            )}
            style={m.quantity > 0 ? { height: `${Math.max(4, (m.quantity / max) * 100)}%` } : undefined}
          />
        ))}
      </div>
      <div className="flex justify-between font-mono text-[10px] text-muted-foreground">
        <span>{first}</span>
        <span>max {num(max)}</span>
        <span>{last}</span>
      </div>
    </div>
  )
}

/** A backend figure as a plain number ("4.000" -> "4"); a dash when absent. */
export function figure(value: unknown): string {
  const n = toNumber(value)
  // At most two decimals: a monthly rate of 1/3 reads 0.33, not 0.3333333333.
  return n === null ? "—" : String(Math.round(n * 100) / 100)
}

export function RowStatus({
  declined,
  issues,
  declinedLabel = "Not needed",
}: {
  declined: boolean
  issues: string[]
  declinedLabel?: string
}) {
  if (declined) return <Chip tone="muted">{declinedLabel}</Chip>
  if (issues.length === 0) return <Chip tone="ready">Ready</Chip>
  return (
    <div className="flex flex-col gap-0.5">
      <Chip tone="todo" className="whitespace-normal">Needs {issues.length === 1 ? issues[0] : `${issues.length} things`}</Chip>
      {issues.length > 1 && <span className="text-[11px] leading-snug text-muted-foreground">{issues.join(", ")}</span>}
    </div>
  )
}
