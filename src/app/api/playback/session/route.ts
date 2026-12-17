import { NextResponse } from "next/server";
import { checkApiRateLimit } from "@/lib/api-rate-limit";
import { isSameOriginMutation, readBoundedJsonObject } from "@/lib/request-security";
import { isSignedR2Source, parseR2Selection, r2CatalogueKey } from "@/lib/r2-playback";
import { resolveMainPinflix } from "@/lib/main-pinflix";
import { createDemoPlayback } from "@/lib/demo-playback";

export const dynamic = "force-dynamic";
export const preferredRegion = "sin1";

type EdgeResolveResponse = {
  sources?: unknown;
  error?: unknown;
};

const DEFAULT_EDGE_BASE_URL = "https://media.pincodeit.com";

function getEdgeBaseUrl() {
  const raw = process.env.PLAYBACK_EDGE_BASE_URL || DEFAULT_EDGE_BASE_URL;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return null;
    return url;
  } catch {
    return null;
  }
}

function cleanTitle(value: unknown) {
  return typeof value === "string" ? value.trim().slice(0, 180) : "";
}

function demoResponse(title: string, selection: ReturnType<typeof parseR2Selection>, extra?: Record<string, unknown>) {
  return NextResponse.json(
    createDemoPlayback(title, { ...selection, ...extra }),
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  if (!isSameOriginMutation(request)) {
    return NextResponse.json({ status: "error", message: "Request origin not allowed." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return NextResponse.json({ status: "error", message: "JSON request required." }, { status: 415, headers: { "Cache-Control": "no-store" } });
  }
  const limited = await checkApiRateLimit(request);
  if (limited) return limited;
  const payload = await readBoundedJsonObject(request);
  if (!payload) {
    return NextResponse.json({ status: "error", message: "Invalid request body." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  const selection = parseR2Selection(payload);
  const title = cleanTitle(payload.title);
  if (!selection) {
    return NextResponse.json({ status: "error", message: "Invalid video selection." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }

  // Prioritize the same working source resolution as main PinFlix.
  const year = typeof payload.year === "number" && Number.isInteger(payload.year) &&
    payload.year >= 1880 && payload.year <= 2100 ? payload.year : undefined;
  const main = await resolveMainPinflix({
    kind: selection.kind,
    title,
    year,
    ...(selection.kind === "tv" ? { season: selection.season, episode: selection.episode } : {}),
  });

  if (main.status === "ready") {
    return NextResponse.json({
      status: "ready", title, ...selection,
      delivery: "main-pinflix", sources: main.sources,
    }, { headers: { "Cache-Control": "private, no-store" } });
  }

  // Secondary: signed R2 media (authorized content only).
  const edgeBase = getEdgeBaseUrl();
  if (!edgeBase) {
    return demoResponse(title, selection, { reason: "no-edge" });
  }

  const key = r2CatalogueKey(selection);
  const resolveUrl = new URL("/public-resolve", edgeBase);
  resolveUrl.searchParams.set("key", key);

  let response: Response;
  try {
    response = await fetch(resolveUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return demoResponse(title, selection, { key, reason: "r2-unreachable" });
  }

  let data: EdgeResolveResponse = {};
  try {
    data = await response.json() as EdgeResolveResponse;
  } catch {
    return demoResponse(title, selection, { key, reason: "r2-invalid" });
  }

  if (!response.ok) {
    return demoResponse(title, selection, { key, reason: "r2-error" });
  }

  const sources = Array.isArray(data.sources)
    ? data.sources.filter(item => isSignedR2Source(item, edgeBase.origin)).slice(0, 8)
    : [];

  if (sources.length === 0) {
    return demoResponse(title, selection, { key, reason: "r2-empty" });
  }

  return NextResponse.json({
    status: "ready",
    key,
    ...selection,
    title,
    edge: edgeBase.origin,
    delivery: "r2",
    sources,
  }, {
    headers: { "Cache-Control": "no-store" },
  });
}
