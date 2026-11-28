/** 참가자 화면의 한국어 / 영어. 카드 이름·효과는 영어일 때 서버가 공식 영문으로 바꿔 넘깁니다(lib/dal getCatalog).
 *  영역·종류·레어도 값은 데이터 키로 한국어 그대로 쓰고 화면에 보일 때만 바꿉니다. 관리 화면·시트·덱리스트 텍스트는 한국어 기준. */
export type Lang = "ko" | "en";
export const LANG_COOKIE = "lang";

const DOMAIN_EN: Record<string, string> = { 분노: "Fury", 평정: "Calm", 정신: "Mind", 신체: "Body", 혼돈: "Chaos", 질서: "Order", 무색: "Colorless" };
const TYPE_EN: Record<string, string> = {
  유닛: "Unit", 주문: "Spell", 도구: "Gear", 전장: "Battlefield", 전설: "Legend", 룬: "Rune", 토큰: "Token", 챔피언: "Champion", 시그니처: "Signature", 기본: "Basic",
};
const RARITY_EN: Record<string, string> = { 커먼: "Common", 언커먼: "Uncommon", 레어: "Rare", 에픽: "Epic", 쇼케이스: "Showcase" };

export function translator(lang: Lang) {
  const en = lang === "en";
  return {
    lang,
    /** 문구 한 쌍에서 지금 언어 쪽 */
    t: (ko: string, english: string) => (en ? english : ko),
    dom: (d: string) => (en ? DOMAIN_EN[d] ?? d : d),
    typ: (x: string) => (en ? TYPE_EN[x] ?? x : x),
    rar: (x: string) => (en ? RARITY_EN[x] ?? x : x),
  };
}
export type Translator = ReturnType<typeof translator>;

/** Accept-Language 헤더 → 한국어가 가장 먼저면 ko, 아니면 en */
export function langFromHeader(h: string | null): Lang {
  const first = (h ?? "").split(",")[0]?.trim().toLowerCase() ?? "";
  return !first || first.startsWith("ko") ? "ko" : "en";
}
