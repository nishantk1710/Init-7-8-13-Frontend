"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import type { ReactNode, RefObject } from "react"
import { Expand, Maximize2, Minimize2, PictureInPicture2, PlayCircle, Undo2, Volume2, VolumeX, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  fetchTrainingVideos,
  linkIsFresh,
  readPosition,
  resumeFrom,
  writePosition,
  type TrainingModule,
  type TrainingVideo,
} from "@/lib/api/training"
import { cn } from "@/lib/utils"

/**
 * The module walkthroughs: one video per home card, shared by the whole app.
 *
 * Each video is ONE <video> element, created here and moved -- never re-created -- between
 * three places: its card on Home, the large view over the page, and the mini player in the
 * bottom-right corner. Moving an element keeps it playing where it was, so minimising,
 * maximising and bringing it back never restart or re-buffer it. The large view and the mini
 * player are one frame in the app shell, so a minimised video keeps playing while the user
 * moves between pages; a video playing in its card when the user leaves Home moves to the
 * mini player by itself.
 *
 * Only one video plays at a time. Where each was left is kept in this browser
 * (lib/api/training), so it carries on from there next time. The links come from
 * GET /api/training/videos and are signed for a few hours; one that has run out is
 * replaced and the video carries on from where it stopped.
 */

export type OutMode = "large" | "mini"

/** The video out of its card, and where it is. At most one at a time. */
export type Out = { initiative: TrainingModule; mode: OutMode }

export type MediaState = { playing: boolean; muted: boolean; pip: boolean; broken: boolean }

export type ListState = {
  status: "idle" | "loading" | "ready" | "error"
  videos: TrainingVideo[]
  reason: string | null
}

type TrainingPlayerApi = {
  list: ListState
  out: Out | null
  media: Partial<Record<TrainingModule, MediaState>>
  pipSupported: boolean
  /** Fetch the list (and fresh links) unless what is held is still good. */
  ensureVideos: () => void
  /** A card's video box is on the page / has gone. */
  attachSlot: (initiative: TrainingModule, slot: HTMLDivElement) => void
  detachSlot: (initiative: TrainingModule, slot: HTMLDivElement) => void
  moveOut: (initiative: TrainingModule, mode: OutMode) => void
  backToCard: () => void
  close: () => void
  toggleMute: (initiative: TrainingModule) => void
  togglePip: (initiative: TrainingModule) => void
  fullScreen: (initiative: TrainingModule) => void
  retry: (initiative: TrainingModule) => void
}

const TrainingPlayerContext = createContext<TrainingPlayerApi | null>(null)

export function useTrainingPlayer(): TrainingPlayerApi {
  const api = useContext(TrainingPlayerContext)
  if (!api) throw new Error("useTrainingPlayer must be used inside TrainingPlayerProvider")
  return api
}

export const IDLE_MEDIA: MediaState = { playing: false, muted: false, pip: false, broken: false }

/** Save the position at most this often while playing (and always on pause). */
const SAVE_EVERY_SECONDS = 5

/** A video never played yet shows the frame this far in -- its title card -- rather than the
 * black it fades in from. Pressing play ON THAT FRAME starts it from the very beginning; the
 * jump back happens only then. Never once the video has been played, and never when the user
 * has moved the playhead: a drag on the progress bar pauses, seeks and plays again, and an
 * unconditional jump back made every drag land on 0:00. */
const PREVIEW_SECONDS = 2

/** "Still on the preview frame": the playhead within this of PREVIEW_SECONDS. */
const PREVIEW_TOLERANCE = 0.25

const onPreviewFrame = (element: HTMLVideoElement) =>
  Math.abs(element.currentTime - PREVIEW_SECONDS) < PREVIEW_TOLERANCE

const noop = () => undefined
const subscribeNothing = () => noop

