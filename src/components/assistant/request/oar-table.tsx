"use client"

import { useState } from "react"
import {
  AlertTriangle,
  Ban,
  CalendarRange,
  Check,
  CheckCircle2,
  ChevronDown,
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
import { PATTERN_LABELS, splitFormula, type DemandPattern, type PatternResult } from "@/lib/assistant/request/demand-pattern"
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
import { sentences } from "@/lib/assistant/request/sentences"
import { justificationPrompt } from "@/lib/assistant/request/suggest"
import { cn, formatIsoDateDMY, formatZAR } from "@/lib/utils"

/**
 * The OAR (I13) lines of a request, one card per material (user review, Dec
 * 2026: layout "A", chosen 23 Dec).
 *
 * Top to bottom: what SAP holds as tiles (stock, open PO, unit price, use a
 * month, the cost of the need); the high-value heading; the quantity needed and
 * the consumption window; then the suggestion with its working as bullets
 * beside two separate choices, "Use suggested" in green (with what it saves)
 * and "Use mine" in red, each saying what stock, open PO and a new PR give;
 * then the purchasing note, open PO lines and the purpose. Every figure is the
 * backend's assessment, exactly as before: only the layout changed.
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
    <ul className="flex flex-col gap-3">
      {rows.map((row) => (
        <li key={row.key}>
          <OarRow
            row={row}
            patternMode={patternMode}
            lineNo={lineNumbers.get(row.key) ?? 0}
            showErrors={showErrors}
            reasons={reasons}
            refused={row.key === refusedKey}
            onChange={onChange}
            onRemove={onRemove}
          />
        </li>
      ))}
    </ul>
  )
}

/** A numbered step on a field's label: the order a line is filled in. */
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

const FIELD_LABEL = "flex flex-col gap-1 text-xs font-medium text-muted-foreground"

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
  // "Use suggested" reserves the whole plan, even above the need (23-Dec-2026).
  const suggestedLock = row.suggested === null || required === null ? null : row.suggested
  const ownSplit = required === null ? null : splitOf(row, required)
  const suggestedSplit = suggestedLock === null ? null : splitOf(row, suggestedLock)
  // The suggestion itself needs no new PR: stock and open PO cover the whole plan.
  const suggestedCovered = suggestedSplit !== null && suggestedSplit.quantity > 0 && suggestedSplit.newPr === 0
  const openPos = openPoLinesOf(row)
  const facts = row.preview.facts ?? {}
  const crossPlant = Array.isArray(facts.crossPlantStock)
    ? (facts.crossPlantStock as { plant: string; stockOnHand: string }[])
    : []
  const price = toNumber(row.preview.unitPrice?.price)
  const needValue = impact?.requiredValue ?? (price !== null && required !== null ? price * required : null)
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
  const ready = patternState?.status !== "loading" && required !== null && !(waiting && pattern)

  const windowField = (n: number) => (
    <div className="flex flex-col gap-1">
      <span className={FIELD_LABEL}>
        <Step n={n}>Consumption window</Step>
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="date"
          aria-label="Window start"
          value={row.windowStart}
          max={row.windowEnd || undefined}
          disabled={declined}
          aria-invalid={err("window start") || windowProblem !== null}
          aria-describedby={windowProblem ? `window-error-${row.key}` : undefined}
          onChange={(e) => onChange({ ...row, windowStart: e.target.value, windowEdited: true })}
          className="h-10 w-40 font-mono"
        />
        <span className="text-xs text-muted-foreground">to</span>
        <Input
          type="date"
          aria-label="Window end"
          value={row.windowEnd}
          min={row.windowStart || undefined}
          disabled={declined}
          aria-invalid={err("window end") || windowProblem !== null}
          aria-describedby={windowProblem ? `window-error-${row.key}` : undefined}
          onChange={(e) => onChange({ ...row, windowEnd: e.target.value, windowEdited: true })}
          className="h-10 w-40 font-mono"
        />
      </div>
      {windowProblem && (
        <span id={`window-error-${row.key}`} role="alert" className="text-xs font-medium text-destructive">
          {windowProblem}
        </span>
      )}
    </div>
  )

  return (
    <article
      aria-label={`Line ${lineNo}: ${row.materialId}`}
      className={cn(
        "overflow-hidden rounded-xl border border-border bg-card",
        declined && "bg-muted/30",
        (refused || blockedStatus) && "outline-2 -outline-offset-2 outline-destructive"
      )}
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-4 py-3">
        <span className="font-mono text-xs text-muted-foreground">/{lineNo}</span>
        <span className="font-mono text-sm font-semibold text-foreground">{row.materialId}</span>
        <span className={cn("min-w-0 text-sm text-foreground", declined && "line-through opacity-60")}>
          {row.description ?? <span className="text-muted-foreground italic">No description</span>}
        </span>
        <span className="text-xs text-muted-foreground">
          Plant <span className="font-mono">{row.plant}</span>
        </span>
        {pattern && <PatternChip pattern={pattern.classification.pattern} />}
        {blockedStatus && (
          <Chip tone="bad" title="MARC-MMSTA: material status at this plant in SAP">
            Blocked in SAP · status {blockedStatus}
          </Chip>
        )}
        {row.changed && (
          <Chip tone="warn" title="The stock figures moved since this row was added; choose again.">
            <RefreshCw className="size-3" /> Updated
          </Chip>
        )}
        <span className="ml-auto flex flex-wrap items-center gap-2">
          {!blockedStatus && <RowStatus declined={declined} issues={issues} />}
          {!blockedStatus && (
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
          )}
          <Button
            type="button"
            variant="outline"
            size="icon-lg"
            className="size-11"
            title="Remove from request"
            aria-label={`Remove ${row.materialId}`}
            onClick={() => onRemove(row.key)}
          >
            <Trash2 className="text-destructive/80" aria-hidden />
          </Button>
        </span>
      </header>

      {/* Blocked in SAP: nothing to fill in until SAP unblocks it (23-Dec-2026). */}
      {blockedStatus ? (
        <BlockedNote note={blockedNote(blockedStatus)} className="m-4" />
      ) : (
      <div className="flex flex-col gap-4 p-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Tile label="Stock on hand" value={figure(facts.stockOnHand)} />
          <Tile label="Open PO" value={figure(facts.openPoQuantity)} />
          <Tile
            label="Unit price"
            value={price === null ? "—" : rand(price)}
            note={price === null ? (row.preview.unitPrice?.note ?? "No price") : "For 1 item · MBEW"}
            highlight
          />
          <Tile
            label="Use / month"
            value={pattern ? figure(pattern.monthlyUse) : figure(facts.averageMonthlyConsumption)}
            note={
              pattern
                ? `Issued in ${pattern.classification.issueMonths} of ${pattern.classification.months} months`
                : `Issues in 12 months: ${figure(facts.consumptionCount12m)}`
            }
          />
          <Tile
            label="Cost of your need"
            value={needValue === null ? "—" : formatZAR(needValue)}
            note={
              required === null
                ? "Enter the quantity you need"
                : price === null
                  ? `${qty(required)} × unit price`
                  : `${qty(required)} × ${rand(price)}`
            }
          />
        </div>

        {highValue && <HighValueBar value={highValue} />}

        <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
          <label className={FIELD_LABEL}>
            <Step n={1}>You need</Step>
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
                "h-11 w-64 font-mono text-lg",
                !declined && required === null && "border-action ring-2 ring-action/20"
              )}
            />
          </label>
          {windowField(patternMode ? 2 : 3)}
        </div>

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              <Step n={patternMode ? 3 : 2}>
                Suggested <Sparkles className="size-3 text-action" aria-hidden />
              </Step>
            </span>
            {patternState?.status === "loading" ? (
              <Placeholder icon={<Loader2 className="size-3.5 shrink-0 animate-spin text-action" aria-hidden />}>
                Checking how this part is used…
              </Placeholder>
            ) : required === null ? (
              <Placeholder icon={<Sparkles className="size-3.5 shrink-0 text-action" aria-hidden />}>
                {patternMode
                  ? "Enter the quantity you need and the consumption window to see the suggestion."
                  : "Enter the quantity you need to see the suggestion."}
              </Placeholder>
            ) : waiting && pattern ? (
              <Placeholder icon={<CalendarRange className="size-3.5 shrink-0 text-action" aria-hidden />}>
                Enter the consumption window: the suggestion depends on how many months it covers.
              </Placeholder>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-1.5">
                  {kind === "suggested" && (
                    <span
                      className={cn(
                        "inline-flex items-baseline gap-1.5 rounded-lg px-2.5 py-1",
                        advisory ? "bg-notice-tint text-notice-ink" : "bg-accent text-accent-foreground"
                      )}
                    >
                      <span className="text-xs font-medium">{advisory ? "Guide" : "Suggested"}</span>
                      <span className="font-mono text-2xl leading-none font-semibold">{row.suggested}</span>
                    </span>
                  )}
                  {(suggestedCovered || kind === "covered") && (
                    <Chip tone="ready" className="py-1 text-xs">
                      <CheckCircle2 className="size-3.5" aria-hidden /> Covered by stock + open PO
                    </Chip>
                  )}
                  {kind === "none" && (
                    <Chip tone="warn" className="py-1 text-xs">
                      No suggestion
                    </Chip>
                  )}
                  {advisory && <Chip tone="warn">Engineering review suggested</Chip>}
                  {patternState?.status === "error" && (
                    <Chip tone="warn" title={patternState.message}>
                      Pattern unavailable · today&apos;s rule
                    </Chip>
                  )}
                </div>
                {reasonText && <Bullets items={sentences(reasonText)} className="text-muted-foreground" />}
                {advisory && (
                  <span className="text-xs leading-snug text-muted-foreground">
                    Advisory: either choice needs no reason, and no saving is counted.
                  </span>
                )}
              </>
            )}
          </div>

          {ready && required !== null && kind === "none" && (
            <div className="flex items-start gap-2 rounded-xl border border-notice/60 bg-notice-tint p-3 text-sm text-notice-ink">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-notice" aria-hidden />
              <span>No suggestion for this material: only your quantity can be used.</span>
            </div>
          )}
          {ready && required !== null && kind !== "none" && (
            <ChoicePanel
              tone="suggested"
              chosen={choice === "suggested"}
              otherChosen={choice === "own"}
              materialId={row.materialId}
              onClick={() => onChange(withChoice(row, "suggested"))}
              label={kind === "covered" ? "Not needed" : `Use suggested (${qty(suggestedLock ?? 0)})${advisory ? " · guide" : ""}`}
              title={kind === "covered" ? "Stock and open orders already cover it: reserve nothing" : "Reserve the suggested quantity"}
              split={kind !== "covered" ? suggestedSplit : null}
              price={price}
              footer={
                <>
                  {gross && suggestedLock !== null && suggestedSplit && ownSplit && suggestedLock > required && (
                    <AbovePlanNote plan={suggestedLock} need={required} extraPr={suggestedSplit.newPr - ownSplit.newPr} price={price} />
                  )}
                  <SavingNote
                    saving={saving}
                    price={price}
                    ownChosen={choice === "own"}
                    ownPr={ownSplit?.newPr ?? null}
                    suggestedPr={suggestedSplit?.newPr ?? null}
                  />
                </>
              }
            />
          )}
          {ready && required !== null && (
            <ChoicePanel
              tone="own"
              chosen={choice === "own" || kind === "none"}
              otherChosen={choice === "suggested"}
              materialId={row.materialId}
              onClick={kind === "none" ? null : () => onChange(withChoice(row, "own"))}
              label={kind === "none" ? `Your quantity (${qty(required)})` : `Use mine (${qty(required)})`}
              title="Reserve your own quantity"
              split={ownSplit}
              price={price}
              extra={impact ? <OwnNotes impact={impact} caution={caution} /> : null}
              footer={
                kind === "none" ? (
                  <span className="text-xs text-destructive/90">
                    {pattern ? `Your ${qty(required)} is used. No reason needed.` : `Your ${qty(required)} is used, with a reason.`}
                  </span>
                ) : null
              }
            />
          )}
        </div>

        {(openPos.length > 0 || crossPlant.length > 0) && (
          <div className="flex flex-col gap-1.5">
                {openPos.length > 0 && (
                  <>
                    <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                      Open PO lines
                    </span>
                    <ul className="grid gap-1.5 md:grid-cols-2 xl:grid-cols-3">
                      {openPos.map((po) => {
                        const timing = deliveryTiming(po.expectedDate, row.windowStart, row.windowEnd, isoToday())
                        return (
                          <li
                            key={`${po.poNumber}/${po.poItem}`}
                            className={cn(
                              "flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 rounded-lg border px-3 py-2 text-sm",
                              timing === "overdue" ? "border-notice/60 bg-notice-tint" : "border-border bg-muted/30"
                            )}
                          >
                            <span className="font-mono font-semibold text-foreground">
                              {po.poNumber}/{po.poItem.replace(/^0+/, "")}
                            </span>
                            <span>{qty(po.openQuantity)} open</span>
                            <span className="text-muted-foreground">
                              {po.expectedDate ? `expected ${formatIsoDateDMY(po.expectedDate)}` : "no expected date"}
                            </span>
                            {timing && (
                              <span className={timing === "overdue" ? "font-medium text-notice-ink" : "text-action"}>
                                ({timing})
                              </span>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  </>
                )}
                {crossPlant.length > 0 && (
                  <span className="text-xs text-muted-foreground">
                    Other plants: {crossPlant.map((c) => `${figure(c.stockOnHand)} at ${c.plant}`).join(", ")}
                  </span>
                )}
          </div>
        )}

        <label className={FIELD_LABEL}>
          <Step n={4}>Purpose</Step>
          <Input
            aria-label={`Purpose for ${row.materialId}`}
            value={row.purpose}
            disabled={declined}
            aria-invalid={err("purpose")}
            placeholder="What for"
            onChange={(e) => onChange({ ...row, purpose: e.target.value })}
            className="h-10 w-full"
          />
        </label>

        {pattern && (
          <button
            type="button"
            aria-expanded={showWorking}
            onClick={() => setShowWorking((v) => !v)}
            className="inline-flex w-fit items-center gap-0.5 text-xs font-medium text-action underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <ChevronDown className={cn("size-3 transition-transform", showWorking && "rotate-180")} aria-hidden />
            {showWorking ? "Hide usage graph" : "Show usage graph"}
          </button>
        )}
        {pattern && showWorking && <UsageGraph result={pattern} />}
        {justify && quantity !== null && (
          <JustificationFields
            idPrefix={row.key}
            prompt={justificationPrompt(row.suggested, quantity)}
            value={row.justification}
            showErrors={showErrors}
            reasons={reasons}
            onChange={(justification) => onChange({ ...row, justification })}
          />
        )}
      </div>
      )}
    </article>
  )
}

/** One fact SAP holds, as a tile; the unit price is drawn out in blue. */
function Tile({ label, value, note, highlight = false }: { label: string; value: string; note?: string; highlight?: boolean }) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-0.5 rounded-lg border px-3 py-2.5",
        highlight ? "border-action bg-accent" : "border-border bg-muted/30"
      )}
    >
      <span className={cn("text-xs font-medium", highlight ? "text-accent-foreground" : "text-muted-foreground")}>
        {label}
      </span>
      <span
        className={cn("truncate font-mono text-lg font-semibold", highlight ? "text-accent-foreground" : "text-foreground")}
      >
        {value}
      </span>
      {note && <span className="text-[11px] leading-snug text-muted-foreground">{note}</span>}
    </div>
  )
}

