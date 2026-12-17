import { NextRequest, NextResponse } from "next/server";

/**
 * Server-side proxy to walletchan.eth.sh's portfolio endpoint.
 *
 * Reason for proxying instead of calling walletchan directly from the
 * browser: the upstream does not currently emit CORS headers, so a
 * cross-origin XHR from this app's origin is blocked by the browser. Doing
 * the fetch server-side sidesteps CORS and keeps the upstream URL and any
 * future auth concerns out of the client bundle.
 */
const UPSTREAM = "https://walletchan.eth.sh/api/portfolio";

export async function GET(request: NextRequest) {
  const address = request.nextUrl.searchParams.get("address");
  if (!address) {
    return NextResponse.json(
      { error: "Address parameter is required" },
      { status: 400 }
    );
  }

  try {
    const forceRefresh = request.nextUrl.searchParams.get("refresh") === "1";
    const upstream = new URL(UPSTREAM);
    upstream.searchParams.set("address", address);
    if (forceRefresh) upstream.searchParams.set("refresh", "1");
    const res = await fetch(upstream, {
      signal: request.signal,
      cache: "no-store",
    });
    const body = await res.text();
    return new NextResponse(body, {
      status: res.status,
      headers: {
        "Content-Type":
          res.headers.get("content-type") ?? "application/json",
        "Cache-Control": forceRefresh || !res.ok ? "no-store" : "public, max-age=30",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { error: `Upstream portfolio fetch failed: ${message}` },
      { status: 502 }
    );
  }
}
