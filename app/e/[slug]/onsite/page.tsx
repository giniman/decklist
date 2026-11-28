import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DeckBuilder } from "@/components/deck-builder";
import { getCatalog, getEvent } from "@/lib/dal";
import { cleanCode } from "@/lib/invite";
import { fetchInvite } from "@/lib/invites";
import { getLang } from "@/lib/lang-server";

export async function generateMetadata({ params }: PageProps<"/e/[slug]/onsite">): Promise<Metadata> {
  const lang = await getLang();
  const event = await getEvent((await params).slug, lang);
  const label = lang === "en" ? "On-site Decklist Submission" : "현장 덱리스트 제출";
  return { title: event ? `${event.name} ${label}` : label, robots: { index: false, follow: false } };
}

/** 대회 당일 현장 제출(마감 뒤): 관리 화면에서 만든 코드(?code=)가 있는 참가자만. 코드가 없거나 틀리면 코드 입력 칸 */
export default async function OnsitePage({ params, searchParams }: PageProps<"/e/[slug]/onsite">) {
  const { slug } = await params;
  const code = cleanCode((await searchParams).code);
  const lang = await getLang();
  const [event, cards, invite] = await Promise.all([getEvent(slug, lang), getCatalog(lang), code ? fetchInvite(slug, code) : null]);
  if (!event) notFound();
  return <DeckBuilder cards={cards} event={event} onsite={{ code, invite: invite?.ok ?? null, invalid: !!invite?.error }} />;
}
