/**
 * Public demo streams for offline / credential-free playback.
 * These are well-known test videos (Big Buck Bunny) used only when
 * no authorized main-PinFlix or R2 source is available.
 * They are never presented as the requested title.
 */
export const DEMO_PLAYBACK_SOURCES = [
  {
    label: "Demo · HLS",
    url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8",
  },
  {
    label: "Demo · MP4",
    url: "https://storage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
  },
] as const;

export type DemoDelivery = "demo";

export function createDemoPlayback(title: string, selection?: Record<string, unknown>) {
  return {
    status: "ready" as const,
    delivery: "demo" as const,
    title,
    sources: DEMO_PLAYBACK_SOURCES.map((s) => ({ ...s })),
    message:
      "No authorized stream was available for this title. Playing a public demo video so the player remains usable.",
    ...selection,
  };
}
