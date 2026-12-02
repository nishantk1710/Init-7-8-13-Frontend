"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"
import type { ReactNode } from "react"
import { Expand, Loader2, Maximize2, Minimize2, PlayCircle, RotateCcw, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  fetchTrainingVideos,
  formatDuration,
  linkIsFresh,
  readPosition,
  resumeFrom,
  writePosition,
  type TrainingModule,
  type TrainingVideo,
} from "@/lib/api/training"
import { cn } from "@/lib/utils"

/**
 * The training video player, shared by the whole app.
 *
 * Mounted once in the app shell, so a video keeps playing while the user moves between
 * pages: start it on Home, minimise it, open the module and follow along. Two sizes of
 * ONE player -- a large panel over the page, and a mini player in the bottom-right
 * corner -- around one <video> element that is never re-created when the size changes,
 * so minimising and restoring never restart or re-buffer the video. Full screen,
 * playback speed and picture-in-picture are the browser's own video controls.
 */

type Mode = "large" | "mini"

type Current = { initiative: TrainingModule; title: string; mode: Mode }

type TrainingPlayerApi = {
  /** Open the video for a home card, large, and start it. */
  open: (initiative: TrainingModule, title: string) => void
}

const TrainingPlayerContext = createContext<TrainingPlayerApi | null>(null)

export function useTrainingPlayer(): TrainingPlayerApi {
  const api = useContext(TrainingPlayerContext)
  if (!api) throw new Error("useTrainingPlayer must be used inside TrainingPlayerProvider")
  return api
}

const UNAVAILABLE = "This video cannot be played right now. Please try again later."

/** Save the position at most this often while playing. */
const SAVE_EVERY_SECONDS = 5

export function TrainingPlayerProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<Current | null>(null)
  const [video, setVideo] = useState<TrainingVideo | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const videos = useRef<TrainingVideo[] | null>(null)
  const request = useRef(0)

  const load = useCallback(async (initiative: TrainingModule) => {
    const ticket = ++request.current
    setLoading(true)
    setError(null)
    // Another module's video stops at once rather than playing on under the spinner.
    setVideo((now) => (now?.initiative === initiative ? now : null))
    try {
      let found = videos.current?.find((v) => v.initiative === initiative)
      if (!linkIsFresh(found)) {
        const response = await fetchTrainingVideos()
        videos.current = response.videos
        found = response.videos.find((v) => v.initiative === initiative)
        if (ticket !== request.current) return
        if (!found?.url) {
          setVideo(null)
          setError(response.unavailable_reason ?? UNAVAILABLE)
          return
        }
      }
      if (ticket !== request.current) return
      setVideo(found ?? null)
    } catch {
      if (ticket !== request.current) return
      setVideo(null)
      setError(UNAVAILABLE)
    } finally {
      if (ticket === request.current) setLoading(false)
    }
  }, [])

  const open = useCallback(
    (initiative: TrainingModule, title: string) => {
      setCurrent({ initiative, title, mode: "large" })
      // The same video, still playable: just bring it back to the large size.
      if (video?.initiative === initiative && linkIsFresh(video) && !error) return
      void load(initiative)
    },
    [error, load, video]
  )

  const close = useCallback(() => {
    request.current++
    setCurrent(null)
    setVideo(null)
    setError(null)
    setLoading(false)
  }, [])

  const setMode = useCallback((mode: Mode) => {
    setCurrent((now) => (now ? { ...now, mode } : now))
  }, [])

  const api = useMemo(() => ({ open }), [open])

  return (
    <TrainingPlayerContext.Provider value={api}>
      {children}
      {current && (
        <PlayerShell
          current={current}
          video={video}
          loading={loading}
          error={error}
          onMinimize={() => setMode("mini")}
          onMaximize={() => setMode("large")}
          onClose={close}
          onRetry={() => void load(current.initiative)}
          onBroken={(started) => {
            // A link that ran out mid-way, or a network drop: ask for a fresh one;
            // the saved position carries the video on from where it stopped.
            videos.current = null
            setError(started ? "The video stopped. Press Try again to carry on from where it stopped." : UNAVAILABLE)
          }}
        />
      )}
    </TrainingPlayerContext.Provider>
  )
}

