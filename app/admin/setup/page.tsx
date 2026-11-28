import type { Metadata } from "next";
import { connection } from "next/server";
import { AdminSetup } from "@/components/admin-setup";
import { mariaDb } from "@/lib/dal";
import { siteUrl } from "@/lib/roster";

export const metadata: Metadata = { title: "대회 설정" };

/** 대회 만들기 · 고치기 · 명단 붙여넣기 · 삭제. */
export default async function SetupPage() {
  await connection();
  const events = await (await mariaDb()).listEventSummaries();
  return <AdminSetup events={events.map((e) => ({ slug: e.slug, name: e.name, nameEn: e.name_en, organizer: e.organizer, externalApiKey: e.external_api_key, deadline: e.deadline, isOpen: !!e.is_open, allowUnlisted: !!e.allow_unlisted, participants: Number(e.participants), submissions: Number(e.submissions), sheetUrl: e.sheet_url, sheetEnabled: !!e.sheet_secret }))} site={await siteUrl()} />;
}
