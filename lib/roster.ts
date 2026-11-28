import "server-only";
import { headers } from "next/headers";
import { getCatalog, rpc } from "@/lib/dal";
import type { DeckEvent } from "@/lib/event";
import { mariaDb } from "@/lib/dal";
import type { Card, Deck, Zone } from "@/lib/types";

/** 사이트 주소(엑셀·시트 링크, 참가자에게 보내는 제출·현장 코드 링크의 앞부분).
 *  환경변수 SITE_URL → 요청 주소 */
export async function siteUrl(): Promise<string> {
  const fixed = process.env.SITE_URL;
  if (fixed) return fixed.replace(/\/+$/, "");
  const h = await headers();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000").split(",")[0].trim();
  return `${(h.get("x-forwarded-proto") ?? "http").split(",")[0].trim()}://${host}`;
}
export const deckLink = (site: string, slug: string, no: number) => `${site}/admin/${slug}/${no}`;
/** 카드 이름과 다르게 부르는 챔피언(카드는 "리 신, …"이지만 보통 붙여 써서 검색함) */
const CHAMPION_ALIAS: Record<string, string> = { "리 신": "리신" };

/** 전설 카드 id → 챔피언 이름(구미호 → 아리). 같은 챔피언 유닛 카드 이름("아리, 황홀")의 쉼표 앞을 씀. 못 찾으면 카드 이름 */
export function legendNamer(cards: Card[]) {
  const ko = new Map<string, string>();
  for (const c of cards) if (c.supertype === "챔피언" && c.type !== "전설" && c.nameEn.includes(", ")) {
    const name = c.name.split(", ")[0];
    ko.set(c.nameEn.split(", ")[0], CHAMPION_ALIAS[name] ?? name);
  }
  const byId = new Map(cards.map((c) => [c.id, c]));
  return (id: string | null) => {
    if (!id) return null;
    const c = byId.get(id);
    return c ? c.tags.map((t) => ko.get(t)).find(Boolean) ?? c.name : id;
  };
}

export type Submission = {
  deckName: string | null; text: string; count: number; createdAt: string; updatedAt: string; deck: Deck;
};
export type RosterRow = { no: number; name: string; riotId: string | null; tag: string | null; kind: string | null; isConfirmed: boolean; sub: Submission | null };

type Raw = {
  event: { slug: string; name: string; deadline: string | null; isOpen: boolean; accepting: boolean } | null;
  rows: { no: number; name: string; riotId: string | null; tag: string | null; kind: string | null; isConfirmed?: boolean; sub: null | {
    deckName: string | null; legendId: string | null; championId: string | null; battlefields: string[] | null; main: Zone; runes: Zone; side: Zone;
    text: string; count: number; createdAt: string; updatedAt: string;
  } }[];
};

/** 대회 참가자 목록 + 제출(관리 화면에서 읽음, 휴대폰 뒤 4자리는 제외) */
export async function getRoster(slug: string): Promise<{ event: DeckEvent; rows: RosterRow[] } | null> {
  const { data, error } = await rpc("deck_public_roster", { p_slug: slug });
  if (error) throw new Error("명단을 불러오지 못했습니다: " + error.message);
  const raw = data as Raw;
  if (!raw?.event) return null;
  return {
    event: raw.event,
    rows: raw.rows.map((r) => ({
      no: r.no, name: r.name, riotId: r.riotId, tag: r.tag ?? null, kind: r.kind, isConfirmed: r.isConfirmed !== false,
      sub: r.sub ? {
        deckName: r.sub.deckName, text: r.sub.text, count: r.sub.count, createdAt: r.sub.createdAt, updatedAt: r.sub.updatedAt,
        deck: { id: String(r.no), name: r.sub.deckName ?? "", legendId: r.sub.legendId, championId: r.sub.championId, battlefields: r.sub.battlefields ?? [],
          main: r.sub.main ?? {}, runes: r.sub.runes ?? {}, side: r.sub.side ?? {}, updatedAt: r.sub.updatedAt },
      } : null,
    })),
  };
}

export const kst = (iso: string) => new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });

/** 구글 시트 "덱리스트 제출" 탭의 한 줄 */
export type SheetRow = {
  no: number | string; name: string; riotId: string | null; tag: string | null; kind: string | null; submitted: boolean; submittedAt: string | null; count: number | null;
  legend: string | null; champion: string | null; link: string; text: string | null;
};

export async function toSheetRows(slug: string, rows: RosterRow[]): Promise<SheetRow[]> {
  const site = await siteUrl();
  const cards = await getCatalog();
  const nameOf = new Map(cards.map((c) => [c.id, c.name]));
  const nm = (id: string | null) => (id ? nameOf.get(id) ?? id : null);
  const legendOf = legendNamer(cards);
  const rosterRows = rows.map((r) => ({
    no: r.no, name: r.name, riotId: r.riotId, tag: r.tag, kind: r.isConfirmed ? r.kind : "명단 외", submitted: !!r.sub, submittedAt: r.sub ? kst(r.sub.updatedAt) : null, count: r.sub?.count ?? null,
    legend: legendOf(r.sub?.deck.legendId ?? null), champion: nm(r.sub?.deck.championId ?? null), link: deckLink(site, slug, r.no), text: null,   // 덱 내용은 시트에 안 넣음(행이 길어짐) — "덱 보기" 링크로
  }));
  return rosterRows;
}

/** 구글 시트(Apps Script 웹 앱)로 보내기. 주소·비밀값이 없으면 건너뜁니다. */
export type CardStat = { name: string; total: number };
export async function cardStatistics(rows: RosterRow[]): Promise<CardStat[]> {
  const cards = await getCatalog(), nameOf = new Map(cards.map((c) => [c.id, c.name]));
  const totals = new Map<string, number>();
  const decks: { legendId: string | null; championId: string | null; battlefields: string[]; main: Zone; runes: Zone; side: Zone }[] = rows.flatMap((r) => r.sub ? [r.sub.deck] : []);
  for (const deck of decks) {
    for (const [id, amount] of [...Object.entries(deck.main), ...Object.entries(deck.runes), ...Object.entries(deck.side), ...deck.battlefields.map((id) => [id, 1] as [string, number]),
      ...(deck.legendId ? [[deck.legendId, 1] as [string, number]] : []), ...(deck.championId ? [[deck.championId, 1] as [string, number]] : [])]) {
      const name = nameOf.get(id); if (name) totals.set(name, (totals.get(name) ?? 0) + amount);
    }
  }
  return [...totals].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "ko"));
}

export async function pushToSheet(slug: string, action: "upsert" | "replace", rows: SheetRow[], stats: CardStat[]): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  const settings = await (await mariaDb()).getEventSheetSettings(slug);
  const url = settings?.url, secret = settings?.secret;
  if (!url || !secret) return { ok: false, skipped: true, error: "시트 연동 주소가 아직 설정되지 않았습니다." };
  try {
    const res = await fetch(url, {
      method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ secret, action, rows, stats }),
      redirect: "follow", cache: "no-store", signal: AbortSignal.timeout(25000),
    });
    const j = await res.json().catch(() => null) as { ok?: boolean; error?: string } | null;
    return j?.ok ? { ok: true } : { ok: false, error: j?.error ?? `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}
