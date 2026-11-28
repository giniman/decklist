// 덱 구성 규칙 (핵심 규칙 103 + 토너먼트 룰 601.1, 1대1 구성전) — 순수 함수만. 용어는 공식 한국어 규칙집을 따른다.
import RA_NAMES from "@/lib/riftatlas-names.json";
import { translator, type Lang } from "@/lib/i18n";
import { ownedKey, type Card, type Deck, type Owned, type Zone } from "@/lib/types";

// 핵심 규칙 103.2 는 "주 덱 40장 이상"이지만 대회(토너먼트 룰 601.1)는 정확히 40장(선발 챔피언 포함) · 사이드보드 10장 이하 → 대회 규격으로 검사
export const RULES = { main: 40, runes: 12, battlefields: 3, copies: 3, signatures: 3, side: 10 } as const;

/** champName: 전설 id → 그 챔피언의 한국어 이름(같은 챔피언 유닛 이름의 쉼표 앞, 예: "징크스, 폭파광" → 징크스) */
export type Catalog = { cards: Card[]; byId: Map<string, Card>; groups: Map<string, Card[]>; pool: Card[]; champName: Map<string, string> };

export function buildCatalog(cards: Card[]): Catalog {
  const byId = new Map(cards.map((c) => [c.id, c]));
  const groups = new Map<string, Card[]>();
  for (const c of cards) groups.set(c.groupId, [...(groups.get(c.groupId) ?? []), c]);
  // 덱에 넣는 단위는 같은 이름 묶음의 대표 카드. 토큰은 덱에 넣지 않습니다.
  const pool = cards.filter((c) => c.groupId === c.id && c.supertype !== "토큰" && c.type !== "토큰" && c.type);
  const champName = new Map<string, string>();
  for (const l of cards) {
    if (l.type !== "전설") continue;
    const unit = cards.find((c) => c.type === "유닛" && c.supertype === "챔피언" && c.tags.some((t) => l.tags.includes(t)));
    if (unit) champName.set(l.id, unit.name.split(",")[0].trim());
  }
  return { cards, byId, groups, pool, champName };
}

export const sum = (z: Zone) => Object.values(z).reduce((a, b) => a + b, 0);
export const ownedOf = (owned: Owned, c: Card) => (owned[ownedKey(c.id, "N")] ?? 0) + (owned[ownedKey(c.id, "F")] ?? 0);
export const ownedOfGroup = (owned: Owned, cat: Catalog, groupId: string) =>
  (cat.groups.get(groupId) ?? []).reduce((n, c) => n + ownedOf(owned, c), 0);

/** 같은 이름 카드의 덱 내 총 매수 (선발 챔피언 포함) */
export const copiesOf = (d: Deck, id: string) => (d.main[id] ?? 0) + (d.side[id] ?? 0) + (d.championId === id ? 1 : 0);
export const mainCount = (d: Deck) => sum(d.main) + (d.championId ? 1 : 0);

export const isLegalFor = (c: Card, legend: Card | undefined) =>
  !legend || c.type === "전설" || c.type === "전장" || c.domains.every((x) => x === "무색" || legend.domains.includes(x));
export const sharesTag = (c: Card | undefined, legend: Card | undefined) =>
  !!c && !!legend && c.tags.some((t) => legend.tags.includes(t));

/** 가장 싼 인쇄본 기준 시세 (롤다 우선, 없으면 킨들) */
export function cheapest(cat: Catalog, groupId: string): number | null {
  const v = (cat.groups.get(groupId) ?? []).flatMap((c) => Object.values(c.prices)).map((p) => p?.rolling ?? p?.kindle ?? null)
    .filter((x): x is number => x != null);
  return v.length ? Math.min(...v) : null;
}

/** 주 덱의 챔피언 유닛 1장을 선발 챔피언으로 옮깁니다(이미 선발이 있으면 그 카드는 주 덱으로). 첫 게임의 선발 챔피언은 제출 때 정한 것으로 고정. */
export function chooseChampion(d: Deck, id: string): Deck {
  if (!d.main[id]) return d;
  const main = { ...d.main, [id]: d.main[id] - 1 };
  if (!main[id]) delete main[id];
  if (d.championId) main[d.championId] = (main[d.championId] ?? 0) + 1;
  return { ...d, championId: id, main };
}

