import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DeckBuilder } from "@/components/deck-builder";
import { getCatalog, getEvent } from "@/lib/dal";
import { getLang } from "@/lib/lang-server";

export async function generateMetadata({ params }: PageProps<"/e/[slug]">): Promise<Metadata> {
  const lang = await getLang();
  const event = await getEvent((await params).slug, lang);
  const label = lang === "en" ? "Decklist Submission" : "덱리스트 제출";
  return { title: event ? `${event.name} ${label}` : label };
}

export default async function EventPage({ params }: PageProps<"/e/[slug]">) {
  const { slug } = await params;
  const lang = await getLang();
  const [event, cards] = await Promise.all([getEvent(slug, lang), getCatalog(lang)]);
  if (!event) notFound();
  return <DeckBuilder cards={cards} event={event} />;
}
