import type { MaterialReference, PlantReference, SAPDocumentReference } from "@/lib/domain/contracts"

/**
 * Initiative 8 domain types. These are richer than the shared
 * `contracts.ts` shapes on purpose — cross-initiative code only ever sees
 * `GlobalAction` / `AuditEvent` / `Material360Signal` / `InitiativeSummary`,
 * never these.
 */

/**
 * Where a repair chain sits in its lifecycle.
 *
 * No "In Transit Return": it is not an FRS stage, and nothing in MSEG or EKBE
 * tells "shipped back" apart from "still at the vendor". "PR Raised" is a
 * repair requested on a PR with no PO yet (`lineKind: "PR"`): served since
 * 27-Oct-2026 when the backend switches PR rows on, because FRS acceptance
 * criterion 3 counts open repair PR lines too.
 *
 * The live register's PO lines are "PO Issued" or "At Vendor": since
 * 19-Oct-2026 it serves the lines SAP still has open, and none other.
 * "Received" and "Closed" remain for the scenario fixtures.
 */
export type RepairStatus =
  | "PR Raised"
  | "PO Issued"
  | "At Vendor"
  | "Received"
  | "Closed"

/**
 * Condition-to-repair declaration status (FR-4).
 *
 * `Flagged` means an attestation covers the line but did NOT find the part
 * repairable, and it went for repair anyway. There is no "Pending": the FRS
 * has no approval step, so an attestation is recorded or it is not.
 */
export type DeclarationStatus = "Required" | "Completed" | "Flagged" | "Historical"

export type DeclarationCondition = "Repairable" | "Beyond Economical Repair" | "Scrap"

/**
 * A label like `"0-15"` or `"60+"`.
 *
 * Not a fixed literal union: the day boundaries behind these bands are
 * configuration on the backend (`I8_AGING_BAND_BOUNDARIES`, FRS open item 5,
 * pending VZI calibration), so the set of valid labels can change without a
 * frontend deploy. `DEFAULT_AGING_BUCKETS` in `utils/status.ts` is the
 * fallback used in `scenario` mode and if a live snapshot fetch fails — it is
 * a default, not the contract.
 */
export type AgingBucket = string

/**
 * Where a repair line stands against its promised return date.
 *
 * Served by `GET /api/i8/register` as `overdueStatus`. It exists because
 * "not overdue" and "nobody ever agreed a date" are different answers, and
 * collapsing them hides exactly the lines that need chasing — 63 of the 1,225
 * repair lines in the July extract have no schedule line at all.
 *
 * Prefer `isRepairOverdue()` in `utils/status.ts` over comparing
 * `daysRemainingInRepair` directly: that field is now optional, and
 * `undefined < 0` is `false`, which would silently mark an undated line as
 * on time.
 *
 * The backend never sends "RECEIVED" since 19-Oct-2026 -- every line it serves
 * is open in SAP. It stays here for the scenario fixtures, whose closed rows
 * `overdueStatusOf()` reads as received.
 *
 * "NOT_ORDERED" (since 27-Oct-2026) is a repair requested on a PR with no PO
 * yet: nothing is ordered, so no date can have been promised. Only PR rows
 * carry it.
 */
export type OverdueStatus = "ON_TIME" | "OVERDUE" | "NO_DUE_DATE" | "RECEIVED" | "NOT_ORDERED"

/**
 * What a register row is: a repair PO line, or an open repair PR with no PO
 * yet. Test it through `isPrOnly()` in `utils/status.ts`, which also treats a
 * row with no PO reference as a PR row.
 */
export type RegisterLineKind = "PO" | "PR"

/**
 * One thing the register would have said about a decision, with what it was
 * worked out from.
 *
 * `evidence` is not decoration. Every one of these names a decision somebody
 * made, and the first question a reader asks is "says who?" — so the documents
 * and dates behind it travel with it to the line's page.
 */