/** 카드를 눌렀을 때의 덱 변화. 바뀐 게 없으면 같은 객체를 돌려줍니다. */
export function addCard(d: Deck, c: Card, cat: Catalog, toSide: boolean): Deck {
  const legend = d.legendId ? cat.byId.get(d.legendId) : undefined;
  if (c.type === "전설") {
    const legendId = d.legendId === c.id ? null : c.id;
    const next = legendId ? cat.byId.get(legendId) : undefined;
    const keepChampion = d.championId && sharesTag(cat.byId.get(d.championId), next);
    return { ...d, legendId, championId: keepChampion ? d.championId : null };
  }
  if (c.type === "전장") {
    if (d.battlefields.includes(c.id)) return { ...d, battlefields: d.battlefields.filter((x) => x !== c.id) };
    return d.battlefields.length < RULES.battlefields ? { ...d, battlefields: [...d.battlefields, c.id] } : d;
  }
  if (c.type === "룬") return sum(d.runes) < RULES.runes ? { ...d, runes: { ...d.runes, [c.id]: (d.runes[c.id] ?? 0) + 1 } } : d;
  if (copiesOf(d, c.id) >= RULES.copies) return d;
  if (toSide) return sum(d.side) < RULES.side ? { ...d, side: { ...d.side, [c.id]: (d.side[c.id] ?? 0) + 1 } } : d;
  // 전설과 같은 챔피언 유닛을 처음 넣으면 선발 챔피언으로
  if (!d.championId && c.supertype === "챔피언" && sharesTag(c, legend)) return { ...d, championId: c.id };
  return { ...d, main: { ...d.main, [c.id]: (d.main[c.id] ?? 0) + 1 } };
}

export function bump(d: Deck, zone: "main" | "runes" | "side", id: string, delta: number): Deck {
  if (delta > 0) {
    if (zone === "runes" ? sum(d.runes) >= RULES.runes : copiesOf(d, id) >= RULES.copies) return d;
    if (zone === "side" && sum(d.side) >= RULES.side) return d;
  }
  const z = { ...d[zone] };
  const n = (z[id] ?? 0) + delta;
  if (n > 0) z[id] = n; else delete z[id];
  return { ...d, [zone]: z };
}

export type Check = { ok: boolean; text: string; severe?: boolean };

export function checkDeck(d: Deck, cat: Catalog, lang: Lang = "ko"): Check[] {
  const { t } = translator(lang);
  const get = (id: string) => cat.byId.get(id);
  const legend = d.legendId ? get(d.legendId) : undefined;
  const champion = d.championId ? get(d.championId) : undefined;
  const spells = [...Object.keys(d.main), ...Object.keys(d.side), ...(d.championId ? [d.championId] : [])];
  const names = (ids: string[]) => ids.map((id) => get(id)?.name ?? id).join(", ");
  const out: Check[] = [
    { ok: !!legend, text: t("전설 1장", "1 Legend") },
    { ok: !!champion && sharesTag(champion, legend), text: champion && !sharesTag(champion, legend)
      ? t("선발 챔피언이 전설과 다른 챔피언입니다", "Your Chosen Champion doesn't match your Legend")
      : t("선발 챔피언 1장 (전설과 같은 챔피언)", "1 Chosen Champion (same champion as your Legend)") },
    { ok: mainCount(d) === RULES.main, text: t(`주 덱 정확히 ${RULES.main}장 · 선발 챔피언 포함 (현재 ${mainCount(d)})`, `Main deck exactly ${RULES.main} cards incl. Chosen Champion (now ${mainCount(d)})`) },
    { ok: sum(d.runes) === RULES.runes, text: t(`룬 덱 정확히 ${RULES.runes}장 (현재 ${sum(d.runes)})`, `Rune deck exactly ${RULES.runes} cards (now ${sum(d.runes)})`) },
    { ok: d.battlefields.length === RULES.battlefields, text: t(`서로 다른 전장 ${RULES.battlefields}장 (현재 ${d.battlefields.length})`, `${RULES.battlefields} different Battlefields (now ${d.battlefields.length})`) },
  ];
  const offDomain = [...new Set([...spells, ...Object.keys(d.runes)])].filter((id) => { const c = get(id); return c && !isLegalFor(c, legend); });
  if (legend && offDomain.length) out.push({ ok: false, severe: true, text: t("전설 영역 밖: ", "Outside your Legend's domains: ") + names(offDomain) });
  const sigs = [...new Set(spells)].filter((id) => get(id)?.supertype === "시그니처");
  const sigCount = sigs.reduce((n, id) => n + copiesOf(d, id), 0);
  if (sigCount > RULES.signatures) out.push({ ok: false, severe: true, text: t(`시그니처 카드는 ${RULES.signatures}장까지 (현재 ${sigCount})`, `Up to ${RULES.signatures} Signature cards (now ${sigCount})`) });
  const wrongSig = sigs.filter((id) => !sharesTag(get(id), legend));
  if (wrongSig.length) out.push({ ok: false, severe: true, text: t("전설과 다른 챔피언의 시그니처: ", "Signature of another champion: ") + names(wrongSig) });
  const banned = [...new Set([...spells, ...d.battlefields, ...(d.legendId ? [d.legendId] : [])])].filter((id) => get(id)?.banned);
  if (banned.length) out.push({ ok: false, severe: true, text: t("스탠다드 밴 카드: ", "Banned in Standard: ") + names(banned) });
  return out;
}

