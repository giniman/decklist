import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminDeck } from "@/components/admin-deck";
import { getCatalog, getEvent, mariaDb } from "@/lib/dal";
import type { RosterRow } from "@/lib/roster";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ key?: string | string[]; riotId?: string | string[]; tag?: string | string[] }>;
};
const single = (v?: string | string[]) => Array.isArray(v) ? v[0] : v;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return { title: `덱리스트 · ${slug}` };
}

/** 대회 키와 참가자 Riot ID·태그로 찾는 공개 덱 시각화 페이지 */
export default async function PublicDeckPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const query = await searchParams;
  const key = single(query.key)?.trim() ?? "";
  const riotId = single(query.riotId)?.trim() ?? "";
  const tag = single(query.tag)?.trim() ?? "";
  if (!key || !riotId || !tag) notFound();

  const event = await getEvent(slug);
  if (!event) notFound();
  const result = await (await mariaDb()).findExternalDeck(slug, key, riotId, tag);
  if (!result) notFound();
  const cards = await getCatalog();
  const row: RosterRow = {
    no: 0, name: result.name, riotId: result.riotId, tag: result.tag, kind: null, isConfirmed: true,
    sub: {
      deckName: result.deck.name || null, text: result.deck.text, count: result.count, createdAt: result.createdAt, updatedAt: result.updatedAt,
      deck: { id: result.riotId || riotId, name: result.deck.name, legendId: result.deck.legendId, championId: result.deck.championId,
        battlefields: result.deck.battlefields, main: result.deck.main, runes: result.deck.runes, side: result.deck.side, updatedAt: result.updatedAt },
    },
  };
  return <AdminDeck event={event} row={row} seq={null} cards={cards} prev={null} next={null} publicView />;
}