export interface RepairVerdictFinding {
  /** The rule, e.g. `SUPPLY_ON_ORDER`. */
  code: string
  /** One line: what was noticed. */
  headline: string
  /** The working, in a sentence or two. */
  detail: string
  /** The documents and figures it rests on. */
  evidence: string[]
  /**
   * The documents themselves, as a table (9-Dec-2026).
   *
   * The TL's ruling: a finding reading "14 already ordered, across 2 line(s)"
   * could be believed or disbelieved and never checked. This names the orders,
   * their dates and what each one counted, so a reader can take a row into
   * SAP and look.
   *
   * Already formatted by the backend, cells and all. Nothing here works a
   * figure out, so there is one place a figure can be wrong. Absent where the
   * rule had no documents to show, and on every finding judged before the
   * working existed.
   */
  table?: RepairVerdictTable
}

/** The documents under one finding. `total` is summed from the rows above it,
 *  never quoted from elsewhere: a reader adds the column up and the line
 *  underneath has to agree with their arithmetic. */
export interface RepairVerdictTable {
  columns: string[]
  rows: string[][]
  /** The figure the rule fired on, as the rows add up to it. */
  total?: string
  /** What was left out, and why — never silence. */
  note?: string
}

/**
 * The day's figures a verdict rests on (9-Dec-2026).
 *
 * Stored from the day the line was first seen and never recomputed, including
 * when a rule changes and the verdict over them is redone. The verdict is an
 * opinion; these are a record of what was on the shelf.
 *
 * Quantities arrive as SAP stores them, to three decimal places, so they are
 * formatted before they are shown.
 */
export interface RepairVerdictFigures {
  /** The day judged on. */
  day?: string
  /** `RESB_CRDAT` or `EBAN_BADAT` — which document dated it. */
  dayBasis?: string
  stockOnDay?: string
  /** The rewind ran out of movements and stopped at zero: a floor, not a
   *  measurement, and the page has to say so. */
  stockIsFloor?: boolean
  /** Damaged units on the shelf today and no valuation type in MSEG, so how
   *  many of the rebuilt units were serviceable cannot be known. */
  stockConditionUnknown?: boolean
  /** MARC-MINBE, only where it is maintained. Absent means the part is not
   *  planned to one — not that it is zero. */
  reorderPoint?: string
  /** Supply that could be relied on: ordered, undelivered, still inside the
   *  date the vendor promised. */
  openPoOnDay?: string
  openPoLines?: number
  /** Everything still open, late and undated included. */
  openPoAll?: string
  /** False when no PO line of the part could be dated, so open supply is
   *  unknown rather than nil. */
  poDatingKnown?: boolean
  lineValue?: string
  newPrice?: string
}

/**
 * Whether SAP still has the line open — its "Delivery completed" flag.
 *
 * Two values, not three: a deleted line is never listed, so there is nothing
 * for a "Cancelled" to describe.
 */
export type RegisterLineStatus = "OPEN" | "CLOSED"

/**
 * What a register line IS, as against what stage it has reached: a repair sent
 * out to a vendor, or a new unit bought (1-Dec-2026).
 *
 * SAP decides it on the requisition's document type — ZMNP is a repair, every
 * other type on an 80-series part is a purchase — and independently on the PO
 * item category. The two were measured to agree on every in-scope line.
 */
export type RegisterLineType = "REPAIR" | "NEW_PURCHASE"

/**
 * Where a repair line stands against the material's planned delivery time.
 *
 * Served by `GET /api/i8/register` as `leadTimeStatus`. A **second,
 * independent** signal, not a fallback for `OverdueStatus`: one asks whether
 * the line passed the date somebody promised on the PO, this asks whether it
 * has taken longer than this material normally takes. A row can be `ON_TIME`
 * and `BEYOND_LEAD_TIME` at once — that disagreement is the finding, not an
 * error to resolve away, and it is why the check runs on every line rather
 * than only the 63 with no agreed date.
 *
 * The benchmark is `MARC.PLIFZ` (planned delivery time, calendar days, PO to
 * received) — the same field Initiative 07 uses, so the two initiatives cannot
 * report different turnarounds for the same part.
 *
 * `NO_LEAD_TIME` means there is nothing to compare against, and covers every
 * Gamsberg line: the planning extract omits plant 1500 entirely. Render it as
 * "not known", never as "fine".
 */
export type LeadTimeStatus =
  | "WITHIN_LEAD_TIME"
  | "BEYOND_LEAD_TIME"
  | "NO_LEAD_TIME"

