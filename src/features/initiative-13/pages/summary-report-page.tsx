import { connection } from "next/server"
import { FileText, History } from "lucide-react"

import { EmptyState } from "@/components/shared/empty-state"
import { PageHeader } from "@/components/shared/page-header"
import { LoadFailure } from "@/features/initiative-13/components/load-states"
import { SummaryReportWorkspace } from "@/features/initiative-13/components/summary-report-actions"
import { SummaryReportDocument } from "@/features/initiative-13/components/summary-report-document"
import { SummaryReportPrint } from "@/features/initiative-13/components/summary-report-print"
import { generatedBeforeToday } from "@/features/initiative-13/utils/report-freshness"
import { ApiError } from "@/lib/api/client"
import { formatApiDate, formatApiDateTime } from "@/lib/api/format"
import { getSummaryReport, listSummaryReports, type SummaryReport } from "@/lib/api/i13-report"

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * The OAR Utilization summary report: one generated page over the four I13
 * screens, written for management to read and forward.
 *
 * Opens on the three steps -- plant, generate, download -- with no report
 * (user, 10 Dec 2026). It used to open on the newest saved report with every
 * earlier one listed beside it, and an old report on screen read as today's.
 * Reports are still saved, for the audit trail and so a shared link (`?id=`)
 * keeps opening exactly what was sent; one made on an earlier day says so.
 *
 * The backend serves this behind `I13_REPORT_ENABLED`. Switched off, it
 * answers 404 and the page says the feature is not enabled here -- the same
 * reading of 404 as the dashboard's optional sections.
 */
export async function SummaryReportPage({ reportId }: { reportId?: string }) {
  await connection()

  try {
    // Only to learn whether the feature is on here: nothing from the list is shown.
    await listSummaryReports({ limit: 1 })
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return (
        <Shell>
          <EmptyState
            icon={<FileText className="size-4" />}
            title="The summary report is not switched on here"
            description="It is enabled per environment by the platform team (I13_REPORT_ENABLED)."
          />
        </Shell>
      )
    }
    return (
      <Shell>
        <LoadFailure what="summary reports" message={message(error)} />
      </Shell>
    )
  }

  let report: SummaryReport | null = null
  let reportError: string | null = null
  if (reportId) {
    try {
      report = await getSummaryReport(reportId)
    } catch (error) {
      reportError = message(error)
    }
  }

  return (
    <Shell>
      <SummaryReportWorkspace report={report}>
        {report ? (
          <div className="flex flex-col gap-4">
            {generatedBeforeToday(report.generatedAt) && <EarlierReportNote report={report} />}
            <SummaryReportDocument report={report} />
            <SummaryReportPrint report={report} />
          </div>
        ) : reportError ? (
          <LoadFailure what="summary report" message={reportError} />
        ) : undefined}
      </SummaryReportWorkspace>
    </Shell>
  )
}

/** On a shared link to a report made on an earlier day: when, and how to get today's. */
function EarlierReportNote({ report }: { report: SummaryReport }) {
  return (
    <p
      role="note"
      className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-foreground print:hidden"
    >
      <History aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
      <span>
        This report was generated on <span className="font-semibold">{formatApiDateTime(report.generatedAt)}</span>
        {report.dataAsOf ? <> with data as of {formatApiDate(report.dataAsOf)}</> : null}. Generate a new one above
        for today&apos;s figures.
      </span>
    </p>
  )
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="mx-auto flex max-w-6xl flex-col gap-5">
        <PageHeader
          title="Summary report"
          description="A one-page summary of OAR utilization — what is idle, what is off plan and what needs a follow-up — built from the latest SAP data, for sharing with management."
        />
        {children}
      </div>
    </div>
  )
}