export function TrainingPlayerProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<ListState>({ status: "idle", videos: [], reason: null })
  const [out, setOutState] = useState<Out | null>(null)
  const [media, setMedia] = useState<Partial<Record<TrainingModule, MediaState>>>({})
  const [slotted, setSlotted] = useState<Partial<Record<TrainingModule, true>>>({})
  const pipSupported = useSyncExternalStore(
    subscribeNothing,
    () => Boolean(document.pictureInPictureEnabled),
    () => false
  )

  const videos = useRef<TrainingVideo[]>([])
  const inFlight = useRef<Promise<TrainingVideo[] | null> | null>(null)
  const elements = useRef(new Map<TrainingModule, HTMLVideoElement>())
  const slots = useRef(new Map<TrainingModule, HTMLDivElement>())
  const outHost = useRef<HTMLDivElement>(null)
  const outNow = useRef<Out | null>(null)
  const pending = useRef(new Map<TrainingModule, { seek: number; play: boolean }>())
  const retried = useRef(new Set<TrainingModule>())
  const saved = useRef(new Map<TrainingModule, number>())

  const setOut = useCallback((next: Out | null) => {
    outNow.current = next
    setOutState(next)
  }, [])

  const patchMedia = useCallback((initiative: TrainingModule, patch: Partial<MediaState>) => {
    setMedia((now) => ({ ...now, [initiative]: { ...IDLE_MEDIA, ...now[initiative], ...patch } }))
  }, [])

  // --- The list and its links ---------------------------------------------------------------

  const fetchList = useCallback((force: boolean): Promise<TrainingVideo[] | null> => {
    const held = videos.current
    if (!force && held.length > 0 && held.every((v) => !v.url || linkIsFresh(v))) return Promise.resolve(held)
    if (inFlight.current) return inFlight.current
    setList((now) => (now.videos.length > 0 ? now : { ...now, status: "loading" }))
    const request = fetchTrainingVideos()
      .then((response) => {
        videos.current = response.videos
        setList({ status: "ready", videos: response.videos, reason: response.unavailable_reason })
        return response.videos
      })
      .catch(() => {
        setList((now) =>
          now.videos.length > 0 ? now : { ...now, status: "error", reason: "The walkthroughs cannot be loaded right now." }
        )
        return null
      })
      .finally(() => {
        inFlight.current = null
      })
    inFlight.current = request
    return request
  }, [])

  const ensureVideos = useCallback(() => {
    void fetchList(false)
  }, [fetchList])

  // --- The elements -----------------------------------------------------------------------------

  const save = useCallback((initiative: TrainingModule, element: HTMLVideoElement, force: boolean) => {
    const at = Math.floor(element.currentTime)
    const last = saved.current.get(initiative) ?? -1
    if (force || Math.abs(at - last) >= SAVE_EVERY_SECONDS) {
      saved.current.set(initiative, at)
      writePosition(initiative, at)
    }
  }, [])

  /** A link that stopped working (it ran out, or the network dropped): one fresh link, and
   * the video carries on from where it was. A second failure in a row marks it unavailable. */
  const onBroken = useCallback(
    (initiative: TrainingModule, element: HTMLVideoElement) => {
      const wasPlaying = !element.paused || pending.current.get(initiative)?.play === true
      const at = element.currentTime > 0 ? element.currentTime : readPosition(initiative)
      if (retried.current.has(initiative)) {
        patchMedia(initiative, { broken: true, playing: false })
        return
      }
      retried.current.add(initiative)
      void fetchList(true).then((fresh) => {
        const video = fresh?.find((v) => v.initiative === initiative)
        if (!video?.url) {
          patchMedia(initiative, { broken: true, playing: false })
          return
        }
        pending.current.set(initiative, { seek: at, play: wasPlaying })
        element.dataset.src = video.url
        element.src = video.url
      })
    },
    [fetchList, patchMedia]
  )

  /** The element for a video, created on first use. Its link is set once, here, and replaced
   * only when it breaks -- never on a routine refresh, which would restart a playing video. */
  const elementFor = useCallback(
    (initiative: TrainingModule): HTMLVideoElement | null => {
      const existing = elements.current.get(initiative)
      if (existing) return existing
      const video = videos.current.find((v) => v.initiative === initiative)
      if (!video?.url || !linkIsFresh(video)) return null

      const element = document.createElement("video")
      element.controls = true
      element.playsInline = true
      element.preload = "metadata"
      element.setAttribute("controlsList", "nodownload")
      element.setAttribute("aria-label", `Walkthrough: ${video.title}`)
      element.className = "block size-full bg-black object-contain"

      element.addEventListener("loadedmetadata", () => {
        const next = pending.current.get(initiative)
        pending.current.delete(initiative)
        const resume = next ? next.seek : resumeFrom(readPosition(initiative), element.duration)
        if (Number.isFinite(resume) && resume > 0) {
          element.currentTime = resume
        } else if (
          // Only a video sitting idle that has never been played: play pressed before its
          // details arrived must not get a preview frame forced in mid-play.
          !next?.play && element.paused && !element.dataset.started && element.duration > PREVIEW_SECONDS * 2
        ) {
          element.dataset.preview = "1"
          element.currentTime = PREVIEW_SECONDS
        }
        if (next?.play) void element.play().catch(noop)
      })
      element.addEventListener("seeking", () => {
        // The user moved the playhead off the preview frame: where it is now is theirs.
        if (element.dataset.preview && !onPreviewFrame(element)) delete element.dataset.preview
      })
      element.addEventListener("play", () => {
        const fromPreview = element.dataset.preview === "1" && onPreviewFrame(element)
        delete element.dataset.preview
        element.dataset.started = "1"
        if (fromPreview) element.currentTime = 0
        for (const [other, otherElement] of elements.current) {
          if (other !== initiative && !otherElement.paused) otherElement.pause()
        }
        patchMedia(initiative, { playing: true, broken: false })
      })
      element.addEventListener("playing", () => retried.current.delete(initiative))
      element.addEventListener("pause", () => {
        save(initiative, element, true)
        patchMedia(initiative, { playing: false })
      })
      element.addEventListener("ended", () => {
        saved.current.set(initiative, 0)
        writePosition(initiative, 0)
        patchMedia(initiative, { playing: false })
      })
      element.addEventListener("timeupdate", () => save(initiative, element, false))
      element.addEventListener("volumechange", () => patchMedia(initiative, { muted: element.muted }))
      element.addEventListener("enterpictureinpicture", () => patchMedia(initiative, { pip: true }))
      element.addEventListener("leavepictureinpicture", () => patchMedia(initiative, { pip: false }))
      element.addEventListener("error", () => onBroken(initiative, element))

      element.dataset.src = video.url
      element.src = video.url
      elements.current.set(initiative, element)
      return element
    },
    [onBroken, patchMedia, save]
  )

  // --- Where each video is ---------------------------------------------------------------------

  /** Move a video's element into its card or the out frame. False when either is missing. */
  const place = useCallback(
    (initiative: TrainingModule, where: "card" | "out"): boolean => {
      const element = elementFor(initiative)
      const host = where === "card" ? slots.current.get(initiative) : outHost.current
      if (!element || !host) return false
      if (element.parentNode !== host) host.appendChild(element)
      return true
    },
    [elementFor]
  )

  /** Back into its card when the card is on the page; otherwise off the page (which pauses it). */
  const returnToCard = useCallback(
    (initiative: TrainingModule) => {
      const element = elements.current.get(initiative)
      if (!element) return
      if (!place(initiative, "card")) element.remove()
    },
    [place]
  )

  const moveOut = useCallback(
    (initiative: TrainingModule, mode: OutMode) => {
      const current = outNow.current
      if (current && current.initiative !== initiative) {
        elements.current.get(current.initiative)?.pause()
        returnToCard(current.initiative)
      }
      if (!place(initiative, "out")) return
      setOut({ initiative, mode })
    },
    [place, returnToCard, setOut]
  )

  const setMode = useCallback(
    (mode: OutMode) => {
      const current = outNow.current
      if (current && current.mode !== mode) setOut({ initiative: current.initiative, mode })
    },
    [setOut]
  )

  const backToCard = useCallback(() => {
    const current = outNow.current
    if (current && place(current.initiative, "card")) setOut(null)
  }, [place, setOut])

  const close = useCallback(() => {
    const current = outNow.current
    if (!current) return
    const element = elements.current.get(current.initiative)
    if (element) {
      element.pause()
      if (document.pictureInPictureElement === element) void document.exitPictureInPicture().catch(noop)
    }
    returnToCard(current.initiative)
    setOut(null)
  }, [returnToCard, setOut])

  const attachSlot = useCallback(
    (initiative: TrainingModule, slot: HTMLDivElement) => {
      slots.current.set(initiative, slot)
      setSlotted((now) => (now[initiative] ? now : { ...now, [initiative]: true }))
      if (outNow.current?.initiative !== initiative) place(initiative, "card")
    },
    [place]
  )

  const detachSlot = useCallback(
    (initiative: TrainingModule, slot: HTMLDivElement) => {
      if (slots.current.get(initiative) !== slot) return
      slots.current.delete(initiative)
      setSlotted((now) => {
        if (!now[initiative]) return now
        const next = { ...now }
        delete next[initiative]
        return next
      })
      const element = elements.current.get(initiative)
      if (!element || element.parentNode !== slot) return
      // Leaving Home with this video playing in its card: it carries on in the mini player.
      // Moved in the same task as the card's removal, so it never stops.
      if (!element.paused && outHost.current) {
        const current = outNow.current
        if (current && current.initiative !== initiative) returnToCard(current.initiative)
        outHost.current.appendChild(element)
        setOut({ initiative, mode: "mini" })
      } else {
        element.remove()
      }
    },
    [returnToCard, setOut]
  )

  const toggleMute = useCallback((initiative: TrainingModule) => {
    const element = elements.current.get(initiative)
    if (element) element.muted = !element.muted
  }, [])

  const togglePip = useCallback((initiative: TrainingModule) => {
    const element = elements.current.get(initiative)
    if (!element) return
    if (document.pictureInPictureElement === element) void document.exitPictureInPicture().catch(noop)
    else if (document.pictureInPictureEnabled) void element.requestPictureInPicture().catch(noop)
  }, [])

  const fullScreen = useCallback((initiative: TrainingModule) => {
    void elements.current.get(initiative)?.requestFullscreen?.().catch(noop)
  }, [])

  const retry = useCallback(
    (initiative: TrainingModule) => {
      retried.current.delete(initiative)
      patchMedia(initiative, { broken: false })
      const element = elements.current.get(initiative)
      void fetchList(true).then((fresh) => {
        const video = fresh?.find((v) => v.initiative === initiative)
        if (!video?.url) {
          patchMedia(initiative, { broken: true })
          return
        }
        if (element) {
          element.dataset.src = video.url
          element.src = video.url
        } else if (outNow.current?.initiative !== initiative) {
          place(initiative, "card")
        }
      })
    },
    [fetchList, patchMedia, place]
  )

  // A list that arrived after the cards: put each card's video in it.
  useEffect(() => {
    if (list.status !== "ready") return
    for (const initiative of slots.current.keys()) {
      if (outNow.current?.initiative !== initiative) place(initiative, "card")
    }
  }, [list, place])

  // The shell going away (sign-out): stop everything.
  useEffect(() => {
    const owned = elements.current
    return () => {
      for (const element of owned.values()) {
        element.pause()
        element.remove()
      }
      owned.clear()
    }
  }, [])

  const api = useMemo<TrainingPlayerApi>(
    () => ({
      list, out, media, pipSupported, ensureVideos, attachSlot, detachSlot, moveOut, backToCard, close,
      toggleMute, togglePip, fullScreen, retry,
    }),
    [list, out, media, pipSupported, ensureVideos, attachSlot, detachSlot, moveOut, backToCard, close,
      toggleMute, togglePip, fullScreen, retry]
  )

  const outVideo = out ? list.videos.find((v) => v.initiative === out.initiative) : undefined

  return (
    <TrainingPlayerContext.Provider value={api}>
      {children}
      <OutFrame
        out={out}
        title={outVideo?.title ?? "Walkthrough"}
        state={out ? (media[out.initiative] ?? IDLE_MEDIA) : IDLE_MEDIA}
        pipSupported={pipSupported}
        canGoBack={Boolean(out && slotted[out.initiative])}
        host={outHost}
        onMode={setMode}
        onBack={backToCard}
        onClose={close}
        onMute={() => out && toggleMute(out.initiative)}
        onPip={() => out && togglePip(out.initiative)}
        onFullScreen={() => out && fullScreen(out.initiative)}
      />
    </TrainingPlayerContext.Provider>
  )
}