function PlayerShell({
  current,
  video,
  loading,
  error,
  onMinimize,
  onMaximize,
  onClose,
  onRetry,
  onBroken,
}: {
  current: Current
  video: TrainingVideo | null
  loading: boolean
  error: string | null
  onMinimize: () => void
  onMaximize: () => void
  onClose: () => void
  onRetry: () => void
  /** The video failed; `started` says whether it had played at all. */
  onBroken: (started: boolean) => void
}) {
  const large = current.mode === "large"
  const panel = useRef<HTMLDivElement>(null)
  const player = useRef<HTMLVideoElement>(null)
  const lastSaved = useRef(-1)
  const started = useRef(false)

  // Large: Escape minimises (the video keeps playing), and the keyboard starts in the panel.
  useEffect(() => {
    if (!large) return
    panel.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.fullscreenElement) onMinimize()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [large, onMinimize])

  const save = (force = false) => {
    const element = player.current
    if (!element) return
    const at = Math.floor(element.currentTime)
    if (force || Math.abs(at - lastSaved.current) >= SAVE_EVERY_SECONDS) {
      lastSaved.current = at
      writePosition(current.initiative, at)
    }
  }

  const fullScreen = () => {
    void player.current?.requestFullscreen?.().catch(() => undefined)
  }

  const playable = Boolean(video?.url) && !error && !loading

  return (
    <>
      {/* Always rendered, hidden when mini: the panel below keeps its place among its
          siblings, so React never re-creates the <video> inside it. */}
      <div
        aria-hidden
        onClick={onMinimize}
        className={cn(
          "fixed inset-0 z-50 bg-black/40 supports-backdrop-filter:backdrop-blur-xs",
          !large && "hidden"
        )}
      />
      <div
        ref={panel}
        role={large ? "dialog" : "region"}
        aria-modal={large || undefined}
        aria-label={`Training video: ${current.title}`}
        tabIndex={-1}
        className={cn(
          "fixed z-50 flex flex-col overflow-hidden rounded-xl bg-popover text-popover-foreground shadow-2xl ring-1 ring-foreground/10 outline-none",
          // Large: as wide as fits BOTH ways -- the window's width, and the width at which the
          // 16:9 video plus the title bar (~6rem with the margins) fits the window's height. Sized
          // by width alone, a short window (a laptop at 125-150% display scaling is ~600px tall)
          // cut off the title bar and the video's controls.
          large
            ? "top-1/2 left-1/2 w-[min(1100px,calc(100vw-2rem),calc((100dvh-6rem)*16/9))] -translate-x-1/2 -translate-y-1/2"
            : "right-4 bottom-4 w-[min(380px,calc(100vw-2rem))]"
        )}
      >
        <header className={cn("flex items-center gap-2", large ? "px-4 py-3" : "px-3 py-2")}>
          <PlayCircle className="size-4 shrink-0 text-primary" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className={cn("truncate font-medium", large ? "text-sm" : "text-[13px]")}>{current.title}</p>
            {large && (
              <p className="text-xs text-muted-foreground">
                Training video{video ? ` · ${formatDuration(video.duration_seconds)}` : ""}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {large ? (
              <>
                <Button variant="ghost" size="icon-sm" onClick={onMinimize} aria-label="Minimise" title="Minimise">
                  <Minimize2 />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={fullScreen}
                  disabled={!playable}
                  aria-label="Full screen"
                  title="Full screen"
                >
                  <Expand />
                </Button>
              </>
            ) : (
              <Button variant="ghost" size="icon-sm" onClick={onMaximize} aria-label="Expand" title="Expand">
                <Maximize2 />
              </Button>
            )}
            <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close video" title="Close">
              <X />
            </Button>
          </div>
        </header>

        <div className="relative aspect-video w-full bg-black">
          {video?.url && !error && (
            <video
              ref={player}
              key={video.initiative}
              src={video.url}
              controls
              autoPlay
              playsInline
              preload="metadata"
              controlsList="nodownload"
              className="size-full"
              onLoadedMetadata={(event) => {
                const element = event.currentTarget
                const start = resumeFrom(readPosition(current.initiative), element.duration)
                if (start > 0) element.currentTime = start
              }}
              onLoadStart={() => {
                started.current = false
              }}
              onPlaying={() => {
                started.current = true
              }}
              onTimeUpdate={() => save()}
              onPause={() => save(true)}
              onEnded={() => writePosition(current.initiative, 0)}
              onError={() => {
                if (started.current) save(true)
                onBroken(started.current)
              }}
            />
          )}
          {loading && (
            <div className="absolute inset-0 grid place-items-center text-white/80">
              <Loader2 className="size-7 animate-spin" aria-label="Loading video" />
            </div>
          )}
          {error && !loading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-sm text-white/90">
              <p className="max-w-sm">{error}</p>
              <Button variant="secondary" size="sm" onClick={onRetry}>
                <RotateCcw />
                Try again
              </Button>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