/**
 * A single repairable material's repair chain — the core entity behind the
 * Repair Register and Repair Detail pages. Live, every one is a repair PO line
 * SAP still has open (not "Delivery completed", deleted or blocked) -- or,
 * since 27-Oct-2026, an open repair PR with no PO yet (`lineKind: "PR"`).
 */
export interface RepairChain {
  /** `{EBELN}-{EBELP}` on a PO row; `PR-{BANFN}-{BNFPO}` on a PR row. */
  id: string
  /** `PO` for a repair PO line, `PR` for a repair requested with no PO yet. */
  lineKind: RegisterLineKind
  material: MaterialReference
  plant: PlantReference

  /**
   * Unrestricted stock on hand, summed across storage locations.
   *
   * Optional: the backend returns null when the material has no MARD row.
   * That is "we do not know", which is not the same as zero stock — and zero
   * stock is what triggers a duplicate purchase, so the two must not be
   * conflated.
   */
  stockOnHand?: number

  /**
   * Stock on hand split by condition (since 28-Oct-2026): usable (e.g. new
   * and refurbished) and damaged. Undefined when the backend does not say,
   * or does not know the split for this material: the page then shows the
   * total alone, never a 0 it was not told.
   */
  usableStock?: number
  damagedStock?: number
  /** Whether the condition split is known here. Undefined when not said. */
  stockConditionKnown?: boolean

  /**
   * Optional, and undefined far more often than you would expect: the MARC
   * extract has rows for plant 1300 only, so **every Gamsberg material has
   * no reorder point at all**. Rendering a missing one as 0 would read as
   * "never reorder this", which is a worse answer than "unknown".
   */
  reorderPoint?: number

  /** Units out for repair: the whole ordered quantity until SAP closes the
   *  line (0 on a closed scenario fixture). */
  qtyUnderRepair: number
  repairPR: SAPDocumentReference
  repairPO?: SAPDocumentReference

  /**
   * `OPEN` or `CLOSED` — SAP's "Delivery completed" flag. The register lists
   * closed lines since 23-Nov-2026; before that every row was open, so a row
   * without this field is read as open.
   */
  lineStatus?: RegisterLineStatus

  /**
   * Repair or new purchase. Optional, and absent means `REPAIR`: every line
   * was one until the register was rebuilt on EBAN, so a backend that does not
   * send it is a backend whose register holds repairs only.
   */
  lineType?: RegisterLineType

  /**
   * EBAN.BSART as SAP wrote it: `ZMNP`, `NB`, `ZMPR`. What `lineType` was
   * decided from.
   *
   * Export only. A spreadsheet is read away from the register, often against
   * SAP itself, and "Sent for repair" is not a value anyone can search for in
   * ME53N. On screen the words are clearer, so the register keeps them.
   */
  sapDocType?: string

  /**
   * `AI` where the reservation assistant raised this line, `Non-AI` where it
   * was raised directly in SAP (9-Dec-2026).
   *
   * Its own column and its own filter, so `verdict` carries only the verdict.
   * `Non-AI` on every line today: nobody has raised a repair through the
   * assistant, and no reservation raises a new purchase at all.
   */
  assistantUse?: string

  /**
   * What the Verdict column prints (8-Dec-2026). The backend decides the word;
   * this carries it, so the rules live in one place and the register renders
   * whatever it is handed.
   *
   * An assistant session ID where the reservation went through the assistant.
   * `NA` where there is no verdict and never will be — raised before the
   * cutover, or never captured. `Awaiting price` where a repair has been
   * captured and its purchase order has not yet brought a price; that one is
   * "not yet", not "never", which is why it is not NA. Otherwise the
   * judgement: `We disagree`, `No concern` or `Not enough to tell`.
   *
   * Whether the assistant saw the line is `assistantUse`, not this.
   *
   * Absent while the backend's switch is off.
   */
  verdict?: string

  /** The first finding's headline, shown under the verdict. Only present on a
   *  disagreement. */
  verdictHeadline?: string

  /** The rules that fired. */
  verdictRules?: string[]

  /** Each finding in full — what the line's own page shows. */
  verdictFindings?: RepairVerdictFinding[]
  // (RepairVerdictFinding is declared below, beside the other row-level shapes.)

