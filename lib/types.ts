export type Finish = "N" | "F";

export type Price = { rolling: number | null; kindle: number | null; tcgplayer: number | null; cardmarket: number | null };

/** 1달러 = usd 원, 1유로 = eur 원. date 는 출처가 밝힌 기준일(YYYY-MM-DD) */
export type Fx = { usd: number; eur: number | null; date: string; source: string };

export type Card = {
  id: string;
  no: string;
  set: string;
  name: string;
  nameEn: string;
  rarity: string;
  type: string;
  supertype: string;
  domains: string[];
  energy: number | null;
  power: number | null;
  might: number | null;
  tags: string[];
  text: string;
  banned: boolean;
  groupId: string;
  sort: number;
  prices: Partial<Record<Finish, Price>>;
};

/** "ogn-001:N" → 장수 (1장 이상만) */
export type Owned = Record<string, number>;
/** "ogn-001:N" → 희망판매가(원, 1장 기준) */
export type Wants = Record<string, number>;

/** 판매리스트 번호 */
export const SALE_LISTS = [1, 2, 3] as const;
export type SaleListNo = (typeof SALE_LISTS)[number];
/** 판매리스트 한 개: "ogn-001:N" → 팔 장수 / 판매가(원, 1장 기준) */
export type SaleList = { qty: Owned; price: Wants };

/** 판매 완료 기록 한 줄. batchId 가 같으면 한 번에 판매 완료한 묶음 */
export type SoldItem = { id: number; batchId: string; listNo: number | null; cardId: string; finish: Finish; qty: number; price: number | null; soldAt: string };

export type Zone = Record<string, number>;

export type Deck = {
  id: string;
  name: string;
  legendId: string | null;
  championId: string | null;
  battlefields: string[];
  main: Zone;
  runes: Zone;
  side: Zone;
  updatedAt: string;
};

/** 영역 이름은 공식 한국어 표기(평정·신체). DB·예전 시트에 남아 있을 수 있는 예전 표기(평온·육체)는 읽을 때 바꿉니다. */
const OLD_DOMAIN: Record<string, string> = { 평온: "평정", 육체: "신체" };
export const normDomain = (d: string) => OLD_DOMAIN[d] ?? d;

export const DOMAINS = ["분노", "평정", "정신", "신체", "혼돈", "질서", "무색"] as const;
export const RARITIES = ["커먼", "언커먼", "레어", "에픽", "쇼케이스"] as const;
/** 레어도 선택 칸의 묶음 값: 커먼·언커먼을 같이 봅니다 */
export const COMMON_UNCOMMON = "커먼+언커먼";
export const rarityMatch = (filter: string, rarity: string) =>
  !filter || (filter === COMMON_UNCOMMON ? rarity === "커먼" || rarity === "언커먼" : rarity === filter);
export const TYPES = ["유닛", "주문", "도구", "전장", "전설", "룬"] as const;

export const ownedKey = (cardId: string, finish: Finish) => `${cardId}:${finish}`;
