// GET /api/training/videos -- the how-to videos on the home page (app/api/training.py).
//
// One video per module. The backend returns each with a read-only link to the MP4 in
// storage, good for a few hours; the browser plays it from there, so no video byte goes
// through the app. Asked for only when someone presses "Watch", never on page load: the
// home page stays a launcher that fetches nothing.

import { apiFetch } from "@/lib/api/client"

/** The home card a video belongs to. */
export type TrainingModule = "I07" | "I08" | "I13"

export interface TrainingVideo {
  initiative: TrainingModule
  title: string
  duration_seconds: number
  /** Read-only link to the MP4; null when the backend could not sign one. */
  url: string | null
  /** ISO time the link stops working; null with no link. */
  expires_at: string | null
}

export interface TrainingVideosResponse {
  videos: TrainingVideo[]
  /** Why the videos have no link, when they have none. */
  unavailable_reason: string | null
}

/** The route under API_BASE_URL, which already ends in /api (as every other call here). */
export const TRAINING_VIDEOS_PATH = "/training/videos"

export async function fetchTrainingVideos(): Promise<TrainingVideosResponse> {
  return apiFetch<TrainingVideosResponse>(TRAINING_VIDEOS_PATH)
}

/** A link is reused only while it has this long left: enough to finish any of the videos. */
export const LINK_MARGIN_MS = 15 * 60 * 1000

/** True while `video`'s link can still be used to start playing. */
export function linkIsFresh(video: TrainingVideo | null | undefined, now: number = Date.now()): boolean {
  if (!video?.url || !video.expires_at) return false
  const expires = Date.parse(video.expires_at)
  return Number.isFinite(expires) && expires - now > LINK_MARGIN_MS
}

/** 434 -> "7:14"; 3725 -> "1:02:05". */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, "0")
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`
}

// --- Where each viewer stopped ------------------------------------------------------------
//
// Kept in this browser only (a convenience, not a record): a video opened again carries on
// from where it was left, unless that was the very start or the very end.

const POSITION_KEY = "spares.training.position."

/** Not worth resuming: the first seconds, or the last ones. */
const RESUME_MIN_SECONDS = 5
const RESUME_END_MARGIN_SECONDS = 10

export function readPosition(initiative: TrainingModule): number {
  try {
    const value = Number(window.localStorage.getItem(POSITION_KEY + initiative))
    return Number.isFinite(value) && value > 0 ? value : 0
  } catch {
    return 0
  }
}

export function writePosition(initiative: TrainingModule, seconds: number): void {
  try {
    if (seconds > 0) window.localStorage.setItem(POSITION_KEY + initiative, String(Math.floor(seconds)))
    else window.localStorage.removeItem(POSITION_KEY + initiative)
  } catch {
    // Private window or blocked storage: the video simply starts from the beginning next time.
  }
}

/** Where to start a video of `duration` seconds that was left at `saved`; 0 for the start. */
export function resumeFrom(saved: number, duration: number): number {
  if (!Number.isFinite(saved) || saved < RESUME_MIN_SECONDS) return 0
  if (Number.isFinite(duration) && duration > 0 && saved > duration - RESUME_END_MARGIN_SECONDS) return 0
  return saved
}
