/**
 * Whether the multi-material request screens are offered (menu entry,
 * landing-page link). Build-time, like every `NEXT_PUBLIC_*`.
 *
 *   NEXT_PUBLIC_ASSISTANT_REQUESTS=true   offered, against the live backend
 *
 * Switch it on together with the backend's ASSISTANT_REQUESTS_ENABLED: the
 * routes answer 404 until then, and the screens say so rather than failing.
 */
export const ASSISTANT_REQUESTS = process.env.NEXT_PUBLIC_ASSISTANT_REQUESTS === "true"

/**
 * One flow for one material or many (UAT, 21 Oct): with requests on, a single
 * material is a request with one line -- the landing page, the opener and the
 * SAP BAdI link (`/assistant/new?material=…&plant=…`) all go to the request
 * screen, and the requester types one `R…` into SAP.
 *
 *   NEXT_PUBLIC_ASSISTANT_CHAT=true   brings the step-by-step chat back for a
 *                                     single material (the fallback)
 *
 * Sessions opened in the chat before the switch stay readable and keep linking.
 */
export const ASSISTANT_CHAT = process.env.NEXT_PUBLIC_ASSISTANT_CHAT === "true"

export const SINGLE_AS_REQUEST = ASSISTANT_REQUESTS && !ASSISTANT_CHAT

/**
 * MOCK (27-Nov-2026): the OAR request screen sizes its suggestion by demand
 * pattern, worked out in the browser (demand-pattern.ts). The window moves
 * ahead of the suggestion. The backend still checks today's rule on submit,
 * so a line locked to a different number is refused: try it with Save draft.
 *
 *   NEXT_PUBLIC_QTY_PATTERN_MOCK=true          on
 *   NEXT_PUBLIC_QTY_PATTERN_LAST_MONTH=2026-03 the last full month of usage
 *                                              (non-prod's extract ends there);
 *                                              unset = the history's last month
 */
export const QTY_PATTERN_MOCK = process.env.NEXT_PUBLIC_QTY_PATTERN_MOCK === "true"
export const QTY_PATTERN_LAST_MONTH = process.env.NEXT_PUBLIC_QTY_PATTERN_LAST_MONTH?.trim() || null
