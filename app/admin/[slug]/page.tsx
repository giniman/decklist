import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminRoster, type RosterView } from "@/components/admin-roster";
import { getCatalog } from "@/lib/dal";
import { getRoster, legendNamer, siteUrl } from "@/lib/roster";
import { mariaDb } from "@/lib/dal";

export const metadata: Metadata = { title: "덱리스트 제출 현황" };

/** 관리 화면(처음 들어올 때 관리자 암호 — proxy.ts·lib/admin-auth.ts). 참가자 사이트에서는 링크하지 않습니다. */
export default async function AdminEvent({ params }: PageProps<"/admin/[slug]">) {
  const { slug } = await params;
  const [data, cards, sheetSettings] = await Promise.all([getRoster(slug), getCatalog(), (await mariaDb()).getEventSheetSettings(slug)]);
  if (!data) notFound();
  const nameOf = new Map(cards.map((c) => [c.id, c.name]));
  const legendOf = legendNamer(cards);
  // 표에는 이름만 필요하므로 덱 내용은 빼고 넘깁니다. 전설은 챔피언 이름(아리·티모)으로
  // 외부 링크 식별에 사용하는 대회별 명단 번호를 관리 화면 ID로 표시
  const rows: RosterView[] = data.rows.map((r) => ({
    no: r.no, seq: r.no, name: r.name, riotId: r.riotId, tag: r.tag, kind: r.kind, isConfirmed: r.isConfirmed,
    submitted: r.sub ? {
      legend: legendOf(r.sub.deck.legendId),
      champion: r.sub.deck.championId ? nameOf.get(r.sub.deck.championId) ?? null : null,
      count: r.sub.count, updatedAt: r.sub.updatedAt, text: r.sub.text,
    } : null,
  }));
  const sheet = sheetSettings?.url && sheetSettings.secret ? "ready" : "unset";
  return <AdminRoster event={data.event} rows={rows} site={await siteUrl()} sheet={sheet} idNote={null} setup />;
}