  /**
   * What this decision would have avoided spending, where we disagree with it
   * (9-Dec-2026). The whole purchase on "enough on the shelf"; the excess only
   * on "repair dearer than new". Absent on every other line.
   *
   * Avoided cost, not money recovered — the purchase happened. The column is
   * worded to match.
   *
   * Carries no currency, because the two figures behind it do not: the unit
   * price is the order's, the new price is the plant's. Shown per line and
   * never totalled.
   */
  verdictAvoidedValue?: number

  /** The shelf, the order book and the prices as they stood the day the line
   *  was raised (9-Dec-2026). Absent on a line that was never judged — raised
   *  before the cutover, or not yet captured. */
  verdictFigures?: RepairVerdictFigures

  /** `Captured` where the shelf was read within the hour of the line being
   *  raised; `Rebuilt` where it was worked back from today's figures. The
   *  detail page says which, so an inference is never read as a record. */
  verdictCaptured?: string

  /** False on a repair judged without ever getting a price — the page says so
   *  rather than implying the check passed. */
  verdictPriceChecked?: boolean

  /**
   * EBAN.ERNAM — who keyed the requisition in. Often a desk (REP, GINCO) on a
   * new purchase, a numbered user on a repair. Not the same as `requester`,
   * which is the department code.
   */
  raisedBy?: string
  /** That user's name from SAP's user master (UserDetailsSet, 8-Dec-2026).
   *  Undefined where SAP names no such user: the ID is shown alone. */
  raisedByName?: string
  /** RESB.USNAM — who created the reservation: Created by on a line raised
   *  directly in SAP. Sent since SAP's December 2026 transport. Never set on
   *  a new purchase, which has no reservation: that is a fact about the line,
   *  not a gap, and the screens say the two differently. */
  reservedBy?: string
  /** The name SAP gives `reservedBy`, where it knows it. */
  reservedByName?: string
  /** RESB.WEMPF of the same reservation, as typed: Requester on a line raised
   *  directly in SAP (7-Dec-2026). Free text — a name, an ID, a role or a place. */
  goodsRecipient?: string
  /** The name typed in the assistant session's Requester box: Requester on a
   *  line raised through the assistant (7-Dec-2026). */
  requestedFor?: string
  /** Who was signed in when that session ran, and their e-mail: Created by on a
   *  line raised through the assistant. Only for a real sign-in. */
  createdByUser?: string
  createdByUserEmail?: string
  /** RESB.CRDAT — when the reservation was created. Never set on a new
   *  purchase, same reason as `reservedBy`. */
  reservationDate?: string

  /**
   * `RESB.RSNUM` of the repair order whose reservation raised this line's PR.
   *
   * Undefined is normal rather than missing data: a new-buy PR names no
   * reservation (3 of 6,259 do), and nor does a repair raised outside the
   * reservation flow. The cell shows a dash, not an error.
   */
  reservation?: string
  /** `RESB.RSPOS`: the item of `reservation` that names the PR. The screens
   *  show the reservation as RSNUM/RSPOS (8-Dec-2026). */
  reservationItem?: string
  /** `EKKO.ERNAM`: the SAP user who created the purchase order, as the code
   *  SAP holds (8-Dec-2026). Undefined with no PO or no EKKO header. */
  poCreatedBy?: string
  /** That user's name, by the same rule as `raisedByName`. */
  poCreatedByName?: string

  /**
   * Optional: the vendor comes from the purchase-order header, and 455 of the
   * 1,225 repair lines have no header in the July extract (EKKO starts
   * 07-Jan-2025; EKPO reaches further back). Undefined means "not known from
   * this data" — an empty string would read as a vendor whose name is blank.
   *
   * When it is a bare SAP vendor code, `vendorName` carries the display name
   * if LFA1 knows it. It usually does not: only 4 of the 61 repair vendors in
   * the extract resolve to a name.
   */
  vendor?: string

  /** Display name for `vendor`, when the vendor master knows it. */
  vendorName?: string

