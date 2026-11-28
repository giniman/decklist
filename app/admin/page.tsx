import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { listEvents } from "@/lib/dal";

export const metadata: Metadata = { title: "덱리스트 관리" };

export default async function AdminHome() {
  await connection();
  const events = await listEvents();
  if (events.length === 1) redirect(`/admin/${events[0].slug}`);
  return (
    <div className="mx-auto mt-10 max-w-[560px] rounded-xl border border-line bg-surface p-6">
      <h1 className="text-lg font-bold">덱리스트 관리</h1>
      {events.length ? (
        <ul className="mt-3 flex flex-col gap-2">
          {events.map((e) => <li key={e.slug}><Link href={`/admin/${e.slug}`} className="block rounded-lg border border-line px-4 py-3 font-semibold hover:bg-surface2">{e.name}</Link></li>)}
        </ul>
      ) : <p className="mt-2 text-muted">아직 대회가 없습니다.</p>}
      <div className="mt-4 flex flex-wrap gap-2"><Link href="/admin/setup" className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-accent-ink">{events.length ? "대회 설정 · 명단" : "첫 대회 만들기"}</Link><Link href="/admin/cards" className="rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold">카드 데이터 관리</Link></div>
    </div>
  );
}