/** 덱에 필요한 매수 대비 보유가 모자란 카드 */
export function missing(d: Deck, owned: Owned, cat: Catalog) {
  const want = new Map<string, number>();
  const add = (id: string | null, n: number) => { if (id && cat.byId.has(id)) want.set(id, (want.get(id) ?? 0) + n); };
  add(d.legendId, 1); add(d.championId, 1); d.battlefields.forEach((id) => add(id, 1));
  for (const z of [d.main, d.runes, d.side]) for (const [id, n] of Object.entries(z)) add(id, n);
  return [...want].map(([id, n]) => ({ card: cat.byId.get(id)!, lack: n - ownedOfGroup(owned, cat, id), price: cheapest(cat, id) }))
    .filter((x) => x.lack > 0);
}

export function energyCurve(d: Deck, cat: Catalog): number[] {
  const curve = Array<number>(8).fill(0);
  const entries: [string, number][] = [...Object.entries(d.main), ...(d.championId ? [[d.championId, 1] as [string, number]] : [])];
  for (const [id, n] of entries) { const e = cat.byId.get(id)?.energy; if (e != null) curve[Math.min(7, e)] += n; }
  return curve;
}

export function exportText(d: Deck, cat: Catalog): string {
  const line = (id: string, n: number) => { const c = cat.byId.get(id); return c ? `${n} ${c.name} (${c.no})` : ""; };
  const zone = (z: Zone) => Object.entries(z).sort((a, b) => (cat.byId.get(a[0])?.sort ?? 0) - (cat.byId.get(b[0])?.sort ?? 0)).map(([id, n]) => line(id, n));
  const section = (title: string, lines: string[]) => (lines.length ? `${title}:\n${lines.join("\n")}\n` : "");
  return [
    section("전설", d.legendId ? [line(d.legendId, 1)] : []), section("선발 챔피언", d.championId ? [line(d.championId, 1)] : []),
    section("주 덱", zone(d.main)), section("전장", d.battlefields.map((id) => line(id, 1))), section("룬", zone(d.runes)), section("사이드보드", zone(d.side)),
  ].filter(Boolean).join("\n");
}

/** 온라인 시뮬레이터(play.riftatlas.com)의 "Import Deck" 에 그대로 붙여 넣는 영문 리스트.
 *  전설·시그니처 등 35종은 그쪽 표기가 달라 카드번호로 맞춘 이름표(riftatlas-names.json)를 씁니다. */
export function exportSim(d: Deck, cat: Catalog): string {
  const names = RA_NAMES as Record<string, string>;
  const line = (id: string, n: number) => { const c = cat.byId.get(id); return c ? `${n} ${names[c.id] ?? c.nameEn}` : ""; };
  const zone = (z: Zone) => Object.entries(z).sort((a, b) => (cat.byId.get(a[0])?.sort ?? 0) - (cat.byId.get(b[0])?.sort ?? 0)).map(([id, n]) => line(id, n));
  const section = (title: string, lines: string[]) => (lines.length ? `${title}:\n${lines.join("\n")}\n` : "");
  return [
    section("Legend", d.legendId ? [line(d.legendId, 1)] : []), section("Champion", d.championId ? [line(d.championId, 1)] : []),
    section("MainDeck", zone(d.main)), section("Battlefields", d.battlefields.map((id) => line(id, 1))), section("Runes", zone(d.runes)), section("Sideboard", zone(d.side)),
  ].filter(Boolean).join("\n");
}