  repairStatus: RepairStatus
  declarationStatus: DeclarationStatus
  /**
   * The attestation covering this line, when one does.
   *
   * Served so the detail page can offer to AMEND it. Without the id the only
   * thing somebody who disagrees with a declaration could do is record a
   * second, unrelated one — which is how an audit chain becomes a pile.
   */
  declarationId?: string
  /** How that declaration was matched to the line; undefined when none
   *  covers it or the backend does not say. */
  declarationLink?: "BOUND" | "REFERENCE" | "WINDOW"
  /** The assistant session behind that declaration, when there is one: the
   *  repair page links to it. */
  declarationSessionId?: string
  /** That session as the requester saw it: `R…/n` for a request line, `S…`
   *  only for an older single-material session. */
  declarationSessionReference?: string

  /**
   * Where this line stands against its promised date. Authoritative when
   * present — use `isRepairOverdue()` rather than reading it directly, so the
   * mock-data path keeps working.
   */
  overdueStatus?: OverdueStatus

  /**
   * Whether this line has run past its material's planned delivery time.
   * Independent of `overdueStatus` — see the type's own note. Optional because
   * the mock-data path does not produce it.
   */
  leadTimeStatus?: LeadTimeStatus

  /**
   * How long this repair has been out: whole days from the repair PO line's
   * creation date (`EKPO.ERDAT`, falling back to the PO header's `EKKO.AEDAT`)
   * to the reference date. Not measured from the PR, despite the column's name
   * -- except on a PR row (no PO yet), where it runs from the PR date
   * (`EBAN.BADAT`).
   *
   * It keeps counting until SAP closes the line ("Delivery completed"), and the
   * line then leaves the register. The backend serves the same number as
   * `daysElapsed`, and `agingBucket` is the band this falls in.
   */
  daysOpen?: number
  /**
   * Undefined on a line raised from no requisition (11-Dec-2026). There is no
   * date to count from, and 0 would read as "raised today" on the 1,799
   * contract-release lines that have one.
   */
  agingBucket?: AgingBucket

  /**
   * The repair's duration so far: raised to the reference date. The same clock
   * as `daysOpen`.
   *
   * This is what `leadTimeStatus` and `daysOverLeadTime` are computed from.
   * Optional because the mock-data path does not produce it.
   */
  daysElapsed?: number

  /** Days in the CURRENT lifecycle stage, as the backend counts it.
   *
   *  Distinct from `daysOpen`, which runs from the PO line's creation date.
   *  FR-9 asks for aging per stage and this is the figure that answers it:
   *  a line 200 days open but 3 days at the vendor is not the same problem
   *  as one 200 days open and 190 at the vendor. */
  daysInCurrentStage?: number

  /**
   * The planned delivery time this line is measured against, in calendar days.
   * Undefined where none is maintained — including every Gamsberg line.
   */
  leadTimeDays?: number

  /**
   * Days past the planned delivery time; negative while still inside it.
   * Undefined when there is no lead time to measure against — NOT 0, so an
   * unmeasurable line cannot average in as "finished exactly on time".
   */
  daysOverLeadTime?: number
  /** Undefined where the line has no requisition behind it. */
  raisedAt?: string
  poIssuedAt?: string

  /**
   * EBAN.BADAT: the day this part was asked for, as the Facts table shows it.
   *
   * Undefined when the line has no requisition at all -- a framework-order
   * line released against a contract, 1,799 of the 1,946 new-purchase PO lines
   * on the 2-Dec-2026 copy. The screen says "No PR" there rather than "Not
   * recorded": nothing is missing, no PR was ever raised, and the two read
   * very differently to somebody deciding whether to go and look for one.
   */
  prRaisedAt?: string
  sentToVendorAt?: string

  /**
   * Optional: 63 of the 1,225 repair lines have no schedule line in SAP, so no
   * return date was ever agreed. Those are the lines nobody is chasing, which
   * is precisely why a placeholder date must not be invented for them — they
   * come through as `overdueStatus: "NO_DUE_DATE"`.
   */
  expectedReturn?: string

  /**
   * Negative once the expected-return date has passed. Undefined when there is
   * no expected return to count towards.
   *
   * Do not test this with `< 0` to mean overdue: `undefined < 0` is `false`,
   * so an undated line would silently read as on time. Use `isRepairOverdue()`.
   */
  daysRemainingInRepair?: number

