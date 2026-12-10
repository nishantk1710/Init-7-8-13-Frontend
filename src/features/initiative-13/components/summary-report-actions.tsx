"use client"

import { useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { FileDown, FileSpreadsheet, FileText, Loader2, Printer, Sparkles } from "lucide-react"
import { toast } from "sonner"

import { EmptyState } from "@/components/shared/empty-state"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { OAR_PLANTS } from "@/features/initiative-13/utils/filter-options"
import { summaryReportPdfDocument, summaryReportPdfFilename } from "@/features/initiative-13/utils/summary-report-pdf"
import { usePersonName } from "@/hooks/use-person-name"
import { fetchSummaryReportWorkbook, generateSummaryReport, type SummaryReport } from "@/lib/api/i13-report"
import { downloadDocument } from "@/lib/export-document"
import { sapPlantLabel } from "@/lib/shared-data/sap-plants"
import { cn } from "@/lib/utils"

// Not exported: a constant exported from a "use client" module reaches a
// server component as a client reference, not as the string.
const REPORT_PATH = "/oar-utilization/report"
const ALL_PLANTS = "ALL"

/** One numbered step of the toolbar: its number, what it is, and its controls. */
function Step({ n, title, done, children }: { n: number; title: string; done?: boolean; children: ReactNode }) {
  return (
    <li className="flex min-w-0 flex-col gap-2">
      <span className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
        <span
          className={cn(
            "flex size-5 items-center justify-center rounded-full border text-[11px]",
            done ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background"
          )}
        >
          {n}
        </span>
        {title}
      </span>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </li>
  )
}

/** What fills the page while the report is being written. */
function ReportSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Generating the report">
      <Skeleton className="h-5 w-64" />
      <Skeleton className="h-12 w-full" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-16" />
        ))}
      </div>
      <Skeleton className="h-4 w-1/2" />
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-4 w-3/5" />
      <p className="text-xs text-muted-foreground">
        Reading the latest SAP figures and writing the summary — usually under a minute.
      </p>
    </div>
  )
}

/**
 * The summary report page's working area (user, 10 Dec 2026): three steps --
 * choose a plant, generate, download -- above the report itself.
 *
 * The page opens with no report: an earlier one, possibly days old or for
 * another plant, read as if it were today's. A report shows once it has been
 * generated, or when a shared link (`?id=`) names one; the page then says when
 * that one was made. Downloads are off until a report is on screen.
 *
 * Generating is a POST that saves a row, so the button locks while it runs and
 * nothing retries it (see `apiPost`). It takes as long as the AI provider does,
 * and the report area shows a placeholder meanwhile rather than looking frozen.
 * On success the page navigates to the new report.
 */
export function SummaryReportWorkspace({ report, children }: { report: SummaryReport | null; children?: ReactNode }) {
  const reportId = report?.id ?? null
  const router = useRouter()
  const [plant, setPlant] = useState("")
  const [generating, setGenerating] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [makingPdf, setMakingPdf] = useState(false)
  const { name: generatedByName } = usePersonName(report?.generatedBy || null)
  const shown = Boolean(reportId) && !generating

  /** A real .pdf file, built in the browser (user, 10 Dec 2026): no print dialog in between. */
  async function downloadPdf() {
    if (!report) return
    setMakingPdf(true)
    try {
      await downloadDocument(summaryReportPdfDocument(report, generatedByName), "pdf", summaryReportPdfFilename(report))
    } finally {
      setMakingPdf(false)
    }
  }

  async function generate() {
    setGenerating(true)
    try {
      const report = await generateSummaryReport(plant || undefined)
      toast.success(
        report.narrativeSource === "MODEL" ? "Report generated." : "Report generated with standard wording."
      )
      router.push(`${REPORT_PATH}?id=${encodeURIComponent(report.id)}`)
      router.refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The report could not be generated.")
    } finally {
      setGenerating(false)
    }
  }

  async function downloadExcel() {
    if (!reportId) return
    setExporting(true)
    try {
      const { blobUrl, filename } = await fetchSummaryReportWorkbook(reportId)
      const anchor = document.createElement("a")
      anchor.href = blobUrl
      anchor.download = filename
      anchor.click()
      URL.revokeObjectURL(blobUrl)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The workbook could not be downloaded.")
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <section aria-label="Create the report" className="rounded-xl border border-border bg-card p-4 print:hidden">
        <ol className="grid gap-4 sm:grid-cols-[minmax(0,220px)_auto_auto] sm:items-start sm:gap-8">
          <Step n={1} title="Choose a plant" done={shown}>
            <Select
              value={plant || ALL_PLANTS}
              onValueChange={(v) => setPlant(!v || v === ALL_PLANTS ? "" : v)}
              disabled={generating}
            >
              <SelectTrigger className="h-9 w-full sm:w-[220px]" aria-label="Plant">
                <SelectValue>
                  {(v: string) => (v === ALL_PLANTS ? "All plants" : sapPlantLabel(v))}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_PLANTS}>All plants</SelectItem>
                {OAR_PLANTS.map((code) => (
                  <SelectItem key={code} value={code}>
                    {sapPlantLabel(code)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Step>
          <Step n={2} title="Generate from today's data" done={shown}>
            <Button size="sm" className="h-9" onClick={generate} disabled={generating}>
              {generating ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
              {generating ? "Generating… up to a minute" : "Generate report"}
            </Button>
          </Step>
          <Step n={3} title="Download to share">
            <Button size="sm" variant="outline" className="h-9" onClick={downloadPdf} disabled={!shown || makingPdf}>
              {makingPdf ? <Loader2 className="size-3.5 animate-spin" /> : <FileDown className="size-3.5" />}
              PDF
            </Button>
            <Button size="sm" variant="outline" className="h-9" onClick={downloadExcel} disabled={!shown || exporting}>
              {exporting ? <Loader2 className="size-3.5 animate-spin" /> : <FileSpreadsheet className="size-3.5" />}
              Excel
            </Button>
            {/* The browser's own print layout, for paper or its "Save as PDF". */}
            <Button size="sm" variant="ghost" className="h-9" onClick={() => window.print()} disabled={!shown}>
              <Printer className="size-3.5" />
              Print
            </Button>
          </Step>
        </ol>
      </section>

      <div className="min-w-0 rounded-xl border border-border bg-card p-5">
        {generating ? (
          <ReportSkeleton />
        ) : (
          (children ?? (
            <EmptyState
              icon={<FileText className="size-4" />}
              title="No report on screen yet"
              description="Choose a plant, or all plants, and press Generate report. It is built from the latest SAP data and summarises the dashboard, ledger, procurement exceptions and live consumption tracking."
            />
          ))
        )}
      </div>
    </div>
  )
}