/** 나로 리프트 게임(로컬 시뮬레이터)에 붙여 넣는 JSON. 카드 id 가 두 프로젝트에서 같다. 주 덱에는 선발 챔피언 1장을 포함해 적는다 */
export function exportGame(d: Deck): string {
  const main = { ...d.main };
  if (d.championId) main[d.championId] = (main[d.championId] ?? 0) + 1;
  return JSON.stringify({ format: "naro-rift-deck/1", name: d.name, legend: d.legendId, champion: d.championId, main, runes: d.runes, battlefields: d.battlefields });
}

/* ───────── 덱 리스트 가져오기 ───────── */
type Section = "legend" | "champion" | "main" | "battlefields" | "runes" | "side";
const SECTION_HEADS: [RegExp, Section][] = [
  [/^(legend|전설|레전드)/i, "legend"], [/^(chosen\s*)?champion|^(선발|선택)\s*챔피언|^챔피언/i, "champion"], [/^main\s*deck|^주\s*덱|^메인/i, "main"],   // 예전 표기(레전드·선택 챔피언·메인 덱)도 읽는다
  [/^battlefields?|^전장/i, "battlefields"], [/^runes?(\s*deck)?\s*(:|\(|$)|^룬\s*(덱)?\s*(:|\(|$)/i, "runes"], [/^side\s*board|^사이드/i, "side"],
];
const normName = (s: string) => s.toLowerCase().replace(/[^0-9a-z가-힣]/g, "");

export type ImportResult = { parts: Pick<Deck, "legendId" | "championId" | "battlefields" | "main" | "runes" | "side">; errors: string[]; notes: string[]; total: number };

/** 이 앱·riftatlas·다른 사이트에서 복사한 덱 리스트를 읽습니다. 이름은 한글/영문/시뮬레이터 표기, 또는 괄호 안 카드번호로 찾습니다. */
export function importText(text: string, cat: Catalog, lang: Lang = "ko"): ImportResult {
  const { t } = translator(lang);
  const ra = RA_NAMES as Record<string, string>;
  const byName = new Map<string, Card>(), byNo = new Map<string, Card>();
  for (const c of cat.cards) {
    const rep = cat.byId.get(c.groupId) ?? c;
    byNo.set(c.no.toLowerCase(), rep);
    for (const n of [c.name, c.nameEn, ra[c.id]]) if (n && !byName.has(normName(n))) byName.set(normName(n), rep);
  }
  const parts: ImportResult["parts"] = { legendId: null, championId: null, battlefields: [], main: {}, runes: {}, side: {} };
  const errors: string[] = [], notes: string[] = [];
  let section: Section | null = null, sawChampionHead = false;
  const put = (z: Zone, id: string, n: number) => { z[id] = (z[id] ?? 0) + n; };

  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith("//")) return;
    const head = /^\d/.test(line) ? undefined : SECTION_HEADS.find(([re]) => re.test(line));
    if (head) { section = head[1]; if (section === "champion") sawChampionHead = true; return; }
    const m = /^(\d+)\s*[x×]?\s+(.+?)(?:\s*[([]\s*([a-z]{2,4}-\d{1,3}[a-z*]?)\s*[)\]])?$/i.exec(line) ?? /^()(.+?)(?:\s*[([]\s*([a-z]{2,4}-\d{1,3}[a-z*]?)\s*[)\]])?$/i.exec(line);
    if (!m) return;
    const n = Math.max(1, Number(m[1]) || 1), card = (m[3] && byNo.get(m[3].toLowerCase())) || byName.get(normName(m[2]));
    if (!card) { errors.push(t(`${i + 1}번째 줄: "${m[2]}" 카드를 찾지 못했습니다`, `Line ${i + 1}: card "${m[2]}" not found`)); return; }
    if (card.type === "토큰" || card.supertype === "토큰") { notes.push(t(`${card.name}: 토큰은 덱에 넣지 않아 건너뜁니다`, `${card.name}: tokens are not part of a deck — skipped`)); return; }
    // 구역 표기가 없거나 종류와 안 맞으면 카드 종류를 따릅니다
    const zone: Section = card.type === "전설" ? "legend" : card.type === "전장" ? "battlefields" : card.type === "룬" ? "runes"
      : section === "champion" || section === "side" ? section : "main";
    if (zone === "legend") parts.legendId = card.id;
    else if (zone === "battlefields") { if (!parts.battlefields.includes(card.id)) parts.battlefields.push(card.id); }
    else if (zone === "runes") put(parts.runes, card.id, n);
    else if (zone === "side") put(parts.side, card.id, n);
    else if (zone === "champion" && !parts.championId) { parts.championId = card.id; if (n > 1) put(parts.main, card.id, n - 1); }
    else put(parts.main, card.id, n);
  });

  // 선발 챔피언 구역이 없는 리스트: 주 덱이 40장이면 전설과 같은 챔피언 유닛 1장을 선발 챔피언으로 뺍니다
  const legend = parts.legendId ? cat.byId.get(parts.legendId) : undefined;
  if (!parts.championId && !sawChampionHead && legend && sum(parts.main) === RULES.main) {
    const id = Object.keys(parts.main).find((x) => cat.byId.get(x)?.supertype === "챔피언" && sharesTag(cat.byId.get(x), legend));
    if (id) {
      parts.championId = id; if (--parts.main[id] === 0) delete parts.main[id];
      notes.push(t(`선발 챔피언 구역이 없어 ${cat.byId.get(id)!.name} 1장을 선발 챔피언으로 뺐습니다`, `No Champion section — set one ${cat.byId.get(id)!.name} as your Chosen Champion`));
    }
  }
  if (parts.battlefields.length > RULES.battlefields) notes.push(t(`전장이 ${parts.battlefields.length}장입니다 (규격은 ${RULES.battlefields}장)`, `${parts.battlefields.length} Battlefields (the format needs ${RULES.battlefields})`));
  const total = (parts.legendId ? 1 : 0) + (parts.championId ? 1 : 0) + parts.battlefields.length + sum(parts.main) + sum(parts.runes) + sum(parts.side);
  return { parts, errors, notes, total };
}

