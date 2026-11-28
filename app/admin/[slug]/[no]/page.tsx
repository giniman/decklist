import type { Metadata } from "next";
import { cache } from "react";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { AdminDeck } from "@/components/admin-deck";
import { AdminInvites } from "@/components/admin-invites";
import { ADMIN_COOKIE } from "@/lib/admin-auth";
import { getCatalog } from "@/lib/dal";
import { listInvites } from "@/lib/invites";
import { getRoster, siteUrl } from "@/lib/roster";

// 탭 제목과 화면이 명단을 한 번만 불러오게
const roster = cache(getRoster);

/** 탭 제목: 덱리스트 #<Riot ID>(Riot ID가 없으면 명단 ID) */
export async function generateMetadata({ params }: PageProps<"/admin/[slug]/[no]">): Promise<Metadata> {
  const { slug, no } = await params;
  const row = (await roster(slug))?.rows.find((r) => String(r.no) === no);
  return { title: `덱리스트 #${row?.riotId || no}` };
}

/** 참가자 한 명의 덱(엑셀·시트에 붙이는 링크). 이전·다음 참가자로 넘겨 가며 검토합니다. */
export default async function AdminDeckPage({ params }: PageProps<"/admin/[slug]/[no]">) {
  const { slug, no } = await params;
  const [data, cards] = await Promise.all([roster(slug), getCatalog()]);
  if (!data) notFound();
  const seqOf = (n: number) => n;
  const rows = [...data.rows].sort((a, b) => (seqOf(a.no) ?? Infinity) - (seqOf(b.no) ?? Infinity) || a.no - b.no);
  const i = rows.findIndex((r) => String(r.no) === no);
  if (i < 0) notFound();
  const near = (j: number) => (rows[j] ? { no: rows[j].no, seq: seqOf(rows[j].no), name: rows[j].name } : null);
  // 현장 제출 코드(마감 뒤 제출용). 관리 화면은 proxy.ts 가 쿠키를 확인한 뒤라 그 값을 관리자 확인용으로 DB 에 넘김
  const key = (await cookies()).get(ADMIN_COOKIE)?.value ?? "";
  const invites = await listInvites(slug, rows[i].no, key).catch((e) => String(e));
  return (
    <AdminDeck event={data.event} row={rows[i]} seq={seqOf(rows[i].no)} cards={cards} prev={near(i - 1)} next={near(i + 1)}>
      {typeof invites === "string" ? <p className="mt-3 text-[13px] text-bad">{invites}</p>
        : <AdminInvites slug={slug} no={rows[i].no} site={await siteUrl()} initial={invites} />}
    </AdminDeck>
  );
}