/** A round icon button over a video ("dark"), or a plain one in a title bar. */
export function VideoButton({
  label,
  onClick,
  pressed,
  children,
  tone = "dark",
}: {
  label: string
  onClick: () => void
  pressed?: boolean
  children: ReactNode
  tone?: "dark" | "plain"
}) {
  if (tone === "plain") {
    return (
      <Button variant="ghost" size="icon-sm" onClick={onClick} aria-label={label} aria-pressed={pressed} title={label}>
        {children}
      </Button>
    )
  }
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className="grid size-8 place-items-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none [&_svg]:size-4"
    >
      {children}
    </button>
  )
}

/**
 * The large view and the mini player: one frame, always in the page (hidden when no video
 * is out), so a video can be moved into it at any moment -- even while the card it was in is
 * being taken off the page -- without stopping. Switching between large and mini only
 * restyles the frame; the video inside does not move at all.
 */
function OutFrame({
  out,
  title,
  state,
  pipSupported,
  canGoBack,
  host,
  onMode,
  onBack,
  onClose,
  onMute,
  onPip,
  onFullScreen,
}: {
  out: Out | null
  title: string
  state: MediaState
  pipSupported: boolean
  canGoBack: boolean
  host: RefObject<HTMLDivElement | null>
  onMode: (mode: OutMode) => void
  onBack: () => void
  onClose: () => void
  onMute: () => void
  onPip: () => void
  onFullScreen: () => void
}) {
  const large = out?.mode === "large"
  const panel = useRef<HTMLDivElement>(null)

  // Large: Escape minimises (the video keeps playing), and the keyboard starts in the panel.
  useEffect(() => {
    if (!large) return
    panel.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.fullscreenElement) onMode("mini")
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [large, onMode])

  return (
    <>
      <div
        aria-hidden
        onClick={() => onMode("mini")}
        className={cn("fixed inset-0 z-50 bg-black/40 supports-backdrop-filter:backdrop-blur-xs", !large && "hidden")}
      />
      <div
        ref={panel}
        role={large ? "dialog" : out ? "region" : undefined}
        aria-modal={large || undefined}
        aria-label={out ? `Walkthrough: ${title}` : undefined}
        aria-hidden={out ? undefined : true}
        tabIndex={-1}
        data-training-frame={out ? out.mode : "none"}
        className={cn(
          "fixed z-50 flex flex-col overflow-hidden rounded-xl bg-popover text-popover-foreground shadow-2xl ring-1 ring-foreground/10 outline-none",
          !out && "hidden",
          // Large: as wide as fits BOTH ways -- the window's width, and the width at which the
          // 16:9 video plus the title bar (~6rem with the margins) fits the window's height.
          large
            ? "top-1/2 left-1/2 w-[min(1100px,calc(100vw-2rem),calc((100dvh-6rem)*16/9))] -translate-x-1/2 -translate-y-1/2"
            : "right-4 bottom-4 w-[min(380px,calc(100vw-2rem))]"
        )}
      >
        <header className={cn("flex items-center gap-2", large ? "px-4 py-3" : "px-3 py-2")}>
          <PlayCircle className="size-4 shrink-0 text-primary" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className={cn("truncate font-medium", large ? "text-sm" : "text-[13px]")}>{title}</p>
            {large && <p className="text-xs text-muted-foreground">Walkthrough</p>}
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <VideoButton tone="plain" label={state.muted ? "Unmute" : "Mute"} pressed={state.muted} onClick={onMute}>
              {state.muted ? <VolumeX /> : <Volume2 />}
            </VideoButton>
            {pipSupported && (
              <VideoButton
                tone="plain"
                label={state.pip ? "Exit picture-in-picture" : "Picture-in-picture"}
                pressed={state.pip}
                onClick={onPip}
              >
                <PictureInPicture2 />
              </VideoButton>
            )}
            {large ? (
              <>
                <VideoButton tone="plain" label="Minimise" onClick={() => onMode("mini")}>
                  <Minimize2 />
                </VideoButton>
                <VideoButton tone="plain" label="Full screen" onClick={onFullScreen}>
                  <Expand />
                </VideoButton>
              </>
            ) : (
              <VideoButton tone="plain" label="Maximise" onClick={() => onMode("large")}>
                <Maximize2 />
              </VideoButton>
            )}
            {canGoBack && (
              <VideoButton tone="plain" label="Back to its card" onClick={onBack}>
                <Undo2 />
              </VideoButton>
            )}
            <VideoButton tone="plain" label="Close" onClick={onClose}>
              <X />
            </VideoButton>
          </div>
        </header>
        <div className="relative aspect-video w-full bg-black">
          <div ref={host} className="absolute inset-0" />
        </div>
      </div>
    </>
  )
}
