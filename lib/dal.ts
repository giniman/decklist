import "server-only";
import { cache } from "react";
import type { DeckEvent } from "@/lib/event";
import type { Lang } from "@/lib/i18n";
import TEXT_EN from "@/lib/text-en.json";
import { normDomain, type Card } from "@/lib/types";

export const mariaDb = () => import("@/lib/maria-db");
export async function rpc(name: string, args: Record<string, unknown>) { return (await mariaDb()).localRpc(name, args); }

export const getCatalog = cache(async (lang: Lang = "ko"): Promise<Card[]> => {
  const { cardRows } = await mariaDb();
  const rows = await cardRows();
  const cards = rows.map((c) => ({
    id: c.id, no: c.no, set: c.set_code, name: c.name_ko, nameEn: c.name_en, rarity: c.rarity, type: c.type,
    supertype: c.supertype, domains: (typeof c.domains === "string" ? JSON.parse(c.domains) : c.domains ?? []).map(normDomain),
    energy: c.energy, power: c.power, might: c.might,
    tags: (typeof c.tags === "string" ? JSON.parse(c.tags) : c.tags ?? []) as string[], text: c.text_ko,
    banned: !!c.banned, groupId: c.group_id, sort: c.sort, prices: {},
  } as Card));
  if (lang === "ko") return cards;
  const en = TEXT_EN as Record<string, string>;
  return cards.map((c) => ({ ...c, name: c.nameEn || c.name, nameEn: c.name, text: en[c.id] ?? c.text }));
});

type EventRow = { slug: string; name: string; name_en: string | null; organizer?: string | null; deadline: string | null; is_open: boolean; allow_unlisted?: boolean };
const toEvent = (r: EventRow, lang: Lang = "ko"): DeckEvent => ({ slug: r.slug, name: lang === "en" && r.name_en ? r.name_en : r.name, nameKo: r.name, nameEn: r.name_en, organizer: r.organizer ?? null,
  deadline: r.deadline, isOpen: r.is_open, accepting: r.is_open && (!r.deadline || Date.parse(r.deadline) > Date.now()), allowUnlisted: !!r.allow_unlisted });
export async function getEvent(slug: string, lang: Lang = "ko"): Promise<DeckEvent | null> {
  const e = await (await mariaDb()).getEvent(slug); return e ? toEvent(e, lang) : null;
}
export async function getOpenEvents(lang: Lang = "ko"): Promise<DeckEvent[]> {
  return (await (await mariaDb()).listEvents()).filter((e) => e.is_open).map((e) => toEvent(e, lang)).filter((e) => e.accepting);
}
export async function listEvents(): Promise<{ slug: string; name: string }[]> {
  return (await (await mariaDb()).listEvents()).map((e) => ({ slug: e.slug, name: e.name }));
}
