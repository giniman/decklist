import type { Deck } from "@/lib/types";

/** 대회 당일 현장 제출 코드(마감 뒤 제출용, 참가자 한 명에게 묶임): 6자리, 헷갈리는 글자(0 O 1 I) 없음.
 *  DB 0010_deck_onsite_invites.sql 의 check 와 같은 규칙 */
export const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** 주소·입력에서 코드만 꺼냄(소문자·앞뒤 글자 섞여도). 없으면 "" */
export const cleanCode = (v: unknown) => (typeof v === "string" ? /[A-HJ-NP-Z2-9]{6}/.exec(v.toUpperCase())?.[0] ?? "" : "");

export const onsitePath = (slug: string, code?: string) => `/e/${slug}/onsite${code ? `?code=${code}` : ""}`;

/** 관리 화면의 코드 한 줄 */
export type InviteRow = { code: string; createdAt: string; expiresAt: string; revoked: boolean; usedCount: number; usedAt: string | null };

/** 현장 제출 화면이 코드로 받아 오는 참가자 정보와 지금 제출된 덱 */
export type Invite = {
  no: number; name: string; riotId: string | null; kind: string | null; expiresAt: string;
  updatedAt: string | null; count: number | null; deck: Omit<Deck, "id" | "updatedAt"> | null;
};
