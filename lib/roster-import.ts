/** 관리 화면의 "명단 붙여넣기": 엑셀·구글 시트에서 복사한 줄(탭 구분) 또는 CSV(쉼표 구분)를 읽습니다.
 *  열 순서: 명단 ID · 이름 · Riot ID · 태그(# 제외) · 휴대폰 뒤 4자리 · 유형.  첫 줄이 머리글이면 건너뜁니다. */
export type RosterInput = { no: number; name: string; riotId: string | null; tag: string | null; phone4: string; kind: string | null };

/** 공백을 모두 빼고 소문자로 비교합니다. */
export const normName = (t: string) => t.replace(/\s+/g, "").toLowerCase();

export function parseRoster(text: string): { rows: RosterInput[]; errors: string[] } {
  const rows: RosterInput[] = [], errors: string[] = [];
  const seenNo = new Map<number, number>(), seenWho = new Map<string, number>();
  let first = true;
  text.split(/\r?\n/).forEach((raw, k) => {
    if (!raw.trim()) return;
    const c = raw.split(raw.includes("\t") ? "\t" : ",").map((x) => x.trim().replace(/^"(.*)"$/, "$1").trim());
    const head = first && !/^\d+$/.test(c[0] ?? "");
    first = false;
    if (head) return;   // 머리글
    const at = `${k + 1}번째 줄`, bad = (m: string) => { errors.push(`${at}: ${m}`); };
    const no = /^\d+$/.test(c[0] ?? "") ? Number(c[0]) : 0;
    const legacyColumns = c.length === 5;
    const name = c[1] ?? "", riotId = c[2] || null;
    const tag = legacyColumns ? null : (c[3] ?? "").replace(/^#/, "") || null;
    const digits = (c[legacyColumns ? 3 : 4] ?? "").replace(/\D/g, ""), kind = c[legacyColumns ? 4 : 5] || null;
    if (no < 1 || no > 99999) return bad("명단 ID(첫 칸)는 1 이상의 숫자여야 합니다");
    if (!name || name.length > 60) return bad("이름(둘째 칸)이 비었거나 60자를 넘습니다");
    if (riotId && riotId.length > 80) return bad("Riot ID 가 80자를 넘습니다");
    if (tag && tag.length > 80) return bad("태그가 80자를 넘습니다");
    if (!digits) return bad("휴대폰 뒤 4자리 열이 비었습니다");
    if (kind && kind.length > 30) return bad("유형이 30자를 넘습니다");
    // 전체 번호를 붙였으면 뒤 4자리만, 엑셀이 앞의 0을 지웠으면(123) 다시 채움(0123)
    const phone4 = digits.length > 4 ? digits.slice(-4) : digits.padStart(4, "0");
    if (seenNo.has(no)) return bad(`명단 ID ${no} 이(가) ${seenNo.get(no)}번째 줄과 겹칩니다`);
    const who = normName(name) + "/" + phone4;
    if (seenWho.has(who)) return bad(`이름과 뒤 4자리가 ${seenWho.get(who)}번째 줄과 둘 다 같습니다(한 명만 제출할 수 있게 됨) — 이름 뒤에 구분 글자를 붙여 주세요`);
    seenNo.set(no, k + 1); seenWho.set(who, k + 1);
    rows.push({ no, name, riotId, tag, phone4, kind });
  });
  if (!rows.length && !errors.length) errors.push("읽을 줄이 없습니다. 명단 ID · 이름 · Riot ID · 태그(# 제외) · 휴대폰 뒤 4자리 · 유형 순서로 붙여 넣어 주세요.");
  return { rows, errors };
}
