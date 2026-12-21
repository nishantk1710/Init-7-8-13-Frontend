// What a blocked recommendation says about why it has no recommended Min-Max values.
//
// The backend stores the blocker as a code (the similarity search's own outcome, or the estimate's). A user
// reading "NO_SIMILAR_MATERIALS_FOUND" learns little, so the codes it is known to write are put in words here.
// Anything else is shown as the backend wrote it: an unknown reason is never replaced with a guess.

const PLAIN_REASONS: Record<string, string> = {
  // The search completed and found nothing usable. (Older rows hold "SUCCESS" here: the search's status, not a
  // result -- read the same way.)
  NO_SIMILAR_MATERIALS_FOUND:
    "No similar materials were found to estimate Min-Max values from, so there is nothing to convert.",
  SUCCESS:
    "No similar materials were found to estimate Min-Max values from, so there is nothing to convert.",
  NO_ELIGIBLE_NEIGHBORS:
    "None of the similar materials qualified, so Min-Max values could not be estimated and there is nothing to convert.",
  NOT_EVALUABLE_INSUFFICIENT_NEIGHBOURS:
    "Too few similar materials were found to estimate Min-Max values reliably, so there is nothing to convert.",
  // The history gate: only a material with sufficient usage history is given OAR stock values.
  INSUFFICIENT_HISTORY:
    "This material does not have sufficient consumption history. OAR stock recommendations are not generated.",
  INCOMPLETE_HISTORY_WINDOW:
    "A month in this material's recent history is missing or incomplete in the SAP data, so its history cannot be assessed. OAR stock recommendations are not generated until the data is corrected.",
  HISTORY_STATUS_UNKNOWN:
    "The consumption history of this material is not known. OAR stock recommendations are not generated.",
  // Sized from the material's own usage: a critical material with no usable history has no value until a reviewer
  // says whether it really is a production stopper.
  CRITICALITY_REVIEW:
    "A reviewer has to say whether this part is a production stopper before anything can be recommended for it.",
  SERVICE_LEVEL_UNSET:
    "The service level for this criticality has not been signed off, so Min-Max values could not be calculated.",
}

/** A NO_HISTORY material has no usage at all, which the generic insufficient-history wording understates. */
export const NO_HISTORY_REASON =
  "This material has no consumption history. OAR stock recommendations cannot be generated."

/** The reason in plain words when the code is a known one, else the code as the backend wrote it.
 * ``historyStatus`` only sharpens INSUFFICIENT_HISTORY for a NO_HISTORY material. */
export function blockingReasonText(reason: string, historyStatus?: string | null): string {
  const code = reason.trim()
  if (code === "INSUFFICIENT_HISTORY" && historyStatus === "NO_HISTORY") return NO_HISTORY_REASON
  return PLAIN_REASONS[code] ?? reason
}
