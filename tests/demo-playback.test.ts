import { describe, expect, it } from "vitest";
import { DEMO_PLAYBACK_SOURCES, createDemoPlayback } from "@/lib/demo-playback";

describe("demo playback", () => {
  it("returns public demo sources with a clear notice", () => {
    const result = createDemoPlayback("Some Film", { kind: "movie", movieId: 1 });
    expect(result.status).toBe("ready");
    expect(result.delivery).toBe("demo");
    expect(result.sources).toEqual(DEMO_PLAYBACK_SOURCES.map(s => ({ ...s })));
    expect(result.message).toMatch(/demo/i);
    expect(result.sources.every(s => s.url.startsWith("https://"))).toBe(true);
  });
});
