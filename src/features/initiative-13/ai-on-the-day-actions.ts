"use server"

import { ApiError } from "@/lib/api/client"
import { getI13AiOnTheDayDetail } from "@/lib/api/i13-ai-on-the-day"
import type { AiOnTheDayDetail } from "@/lib/api/i13-types"

/**
 * The "How this was worked out" panel's figures, loaded when the panel opens.
 * A read through the server like every other I13 call (the browser never holds
 * the API's credentials); nothing is revalidated.
 */
export async function loadAiOnTheDayDetailAction(
  reservation: string,
  item: string
): Promise<{ ok: true; detail: AiOnTheDayDetail } | { ok: false; message: string }> {
  try {
    return { ok: true, detail: await getI13AiOnTheDayDetail(reservation, item) }
  } catch (error) {
    const message =
      error instanceof ApiError && error.status === 404
        ? "This reservation has not been sized yet."
        : error instanceof Error
          ? error.message
          : String(error)
    return { ok: false, message }
  }
}