  /**
   * When a closed scenario fixture came back. Never set on a live line: the
   * register serves only lines SAP still has open, and reads no goods receipts.
   */
  receivedAt?: string

  /**
   * Net order price of the repair PO line (EKPO). Undefined when the line
   * carries none — shown as unknown, never as R 0.00, which would read as a
   * free repair. In `repairCostCurrency`, never converted.
   */
  repairCost?: number

  /**
   * EKKO.WAERS: the currency `repairCost` is in. A PO is priced in the
   * vendor's currency, so a USD price shown as rand would be ~18x too low.
   * Null when SAP gives none (shown with no symbol); undefined from a backend
   * that predates the field (shown as rand, which every open line is).
   */
  repairCostCurrency?: string | null

  /**
   * The PO's net price when it is only a placeholder (R 1.00), which
   * `repairCost` then leaves undefined: "R 1" would read as a free repair.
   */
  repairCostPlaceholder?: number

  /**
   * Lead time to buy a NEW one — the number that makes waiting for a repair
   * worth it.
   *
   * Optional, and undefined on **357 of the 1,225 repair lines**: it comes from
   * the MARC planning extract, which has rows for plant 1300 only, so every
   * Gamsberg line has none. Exactly the same gap as `reorderPoint`, measured on
   * exactly the same rows.
   *
   * Rendering it as 0 would read as "a new one arrives immediately", which is
   * the most persuasive possible argument against repairing anything.
   */
  newUnitLeadTimeDays?: number

  /**
   * NORMAL, OBSOLETE, CRITICAL, IMPACT or INSURANCE, from ZMM065. Undefined
   * when no rating exists — "not recorded", never "NORMAL".
   */
  criticality?: string

  // --- The declaration, in full ------------------------------------------
  // The Declaration Queue screen was folded into the register on 08-Oct-2026;
  // what it showed per row now travels on the line. All undefined when no
  // attestation covers the line.

  /** Who recorded the attestation. */
  declaredBy?: string
  /** When, as a display date. */
  declaredAt?: string
  /** What the attestation concluded. */
  condition?: DeclarationCondition
  /** What a person should do about this line's declaration, in a sentence. */
  declarationNextAction?: string
  /** The requisitioner — a CODE, not a name. On a repair PR it is a 5-digit
   *  department code. */
  requester?: string
  /** The department's name for `requester`, when the department list knows
   *  it. Undefined otherwise: the code is shown, never an invented name. */
  requesterName?: string
}

/**
 * Which free-text field a coding-candidate line's words came from.
 *
 * Declared here rather than imported from `lib/api/i8`: these domain types
 * stay independent of the wire module, the same way every other type in this
 * file does. A closed union, unlike `verdict` — these are the three fields the
 * FRS names, not a vocabulary the backend may extend.
 *
 * - `PO` — EKPO.TXZ01, purchase order item short text
 * - `PR` — EBAN.TXZ01, requisition item short text (the earlier signal)
 * - `MOVEMENT` — MSEG.SGTXT, goods movement item text
 */
export type CodingCandidateSource = "PO" | "PR" | "MOVEMENT"

/**
 * One document line whose free text mentioned repair (FR-2 coding-candidate
 * screen).
 *
 * Not only a PO line any more: FR-2 names three free-text sources, and the
 * source travels with the line because EBELN/EBELP, BANFN/BNFPO and
 * MBLNR/ZEILE look alike and are opened in different SAP transactions.
 */
export interface CodingCandidateLine {
  source: CodingCandidateSource
  /** EBELN for a PO, BANFN for a PR, MBLNR for a movement. */
  document: string
  /** EBELP, BNFPO or ZEILE. */
  documentItem: string
  plant?: PlantReference
  /** The text the verdict was reached on — served so a cataloguer can check
   *  the call without going back to SAP. */
  shortText: string
  matchedKeywords: string[]
  /** ERDAT on a PO line, BADAT on a requisition, BUDAT on a movement. */
  raisedAt?: string
  /** PSTYP on a PO or PR line. Absent on a movement, which has none. */
  itemCategory?: string
}

/**
 * An 80-series material carrying the identical text as a coding candidate.
 *
 * SAP's own counter-example, not a model's opinion: the naming convention was
 * demonstrably applied to this exact description elsewhere and not here.
 */