/** Where the suggestion will be, until what it needs is entered. */
function Placeholder({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-start gap-1.5 rounded-lg border border-dashed border-border px-2.5 py-2 text-xs leading-snug text-muted-foreground">
      {icon}
      {children}
    </span>
  )
}

/** A text as bullets, one sentence each. */
function Bullets({ items, className }: { items: string[]; className?: string }) {
  return (
    <ul className={cn("flex list-disc flex-col gap-1 pl-4 text-xs leading-snug", className)}>
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  )
}

/**
 * One of the two quantity choices as a panel of its own (user review, Dec
 * 2026): "Use suggested" in green, "Use mine" in red. Both are solid buttons
 * until one is picked; then the picked one stays solid ("Selected", locked)
 * and the other turns to an outline, still clickable (23-Dec-2026). Under the
 * button, what that quantity means for purchasing: VZI's heading, then
 * "(Stock a + Open PO b) + New PR c = total" and the costs, key words in bold.
 */
function ChoicePanel({
  tone,
  chosen,
  otherChosen,
  materialId,
  label,
  title,
  onClick,
  split,
  price,
  extra = null,
  footer,
}: {
  tone: "suggested" | "own"
  chosen: boolean
  /** The other panel is picked: this button shows as an outline. */
  otherChosen: boolean
  materialId: string
  label: string
  title: string
  /** Null: shown, not chosen (no suggestion, so the own number is the line's). */
  onClick: (() => void) | null
  split: QuantitySplit | null
  price: number | null
  extra?: React.ReactNode
  footer: React.ReactNode
}) {
  const green = tone === "suggested"
  const ink = green ? "text-success" : "text-destructive"
  const solid = chosen || !otherChosen
  return (
    <div
      role="group"
      aria-label={`${green ? "Suggested quantity" : "Your quantity"} for ${materialId}`}
      className={cn(
        "flex min-w-0 flex-col gap-2.5 rounded-xl border-[1.5px] p-3",
        green ? "border-success/50 bg-success/10" : "border-destructive/40 bg-destructive/5",
        chosen && (green ? "border-success" : "border-destructive")
      )}
    >
      {onClick ? (
        <button
          type="button"
          aria-pressed={chosen}
          title={title}
          onClick={onClick}
          className={cn(
            "inline-flex h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border-[1.5px] px-3 text-sm font-semibold transition-colors",
            "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:outline-none",
            green
              ? solid
                ? "border-success bg-success text-white shadow-sm hover:bg-success/85"
                : "border-success bg-background text-success hover:bg-success/10"
              : solid
                ? "border-destructive bg-destructive text-white shadow-sm hover:bg-destructive/85"
                : "border-destructive bg-background text-destructive hover:bg-destructive/10"
          )}
        >
          {chosen && <Lock className="size-3.5" aria-hidden />}
          {label}
          {chosen && (
            <span className="ml-1 inline-flex items-center gap-0.5 rounded-md bg-white/20 px-1.5 py-0.5 text-xs">
              <Check className="size-3" aria-hidden /> Selected
            </span>
          )}
        </button>
      ) : (
        <span className="text-sm font-semibold text-destructive">{label}</span>
      )}
      {split && <SplitLines split={split} price={price} ink={ink} />}
      {extra}
      {footer}
    </div>
  )
}

