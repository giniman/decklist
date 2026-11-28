/** 덱리스트를 받는 대회(제출 창구) */
export type DeckEvent = { slug: string; name: string; nameKo?: string; nameEn?: string | null; organizer?: string | null; deadline: string | null; isOpen: boolean; accepting: boolean; allowUnlisted?: boolean };

export const formatDeadline = (iso: string, lang = "ko") =>
  new Date(iso).toLocaleString(lang === "en" ? "en-US" : "ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }) + (lang === "en" ? " KST" : "");
