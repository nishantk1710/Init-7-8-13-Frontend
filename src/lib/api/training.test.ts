import { afterEach, describe, expect, it, vi } from "vitest"

const apiFetch = vi.hoisted(() => vi.fn())
vi.mock("@/lib/api/client", () => ({ apiFetch }))

import {
  LINK_MARGIN_MS,
  TRAINING_VIDEOS_PATH,
  fetchTrainingVideos,
  formatDuration,
  linkIsFresh,
  readPosition,
  resumeFrom,
  writePosition,
  type TrainingVideo,
} from "@/lib/api/training"

const NOW = Date.parse("2026-12-02T08:00:00Z")

function video(overrides: Partial<TrainingVideo> = {}): TrainingVideo {
  return {
    initiative: "I08",
    title: "Repairable Spares",
    duration_seconds: 434,
    url: "https://acct.blob.core.windows.net/training/I08.mp4?sig=x",
    expires_at: "2026-12-02T11:00:00Z",
    ...overrides,
  }
}

/** A minimal browser: just localStorage. */
function stubStorage(initial: Record<string, string> = {}, broken = false) {
  const store = new Map(Object.entries(initial))
  const fail = () => {
    throw new Error("SecurityError")
  }
  vi.stubGlobal("window", {
    localStorage: {
      getItem: broken ? fail : (key: string) => store.get(key) ?? null,
      setItem: broken ? fail : (key: string, value: string) => void store.set(key, value),
      removeItem: broken ? fail : (key: string) => void store.delete(key),
    },
  })
  return store
}

afterEach(() => vi.unstubAllGlobals())

describe("fetchTrainingVideos", () => {
  it("asks for /training/videos under the base URL, which already ends in /api", async () => {
    apiFetch.mockResolvedValueOnce({ videos: [], unavailable_reason: null })
    await fetchTrainingVideos()
    expect(apiFetch).toHaveBeenCalledWith("/training/videos")
    expect(TRAINING_VIDEOS_PATH.startsWith("/api/")).toBe(false)
  })
})

describe("formatDuration", () => {
  it("reads as minutes and seconds, or hours when there are some", () => {
    expect(formatDuration(434)).toBe("7:14")
    expect(formatDuration(333.5)).toBe("5:34")
    expect(formatDuration(9)).toBe("0:09")
    expect(formatDuration(3725)).toBe("1:02:05")
    expect(formatDuration(-3)).toBe("0:00")
  })
})

describe("linkIsFresh", () => {
  it("is fresh with time to spare", () => {
    expect(linkIsFresh(video(), NOW)).toBe(true)
  })

  it("is not fresh near or past its expiry, or without a link", () => {
    const nearly = new Date(NOW + LINK_MARGIN_MS - 1000).toISOString()
    expect(linkIsFresh(video({ expires_at: nearly }), NOW)).toBe(false)
    expect(linkIsFresh(video({ expires_at: "2026-12-02T07:00:00Z" }), NOW)).toBe(false)
    expect(linkIsFresh(video({ url: null }), NOW)).toBe(false)
    expect(linkIsFresh(video({ expires_at: null }), NOW)).toBe(false)
    expect(linkIsFresh(video({ expires_at: "not a date" }), NOW)).toBe(false)
    expect(linkIsFresh(null, NOW)).toBe(false)
  })
})

describe("resumeFrom", () => {
  it("carries on from the middle", () => {
    expect(resumeFrom(120, 434)).toBe(120)
  })

  it("starts over from the first seconds or the very end", () => {
    expect(resumeFrom(3, 434)).toBe(0)
    expect(resumeFrom(430, 434)).toBe(0)
    expect(resumeFrom(Number.NaN, 434)).toBe(0)
  })

  it("trusts the saved position when the length is not known yet", () => {
    expect(resumeFrom(120, Number.NaN)).toBe(120)
  })
})

describe("the saved position", () => {
  it("is kept per module and cleared at zero", () => {
    const store = stubStorage()
    writePosition("I08", 125.7)
    writePosition("I13", 40)
    expect(readPosition("I08")).toBe(125)
    expect(readPosition("I13")).toBe(40)
    expect(readPosition("I07")).toBe(0)
    writePosition("I08", 0)
    expect(store.has("spares.training.position.I08")).toBe(false)
  })

  it("never throws when storage is blocked", () => {
    stubStorage({}, true)
    expect(() => writePosition("I08", 50)).not.toThrow()
    expect(readPosition("I08")).toBe(0)
  })

  it("ignores rubbish", () => {
    stubStorage({ "spares.training.position.I08": "abc" })
    expect(readPosition("I08")).toBe(0)
  })
})