/**
 * What a quantity means for purchasing, in one wording for both panels: VZI's
 * heading, then "(Stock a + Open PO b) + New PR c = total" and the costs.
 */
function SplitLines({ split, price, ink }: { split: QuantitySplit; price: number | null; ink: string }) {
  const { quantity, fromStock, fromOpenPo, newPr, newPrValue } = split
  return (
    <div className={cn("flex flex-col gap-1.5 text-xs leading-snug", ink)}>
      <span className="text-sm font-semibold">
        {newPr > 0 ? `PR will be created only for the balance: ${qty(newPr)}` : "No new PR / PO will be created"}
      </span>
      <span className="w-fit rounded-md bg-background/70 px-2 py-1 text-[13px] font-semibold tabular-nums">
        {splitFormula(fromStock, fromOpenPo, newPr, quantity).replace(/\d+(\.\d+)?/g, (n) => qty(Number(n)))}
      </span>
      <ul className="flex list-disc flex-col gap-0.5 pl-4">
        {newPr > 0 ? (
          <li>
            <b>New PR cost:</b>{" "}
            {price === null || newPrValue === null ? (
              <>{qty(newPr)} × no price</>
            ) : (
              <>
                {qty(newPr)} × {rand(price)} = <b>{formatZAR(newPrValue)}</b>
              </>
            )}
          </li>
        ) : (
          <li>No procurement impact – the reservation is only for issue.</li>
        )}
        {price !== null && (
          <li>
            <b>Total cost of {qty(quantity)}:</b> {qty(quantity)} × {rand(price)} ={" "}
            <b>{formatZAR(Math.round(quantity * price * 100) / 100)}</b>
          </li>
        )}
      </ul>
    </div>
  )
}

