"use client"

// The Adoption Tracking page's status cards, in the Overview's KPI card style (PortfolioKpiCard: accent bar, icon chip,
// (i) beside the title, the count with its unit; what the card counts is in the (i), not under the count). Blue (`action`), never the indigo primary. One count per block, from the backend's adoption summary (GET /recommendations/adoption/summary -- the
// same counts as the Overview's SAP adoption chart). Every card covers the recommendations (Stock item, OAR to Stock item)
// and the Stock item to OAR conversion requests the list's Stock item to OAR tab shows.
//
// * Adopted / Partially adopted / Not adopted -- the results SAP evidence decided. Partial is directional: SAP moved a
//   value the way the recommendation asked, without reaching the approved value. Not adopted is decided only once the
//   7-day window is over.
// * Pending -- ONLY recommendations approved by every role and handed to SAP that have no result yet (waiting on SAP).
// * Not reviewed -- recommendations nobody has reviewed yet.
//
// In the approval chain, returned or rejected recommendations are in no card, so the cards need not add up to the
// tracked total.

import type { ReactNode } from "react"
import { CheckCircle2, CircleDashed, Clock, Eye, XCircle } from "lucide-react"

import { InfoPopup, type InfoTone } from "@/components/shared/info-popup"
import { PortfolioKpiCard, type Tone } from "@/features/initiative-7/components/inventory-portfolio-kpis"
import { useLiveAdoptionSummary } from "@/features/initiative-7/hooks/use-live-adoption"
import { formatCount } from "@/lib/utils"

export interface AdoptionCardCounts {
  adopted: number
  partiallyAdopted: number
  notAdopted: number
  pending: number
  notReviewed: number
}

type CardTone = Extract<Tone, "success" | "warning" | "danger" | "neutral" | "action">

/** The cards in order, with what each one counts. */
export function adoptionCards(counts: AdoptionCardCounts): {
  key: string
  label: string
  count: number
  hint: string
  tone: CardTone
  icon: ReactNode
  /** What the (i) explains: how the card is counted. */
  how: string[]
}[] {
  return [
    {
      key: "adopted",
      label: "Adopted",
      count: counts.adopted,
      hint: "SAP holds the approved values",
      tone: "success",
      icon: <CheckCircle2 className="size-3.5" />,
      how: [
        "Each night SAP's current values are read for every approved recommendation and Stock item to OAR request handed to SAP.",
        "Counted when SAP holds the approved reorder point and max stock (and, for OAR to Stock item, a Min-Max MRP type).",
        "For Stock item to OAR, counted when SAP holds an OAR MRP type.",
      ],
    },
    {
      key: "partial",
      label: "Partially adopted",
      count: counts.partiallyAdopted,
      hint: "Moved the recommended way, not to the approved value",
      tone: "warning",
      icon: <CircleDashed className="size-3.5" />,
      how: [
        "SAP changed a value in the direction the recommendation asked, but did not reach the approved value.",
        "Decided from SAP's values within the 7-day window after handover.",
      ],
    },
    {
      key: "not",
      label: "Not adopted",
      count: counts.notAdopted,
      hint: "Not changed within the 7-day window, or changed the other way",
      tone: "danger",
      icon: <XCircle className="size-3.5" />,
      how: [
        "Decided only once the 7-day window after handover is over.",
        "SAP did not change the values, or changed them away from the recommendation.",
      ],
    },
    {
      key: "pending",
      label: "Pending",
      count: counts.pending,
      hint: "Approved by every role, waiting on SAP",
      tone: "neutral",
      icon: <Clock className="size-3.5" />,
      how: [
        "Approved by every role and handed to SAP, with no SAP result yet. Stock item to OAR requests included.",
        "Recommendations or requests still in the approval chain, returned or rejected are not counted here.",
      ],
    },
    {
      key: "not-reviewed",
      label: "Not reviewed",
      count: counts.notReviewed,
      hint: "Not reviewed by anyone yet",
      tone: "action",
      icon: <Eye className="size-3.5" />,
      how: [
        "Recommendations nobody has reviewed yet: not approved, adjusted, returned, held or rejected.",
        "Stock items recommended for OAR that nobody has raised a Convert to OAR request for yet.",
      ],
    },
  ]
}

export function AdoptionStatusCards() {
  const { summary, loading, error } = useLiveAdoptionSummary()
  const counts: AdoptionCardCounts = summary
    ? {
        adopted: summary.adoptedCount,
        partiallyAdopted: summary.partiallyAdoptedCount,
        notAdopted: summary.notAdoptedCount,
        pending: summary.unknownCount,
        notReviewed: summary.notReviewedCount ?? 0,
      }
    : { adopted: 0, partiallyAdopted: 0, notAdopted: 0, pending: 0, notReviewed: 0 }

  return (
    <div className="grid grid-cols-1 gap-3 xs:grid-cols-2 lg:grid-cols-5">
      {adoptionCards(counts).map((card) => (
        <PortfolioKpiCard
          key={card.key}
          title={card.label}
          icon={card.icon}
          tone={card.tone}
          loading={loading}
          value={summary ? formatCount(card.count) : error ? "Not available" : "—"}
          suffix={summary ? "Materials" : undefined}
          // What the card counts is in its (i), headed by the same line -- the card itself shows only the count.
          caption={error && !summary ? "Could not load the adoption counts." : undefined}
          captionMuted
          info={<AdoptionCardInfo title={card.label} hint={card.hint} how={card.how} tone={card.tone} />}
        />
      ))}
    </div>
  )
}

/** The (i) beside a card's title: what the card counts. A grey (neutral) card opens a blue popup. */
function AdoptionCardInfo({ title, hint, how, tone }: { title: string; hint: string; how: string[]; tone: CardTone }) {
  const popupTone: InfoTone = tone === "neutral" ? "action" : tone
  return (
    <InfoPopup title={title} description={hint} tone={popupTone} triggerLabel={`How "${title}" is counted`}>
      <ul className="list-disc space-y-1 pl-4 text-sm text-foreground marker:text-muted-foreground">
        {how.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </InfoPopup>
  )
}