export interface CodingCandidateTwin {
  materialId: string
  sharedText: string
}

/**
 * One material the coding-candidate screen judged (FR-2): PO free text talks
 * about repair, but the material is not 80-series coded. Advisory only —
 * nothing here writes to SAP or changes a material's coding.
 *
 * `verdict`/`confidence` are plain strings, not a closed union: the verdict
 * vocabulary (`MISCODED_REPAIRABLE`, `REPAIR_SERVICE`,
 * `CONSUMABLE_FOR_REPAIR`, `UNCLEAR`, `UNSCREENED`) is a backend
 * implementation decision, not an FRS-specified set — see
 * `app/initiatives/i8/coding_candidates.py`.
 */
export interface CodingCandidate {
  /** No material-master description exists for most of these (roughly nine
   *  in ten 80-series materials are outside it, and these are the ones
   *  furthest from being coded at all) — `description` falls back to the
   *  first PO short text the material was screened on, which is the only
   *  descriptive text that actually exists for it. */
  material: MaterialReference
  verdict: string
  /** high / medium / low, as the model reported it. Empty when unscreened —
   *  never treated as a real judgement, however low a threshold is set. */
  confidence: string
  /** Why, in the model's own words. */
  reason: string
  plants: string[]
  lines: CodingCandidateLine[]
  distinctTexts: string[]
  twins: CodingCandidateTwin[]
  /** SAP itself carries the counter-example — the strongest evidence this
   *  screen produces, and it owes nothing to the model. */
  isCorroborated: boolean
  /** MISCODED_REPAIRABLE or UNCLEAR — the ones a human should look at. */
  isActionable: boolean
  /** Whether the model's own confidence clears the configured threshold. A
   *  sibling to `isActionable`, not a replacement — they answer different
   *  questions. */
  meetsConfidenceThreshold: boolean
  /** Expected false on every row — true would mean this screen and the
   *  repairable universe (FR-1) disagree about the same material. */
  inRepairableUniverse: boolean
  model: string
  /** WHO answered — "stub" means nothing was really judged. */
  provider: string
  screenedAt?: string
  /** What the part costs new, one entry per plant in `plants`, from MBEW. */
  newItemPrices: NewItemPrice[]
}

/**
 * What a coding candidate costs new at one plant: MBEW's moving average price
 * (VERPR / PEINH), in ZAR. A missing price is `undefined` with `missing`
 * saying why — never 0, which would read as a free part.
 */
export interface NewItemPrice {
  plant: string
  price?: number
  /** "NEW" when the material is split-valuated at this plant. */
  valuationType?: string
  /** TOKEN_VALUE / NO_NEW_VALUATION / NOT_IN_MBEW, or `undefined` when priced. */
  missing?: string
  /** What MBEW holds on the row read — the placeholder, on TOKEN_VALUE. */
  mbewValue?: number
}

/**
 * One condition-to-repair declaration row.
 *
 * The Declaration Queue screen that rendered these is gone (folded into the
 * register, 08-Oct-2026). The type stays for the scenario fixtures in
 * `data/declarations.ts`, which still feed the cross-initiative selectors.
 */
export interface DeclarationItem {
  id: string
  pr: SAPDocumentReference
  material: MaterialReference

  /**
   * Optional, and only populated by the live API.
   *
   * The condition-to-repair attestation is recorded per material-PLANT, not per
   * material — the same part can be assessed at Black Mountain and at Gamsberg
   * and the two are different records. So the form needs the plant, and the
   * queue row is where it comes from.
   *
   * The scenario fixtures omit it: their declarations were written before the
   * write path existed, and inventing a plant for them would put a site on an
   * audit record that never named one.
   */
  plant?: PlantReference

  requester: string
  hasActiveRepair: boolean
  relatedRepairId?: string

  /**
   * Units still out on the related repair line, joined from the register.
   * Only the default for the attestation form's quantity — undefined when the
   * register could not be read or the line is already back.
   */
  quantityUnderRepair?: number
  status: DeclarationStatus
  declaredBy?: string
  declaredAt?: string
  condition?: DeclarationCondition
  nextAction: string
  createdAt: string
}

