import { NextResponse } from "next/server";
import { mariaDb } from "@/lib/dal";

type Params = { params: Promise<{ slug: string }> };

function response(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store, private", "Pragma": "no-cache", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400" } });
}

async function lookup(slug: string, values: { key?: unknown; riotId?: unknown; tag?: unknown }) {
  const key = typeof values.key === "string" ? values.key.trim() : "";
  const riotId = typeof values.riotId === "string" ? values.riotId.trim() : "";
  const tag = typeof values.tag === "string" ? values.tag.trim().replace(/^#/, "") : "";
  if (!key || !riotId || !tag || key.length !== 64 || riotId.length > 80 || tag.length > 80) {
    return response({ error: "key, riotId, and tag are required." }, 400);
  }
  const result = await (await mariaDb()).findExternalDeck(slug, key, riotId, tag);
  return result ? response({ ok: true, ...result }) : response({ error: "Deck not found." }, 404);
}

/** External app lookup. GET is convenient for simple integrations; POST avoids putting the key in the URL. */
export async function GET(request: Request, { params }: Params) {
  const { slug } = await params;
  const url = new URL(request.url);
  return lookup(slug, { key: url.searchParams.get("key"), riotId: url.searchParams.get("riotId"), tag: url.searchParams.get("tag") });
}

export async function POST(request: Request, { params }: Params) {
  const { slug } = await params;
  let body: unknown;
  try { body = await request.json(); } catch { return response({ error: "Invalid JSON body." }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return response({ error: "Invalid JSON body." }, 400);
  return lookup(slug, body as { key?: unknown; riotId?: unknown; tag?: unknown });
}