/* ───────── 덱 통계 ───────── */
/** 덱 N장 중 해당 카드가 hits장일 때, draws장을 뽑아 1장 이상 잡을 확률 */
export function drawChance(deckSize: number, hits: number, draws: number): number {
  if (hits <= 0 || deckSize <= 0) return 0;
  let miss = 1;
  for (let i = 0; i < Math.min(draws, deckSize); i++) miss *= Math.max(0, deckSize - hits - i) / (deckSize - i);
  return 1 - miss;
}

export function deckStats(d: Deck, cat: Catalog) {
  const entries: [Card, number][] = [...Object.entries(d.main), ...(d.championId ? [[d.championId, 1] as [string, number]] : [])]
    .flatMap(([id, n]) => { const c = cat.byId.get(id); return c ? [[c, n] as [Card, number]] : []; });
  const types: Record<string, number> = {}, domains: Record<string, number> = {};
  let energy = 0, costed = 0, powered = 0;
  for (const [c, n] of entries) {
    types[c.type] = (types[c.type] ?? 0) + n;
    for (const x of c.domains) domains[x] = (domains[x] ?? 0) + n;
    if (c.energy != null) { energy += c.energy * n; costed += n; }
    if (c.power) powered += n;
  }
  // 시작 핸드는 선발 챔피언을 뺀 주 덱에서 뽑습니다
  const library = sum(d.main), cheap = Object.entries(d.main).reduce((s, [id, n]) => s + ((cat.byId.get(id)?.energy ?? 99) <= 2 ? n : 0), 0);
  const all: [string, number][] = [...Object.entries(d.main), ...Object.entries(d.runes), ...Object.entries(d.side), ...d.battlefields.map((id) => [id, 1] as [string, number]),
    ...(d.legendId ? [[d.legendId, 1] as [string, number]] : []), ...(d.championId ? [[d.championId, 1] as [string, number]] : [])];
  let price = 0, unpriced = 0;
  for (const [id, n] of all) { const p = cheapest(cat, id); if (p == null) unpriced += n; else price += p * n; }
  return { types, domains, avgEnergy: costed ? energy / costed : null, powered, library, cheap, price, unpriced,
    cheapInHand: drawChance(library, cheap, 4), cheapByTurn3: drawChance(library, cheap, 7) };
}

export function sampleHand(d: Deck, size = 4): string[] {
  const bag = Object.entries(d.main).flatMap(([id, n]) => Array<string>(n).fill(id));
  for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
  return bag.slice(0, size);
}

export const won = (n: number | null | undefined) => (n == null ? "—" : "₩" + Math.round(n).toLocaleString("ko-KR"));