/**
 * The one red heading (user review, Dec 2026), "High value procurement": a
 * costly item at any quantity, or a costly reservation of anything (quantity ×
 * unit price). On price alone, even when stock on hand and open PO cover it.
 */
function HighValueBar({ value }: { value: HighValue }) {
  if ((!value.item && !value.procurement) || value.price === null || value.value === null) return null
  const reasons = [
    value.item && value.itemLimit !== null ? `one unit costs ${formatZAR(value.itemLimit)} or more` : null,
    value.procurement && value.procurementLimit !== null
      ? `quantity × unit price is ${formatZAR(value.procurementLimit)} or more`
      : null,
  ].filter(Boolean)
  return (
    <div
      className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-destructive"
      title={reasons.length ? `High value procurement: ${reasons.join("; ")}` : undefined}
    >
      <AlertTriangle className="size-4 shrink-0" aria-hidden />
      <span className="text-sm font-semibold">High value procurement · {formatZAR(value.value)}</span>
      {value.item && <span className="text-xs">({rand(value.price)} per unit)</span>}
      {reasons.length > 0 && <span className="text-xs">· {reasons.join("; ")}</span>}
    </div>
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

/** Today in the browser's own calendar, `YYYY-MM-DD` (never toISOString: that is UTC). */
function isoToday(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

/**
 * Under "Use mine": how long stock and open PO last, and VZI's caution when
 * stock is already there and the PR has no suggestion behind it (user review,
 * Dec 2026) -- yellow, a prompt to review the quantity. Wording as VZI put it.
 */
function OwnNotes({ impact, caution }: { impact: PurchaseImpact; caution: boolean }) {
  const { held, balance, coverMonths, monthlyUse, balanceValue } = impact
  const lasts =
    coverMonths !== null && monthlyUse !== null && held !== null
      ? `Stock + open PO (${qty(held)}) will last about ${num(coverMonths, 1)} month${coverMonths === 1 ? "" : "s"} (usage ${qty(
          Math.round(monthlyUse * 100) / 100
        )}/month).`
      : null
  return (
    <>
      {lasts && <span className="text-xs leading-snug text-destructive/90">{lasts}</span>}
      {caution && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-notice/70 bg-notice-tint px-2.5 py-2 text-xs leading-snug text-notice-ink"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-notice" aria-hidden />
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-sm font-semibold">Caution</span>
            <span>{qty(held ?? 0)} is already available.</span>
            <span>
              This request may trigger a further PR of <b>{qty(balance)}</b>.
            </span>
            <span>Please review the quantity if genuinely required.</span>
            {balanceValue !== null && (
              <span>
                <b>Financial impact:</b> <b>{formatZAR(balanceValue)}</b>
              </span>
            )}
          </div>
        </div>
      )}
    </>
  )
}

/**
 * In the green panel when the plan for the window is more than the need
 * (23-Dec-2026): "Use suggested" reserves the whole plan, so say what that
 * adds -- yellow, a prompt to check the quantity, not an error.
 */
function AbovePlanNote({ plan, need, extraPr, price }: { plan: number; need: number; extraPr: number; price: number | null }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-notice/70 bg-notice-tint px-2.5 py-2 text-xs leading-snug text-notice-ink">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-notice" aria-hidden />
      <span>
        The plan for your window is <b>{qty(plan)}</b>, more than the <b>{qty(need)}</b> you entered: past use says the
        window takes {qty(plan)}, so less may run short.{" "}
        {extraPr > 0 ? (
          <>
            Using it adds <b>New PR {qty(extraPr)}</b>
            {price !== null && (
              <>
                {" "}× {rand(price)} = <b>{formatZAR(Math.round(extraPr * price * 100) / 100)}</b>
              </>
            )}
            .
          </>
        ) : (
          "Stock and open PO cover it, so no extra PR."
        )}
      </span>
    </div>
  )
}

/**
 * What taking the suggestion saves on the line, inside the green panel: the
 * rand amount and the sum behind it. Dimmed when the requester keeps their own
 * number, since that saving is then not counted.
 */
function SavingNote({
  saving,
  price,
  ownChosen,
  ownPr,
  suggestedPr,
}: {
  saving: LineSaving | null
  price: number | null
  ownChosen: boolean
  /** The new PR your number and the suggestion raise, for the sum behind the saving. */
  ownPr: number | null
  suggestedPr: number | null
}) {
  // Nothing saved (your number is no more than the plan's, or stock covers both): the lines above say it.
  if (saving === null || saving.units === null || saving.units === 0) return null
  const units = `${qty(saving.units)} unit${saving.units === 1 ? "" : "s"}`
  return (
    <div className={cn("flex items-start gap-2 rounded-lg bg-success/15 px-2.5 py-2", ownChosen && "opacity-60")}>
      <PiggyBank className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
      <div className="flex min-w-0 flex-col">
        <span className="text-base font-semibold text-success">
          <b>Saves {saving.value === null ? units : formatZAR(saving.value)}</b>
        </span>
        <span className="text-xs leading-snug text-success/90">
          {saving.value !== null && price !== null
            ? `${qty(saving.units)} fewer × ${rand(price)}`
            : `${units} · ${saving.priceNote ?? "No price"}`}
          {ownPr !== null && suggestedPr !== null && ` (New PR ${qty(ownPr)} − ${qty(suggestedPr)})`}
        </span>
        {ownChosen && <span className="text-xs leading-snug text-muted-foreground">Not counted: your own number is used.</span>}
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
  const lumpy = c.pattern === "LUMPY" && result.largestMonth !== null
  return (
    <div className="flex max-w-2xl flex-col gap-2 rounded-lg border border-border bg-muted/30 p-3">
      <span className="text-xs font-semibold text-foreground">
        Issues per month{first && last ? `, ${first} to ${last}` : ""}
      </span>
      {/* The tallest bar's value on top, as the chart's scale (user review, 24 Dec 2026). */}
      <span className="font-mono text-[10px] text-muted-foreground">Highest month: {num(max)}</span>
      <div className="flex h-24 items-end gap-[3px] border-t border-dashed border-border/80" role="img" aria-label="Monthly issues">
        {result.series.map((m) => (
          <div
            key={m.month}
            title={`${m.month}: ${num(m.quantity)}`}
            className={cn(
              "min-w-0 flex-1 rounded-t-sm",
              m.quantity <= 0
                ? "h-0.5 bg-border"
                : lumpy && m.quantity === result.largestMonth
                  ? "bg-notice"
                  : "bg-action"
            )}
            style={m.quantity > 0 ? { height: `${Math.max(4, (m.quantity / max) * 100)}%` } : undefined}
          />
        ))}
      </div>
      <div className="flex justify-between font-mono text-[10px] text-muted-foreground">
        <span>{first}</span>
        <span>{last}</span>
      </div>
      {/* What the colours mean. */}
      <ul aria-label="What the colours mean" className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-sm bg-action" /> Issued that month
        </li>
        {lumpy && (
          <li className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-sm bg-notice" /> Largest month (Lumpy)
          </li>
        )}
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="h-0.5 w-2.5 bg-border" /> Nothing issued
        </li>
      </ul>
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
