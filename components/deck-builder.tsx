"use client";

import "./deck-builder.css";
import Image from "next/image";
import { useDeferredValue, useEffect, useMemo, useState, type CSSProperties } from "react";
import { CardDialog } from "@/components/card-dialog";
import { DeckImportDialog } from "@/components/deck-import-dialog";
import { useLang } from "@/components/lang";
import { OnsitePanel, SubmitPanel } from "@/components/submit-panel";
import type { Who } from "@/app/actions";
import {
  RULES, addCard, buildCatalog, bump, checkDeck, chooseChampion, copiesOf, deckStats, energyCurve, isLegalFor, mainCount, sharesTag,
  sampleHand, sum, type Catalog,
} from "@/lib/deck";
import type { DeckEvent } from "@/lib/event";
import type { Invite } from "@/lib/invite";
import { DOMAINS, RARITIES, type Card, type Deck } from "@/lib/types";

const MAIN_TYPES = ["유닛", "주문", "도구"];
const DOMAIN_VAR: Record<string, string> = { 분노: "var(--fury)", 평정: "var(--calm)", 정신: "var(--mind)", 신체: "var(--body)", 혼돈: "var(--chaos)", 질서: "var(--order)", 무색: "var(--none)" };
const colorOf = (c: Card) => DOMAIN_VAR[c.domains[0]] ?? "var(--none)";
/** 두 번째 영역 색(영역이 하나면 첫 영역과 같음) — 덱 줄의 비용 육각형을 반씩 칠합니다 */
const colorOf2 = (c: Card) => DOMAIN_VAR[c.domains[1] ?? c.domains[0]] ?? "var(--none)";
const art = (id: string) => `/cards/${id}.webp`;
const vars = (o: Record<string, string | number>) => o as CSSProperties;
type ZoneKey = "main" | "runes" | "side";
type SortKey = "no" | "energy" | "name";
type Cat = "all" | "legend" | "main" | "bf" | "rune";
type Tab = "deck" | "stats" | "hand" | "submit";
const CATS: { key: Cat; ko: string; en: string; test: (c: Card) => boolean }[] = [
  { key: "all", ko: "전체", en: "All", test: () => true }, { key: "legend", ko: "전설", en: "Legends", test: (c) => c.type === "전설" },
  { key: "main", ko: "주 덱", en: "Main deck", test: (c) => MAIN_TYPES.includes(c.type) }, { key: "bf", ko: "전장", en: "Battlefields", test: (c) => c.type === "전장" },
  { key: "rune", ko: "룬", en: "Runes", test: (c) => c.type === "룬" },
];

function Sec({ title, children }: { title: string; children?: React.ReactNode }) {
  return <h3 className="dk-sec"><span className="dk-kicker">{title}</span><em>{children}</em></h3>;
}
const Count = ({ n, target, exact }: { n: number; target: number; exact?: boolean }) =>
  <span className={(exact ? n === target : n >= target) ? "text-good" : n > target ? "text-bad" : "text-warn"}>{n} / {target}</span>;
function Ring({ label, n, target, soft }: { label: string; n: number; target: number; soft?: boolean }) {
  const state = soft ? (n > target ? "is-over" : "is-ok") : n === target ? "is-ok" : n > target ? "is-over" : "";
  return <div className={`dk-ring ${state}`} style={vars({ "--p": Math.min(100, (n / target) * 100) })}><i>{n}<small className="text-[9px] font-semibold text-muted">/{target}</small></i><span>{label}</span></div>;
}

function Row({ card, qty, i = 0, onOpen, onMinus, onPlus, onRemove, onChoose }: {
  card: Card; qty?: number; i?: number; onOpen: () => void; onMinus?: () => void; onPlus?: () => void; onRemove?: () => void; onChoose?: () => void;
}) {
  const { t, dom } = useLang();
  return (
    <div className={`dk-row ${card.banned ? "is-banned" : ""}`} style={vars({ "--c": colorOf(card), "--c2": colorOf2(card), animationDelay: `${Math.min(i, 20) * 18}ms` })}>
      <span className="dk-row-art" style={{ backgroundImage: `url(${art(card.id)})` }} aria-hidden />
      <span className="dk-cost font-num" title={card.domains.map(dom).join(" · ")}>{card.energy ?? "★"}</span>
      <button type="button" onClick={onOpen} className="dk-row-name" title={card.name}>
        {card.name}
        {!!card.power && <small title={t("힘 비용", "Power cost")} className="text-gold">{t("힘", "P")}{card.power}</small>}
        {card.banned && <small className="dk-ban-tag">{t("밴", "BAN")}</small>}
      </button>
      {onChoose && <button type="button" onClick={onChoose} className="dk-choose" title={t("이 카드 1장을 선발 챔피언으로", "Make one copy your Chosen Champion")}>{t("선발", "Choose")}</button>}
      <span className="dk-qty">
        {onRemove ? <button type="button" aria-label={t(`${card.name} 빼기`, `Remove ${card.name}`)} onClick={onRemove}>✕</button> : <>
          <button type="button" aria-label={t(`${card.name} 한 장 빼기`, `Remove one ${card.name}`)} onClick={onMinus}>−</button>
          <output>{qty}</output>
          <button type="button" aria-label={t(`${card.name} 한 장 더하기`, `Add one ${card.name}`)} onClick={onPlus}>+</button>
        </>}
      </span>
    </div>
  );
}

function ZoneRows({ deck, zone, cat, grouped, onOpen, onBump, onChoose }: {
  deck: Deck; zone: ZoneKey; cat: Catalog; grouped?: boolean; onOpen: (id: string) => void; onBump: (zone: ZoneKey, id: string, d: number) => void;
  /** 주 덱의 전설 챔피언 유닛 줄에 "선발" 버튼(선발 챔피언이 비었을 때) */ onChoose?: (id: string) => void;
}) {
  const legend = deck.legendId ? cat.byId.get(deck.legendId) : undefined;
  const choosable = (c: Card) => !!onChoose && !deck.championId && c.supertype === "챔피언" && sharesTag(c, legend);
  const { t, typ } = useLang();
  const ids = Object.keys(deck[zone]).filter((id) => cat.byId.has(id))
    .sort((a, b) => (cat.byId.get(a)!.energy ?? 99) - (cat.byId.get(b)!.energy ?? 99) || cat.byId.get(a)!.sort - cat.byId.get(b)!.sort);
  if (!ids.length) return <div className="dk-slot">{t("카드 풀에서 카드를 눌러 넣으세요.", "Click cards in the pool to add them.")}</div>;
  const rows = (list: string[]) => list.map((id, i) => (
    <Row key={id} i={i} card={cat.byId.get(id)!} qty={deck[zone][id]}
      onOpen={() => onOpen(id)} onMinus={() => onBump(zone, id, -1)} onPlus={() => onBump(zone, id, 1)}
      onChoose={choosable(cat.byId.get(id)!) ? () => onChoose!(id) : undefined} />
  ));
  if (!grouped) return rows(ids);
  const types = [...MAIN_TYPES, ...new Set(ids.map((id) => cat.byId.get(id)!.type).filter((t) => !MAIN_TYPES.includes(t)))];
  return types.map((tp) => {
    const list = ids.filter((id) => cat.byId.get(id)!.type === tp);
    return list.length ? (
      <div key={tp} className="mb-2">
        <p className="mb-1 flex justify-between text-[11.5px] font-bold text-muted">{typ(tp)}<span className="font-num text-ink">{list.reduce((s, id) => s + deck[zone][id], 0)}</span></p>
        {rows(list)}
      </div>
    ) : null;
  });
}

function SingleRow({ id, cat, empty, onOpen, onRemove }: {
  id: string | null; cat: Catalog; empty?: React.ReactNode; onOpen: (id: string) => void; onRemove: () => void;
}) {
  const c = id ? cat.byId.get(id) : undefined;
  return c ? <Row card={c} onOpen={() => onOpen(c.id)} onRemove={onRemove} /> : <div className="dk-slot">{empty}</div>;
}

function Meter({ parts }: { parts: { key: string; n: number; color: string }[] }) {
  const total = parts.reduce((s, p) => s + p.n, 0);
  return <div className="dk-meter">{total > 0 && parts.filter((p) => p.n).map((p) => <i key={p.key} title={`${p.key} ${p.n}`} style={vars({ "--c": p.color, width: `${(p.n / total) * 100}%` })} />)}</div>;
}
const TYPE_COLOR: Record<string, string> = { 유닛: "var(--accent)", 주문: "var(--chaos)", 도구: "var(--gold)" };
const pct = (x: number) => `${Math.round(x * 100)}%`;

const EMPTY: Deck = { id: "draft", name: "", legendId: null, championId: null, battlefields: [], main: {}, runes: {}, side: {}, updatedAt: "" };
const draftKey = (slug: string) => `naro-decklist:draft:${slug}`;
const WHO_KEY = "naro-decklist:who";

/** onsite = 대회 당일 현장 제출 화면(/e/<대회>/onsite): 관리자가 만든 코드로 내고, 작성 중인 덱은 코드마다 따로 저장(운영진 기기에서 여러 명 받을 때 섞이지 않게) */
export function DeckBuilder({ cards, event, onsite }: { cards: Card[]; event: DeckEvent; onsite?: { code: string; invite: Invite | null; invalid: boolean } }) {
  const cat = useMemo(() => buildCatalog(cards), [cards]);
  const { lang, t, dom, typ, rar } = useLang();
  const [deck, setDeck] = useState<Deck>(EMPTY);
  const [query, setQuery] = useState(""), q = useDeferredValue(query).trim().toLowerCase();
  const [group, setGroup] = useState<Cat>("legend");
  const [type, setType] = useState(""), [domain, setDomain] = useState(""), [energy, setEnergy] = useState(""), [rarity, setRarity] = useState(""), [sort, setSort] = useState<SortKey>("no");
  const [legalOnly, setLegalOnly] = useState(true), [toSide, setToSide] = useState(false);
  const [pane, setPane] = useState<"pool" | "deck">(onsite ? "deck" : "pool");
  const [tab, setTab] = useState<Tab>(onsite ? "submit" : "deck");
  const [openId, setOpenId] = useState<string | null>(null);
  const [hand, setHand] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const [restored, setRestored] = useState(false);
  const [who, setWho] = useState<Who>({ name: "", riotId: "", tag: "", phone4: "" });
  const storeKey = onsite ? `${draftKey(event.slug)}:onsite:${onsite.code}` : draftKey(event.slug);

  // 작성 중인 덱은 이 브라우저에만 저장합니다(제출 전까지 서버에 안 보냄). 새로고침하면 이어서.
  // 되살리기가 끝나기 전에는 저장하지 않아야 빈 덱이 저장된 덱을 덮어쓰지 않습니다.
  useEffect(() => {
    let saved: Deck | null = null;
    try { const raw = localStorage.getItem(storeKey); saved = raw ? { ...EMPTY, ...JSON.parse(raw), id: "draft" } : null; } catch { /* 저장소를 못 쓰면 빈 덱 */ }
    let w: Who | null = null;
    try { const v = JSON.parse(localStorage.getItem(WHO_KEY) ?? "null"); if (v && typeof v.name === "string") w = { name: v.name, riotId: String(v.riotId ?? ""), tag: String(v.tag ?? ""), phone4: String(v.phone4 ?? "") }; } catch { /* 없으면 빈 칸 */ }
    queueMicrotask(() => {
      if (saved) { setDeck(saved); if (saved.legendId) setGroup("main"); }
      if (w) setWho(w);
      setRestored(true);
    });
  }, [storeKey]);
  useEffect(() => {
    if (!restored) return;
    try { localStorage.setItem(storeKey, JSON.stringify(deck)); } catch { /* 저장소를 못 쓰면 새로고침 때 사라질 뿐 */ }
  }, [deck, storeKey, restored]);
  // 한 번 적은 이름·뒤 4자리도 이 브라우저에 기억(다시 낼 때 편하게)
  useEffect(() => {
    if (!restored) return;
    try { localStorage.setItem(WHO_KEY, JSON.stringify(who)); } catch { /* 무시 */ }
  }, [who, restored]);
  const update = (next: Deck) => { if (next !== deck) setDeck(next); };

  const legend = deck.legendId ? cat.byId.get(deck.legendId) : undefined;
  const checks = checkDeck(deck, cat, lang), complete = checks.every((c) => c.ok), severe = checks.some((c) => !c.ok && c.severe);
  const curve = energyCurve(deck, cat), curveMax = Math.max(1, ...curve);
  const stats = deckStats(deck, cat);

  // 분류 탭의 숫자는 분류를 뺀 나머지 조건으로 센다
  const base = useMemo(() => cat.pool.filter((c) =>
    (!q || `${cat.champName.get(c.id) ?? ""} ${c.name} ${c.nameEn} ${c.no} ${c.tags.join(" ")} ${c.text}`.toLowerCase().replace(/\s+/g, "").includes(q.replace(/\s+/g, ""))) &&
    (!domain || c.domains.includes(domain)) && (!rarity || c.rarity === rarity) &&
    (!energy || (energy === "7" ? (c.energy ?? -1) >= 7 : c.energy === Number(energy))) &&
    (!legalOnly || isLegalFor(c, legend)) &&
    // 다른 챔피언의 시그니처(예: 징크스 전설에 티버)는 어차피 못 넣으므로 전설을 고르면 아예 숨깁니다
    (!legend || c.supertype !== "시그니처" || sharesTag(c, legend))), [cat, q, domain, rarity, energy, legalOnly, legend]);
  const pool = useMemo(() => {
    const test = CATS.find((x) => x.key === group)!.test;
    const list = base.filter((c) => test(c) && (!type || c.type === type));
    if (sort === "no") return list;
    return [...list].sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name, lang) : (a.energy ?? 99) - (b.energy ?? 99)) || a.sort - b.sort);
  }, [base, group, type, sort, lang]);

  const inDeck = (c: Card) => c.type === "전설" ? +(deck.legendId === c.id) : c.type === "전장" ? +deck.battlefields.includes(c.id) : c.type === "룬" ? deck.runes[c.id] ?? 0 : copiesOf(deck, c.id);
  const isMax = (c: Card) => c.type === "룬" ? sum(deck.runes) >= RULES.runes : MAIN_TYPES.includes(c.type) && copiesOf(deck, c.id) >= RULES.copies;
  /** 카드 풀 타일의 − 버튼: 넣을 때와 반대 순서로 한 장 뺍니다 */
  const removeOne = (c: Card): Deck => {
    if (c.type === "전설") return { ...deck, legendId: null };
    if (c.type === "전장") return { ...deck, battlefields: deck.battlefields.filter((x) => x !== c.id) };
    if (c.type === "룬") return bump(deck, "runes", c.id, -1);
    if (toSide && deck.side[c.id]) return bump(deck, "side", c.id, -1);
    if (deck.main[c.id]) return bump(deck, "main", c.id, -1);
    if (deck.championId === c.id) return { ...deck, championId: null };
    return deck.side[c.id] ? bump(deck, "side", c.id, -1) : deck;
  };
  const pickCard = (c: Card) => {
    const next = addCard(deck, c, cat, toSide);
    update(next);
    if (c.type === "전설" && next.legendId && group === "legend") setGroup("main");   // 전설을 골랐으면 바로 주 덱 짜기로
  };
  const open = openId ? cat.byId.get(openId) ?? null : null;
  const filtered = !!(q || type || domain || energy || rarity);
  const resetFilters = () => { setQuery(""); setType(""); setDomain(""); setEnergy(""); setRarity(""); };
  const clearDeck = () => { if (confirm(t("지금 만든 덱을 모두 지우고 새로 시작할까요?", "Clear this deck and start over?"))) { update(EMPTY); setGroup("legend"); setHand([]); } };
  const bumpZone = (z: ZoneKey, id: string, d: number) => update(bump(deck, z, id, d));

  return (
    <div className="dk-stage">
      <div className="mb-3">
        {event.organizer && <p className="text-xs text-muted">{t("주최", "Organizer")}: {event.organizer}</p>}
        <p className="dk-title text-[18px] leading-tight">{event.name}</p>
        {lang === "en" && event.nameKo && event.nameEn && <p className="text-xs text-muted">{event.nameKo}</p>}
      </div>
      {/* ── 머리줄 ── */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {onsite ? <span className="dk-field dk-name flex w-[min(320px,100%)] items-center font-semibold">{onsite.invite ? onsite.invite.name : t("현장 제출", "On-site submission")}</span>
        : <input id="player-name" aria-label={t("이름", "Name")} value={who.name} onChange={(e) => setWho({ ...who, name: e.target.value })} placeholder={t("이름", "Your name")} maxLength={60} autoComplete="name" className="dk-field dk-name w-[min(320px,100%)]" />}
        <div className="lg:hidden"><div className="dk-tabs" role="group" aria-label={t("화면 전환", "View")}>
          {([["pool", t("카드 풀", "Card pool")], ["deck", t("내 덱", "My deck")]] as const).map(([v, t]) => <button key={v} type="button" aria-pressed={pane === v} onClick={() => setPane(v)} className="dk-tab">{t}</button>)}
        </div></div>
        <span className="ml-auto flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setImporting(true)} className={`dk-btn ${lang === "en" ? "dk-btn-gold" : ""}`}>{t("리스트 가져오기", "Paste deck list")}</button>
          <button type="button" onClick={clearDeck} className="dk-btn dk-btn-danger">{t("새로 만들기", "Start over")}</button>
          <button type="button" onClick={() => { setTab("submit"); setPane("deck"); }} className="dk-btn dk-btn-gold">{t("제출하기 →", "Submit →")}</button>
        </span>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1fr)_410px]">
        {/* ── 카드 풀 ── */}
        <section className={`dk-panel p-4 ${pane === "pool" ? "" : "hidden lg:block"}`} aria-label={t("카드 풀", "Card pool")}>
          <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2.5">
            <div className="dk-tabs" role="group" aria-label={t("카드 분류", "Card type")}>
              {CATS.map((x) => <button key={x.key} type="button" aria-pressed={group === x.key} onClick={() => { setGroup(x.key); setType(""); }} className="dk-tab">{t(x.ko, x.en)}<b>{base.filter(x.test).length}</b></button>)}
              <span className="dk-tabs-sep" aria-hidden />
              <button type="button" aria-pressed={toSide} onClick={() => setToSide(!toSide)} title={t("켜면 카드를 누를 때 주 덱 대신 사이드보드에 들어갑니다", "When on, clicked cards go to the sideboard instead of the main deck")} className="dk-tab">{t("사이드보드", "Sideboard")}<b>{sum(deck.side)}</b></button>
            </div>
            <div className="dk-orbs" role="group" aria-label={t("영역", "Domains")}>
              {DOMAINS.map((d) => {
                const locked = legalOnly && !!legend && d !== "무색" && !legend.domains.includes(d);
                return <button key={d} type="button" title={dom(d)} aria-label={dom(d)} aria-pressed={domain === d} onClick={() => setDomain(domain === d ? "" : d)}
                  className={`dk-orb ${locked ? "is-locked" : ""}`} style={vars({ "--c": DOMAIN_VAR[d] })}>{lang === "en" ? dom(d).slice(0, 2) : d[0]}</button>;
              })}
            </div>
          </div>
          <div className="mb-2.5 flex flex-wrap items-center gap-2">
            <input id="pool-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("이름 · 번호 · 태그 · 효과 검색", "Search name · number · tag · text")} autoComplete="off" className="dk-field w-[min(260px,100%)]" />
            {(group === "all" || group === "main") && <select id="pool-type" aria-label={t("종류", "Type")} value={type} onChange={(e) => setType(e.target.value)} className="dk-field"><option value="">{t("전 종류", "All types")}</option>{MAIN_TYPES.map((x) => <option key={x} value={x}>{typ(x)}</option>)}</select>}
            <select id="pool-energy" aria-label={t("에너지", "Energy")} value={energy} onChange={(e) => setEnergy(e.target.value)} className="dk-field">
              <option value="">{t("전 에너지", "All energy")}</option>{[0, 1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{t("에너지", "Energy")} {n}</option>)}<option value="7">{t("에너지", "Energy")} 7+</option>
            </select>
            <select id="pool-rarity" aria-label={t("레어도", "Rarity")} value={rarity} onChange={(e) => setRarity(e.target.value)} className="dk-field"><option value="">{t("전 레어도", "All rarities")}</option>{RARITIES.map((x) => <option key={x} value={x}>{rar(x)}</option>)}</select>
            <select id="pool-sort" aria-label={t("정렬", "Sort")} value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="dk-field">
              <option value="no">{t("번호순", "By number")}</option><option value="energy">{t("에너지순", "By energy")}</option><option value="name">{t("이름순", "By name")}</option>
            </select>
          </div>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <button type="button" aria-pressed={legalOnly} onClick={() => setLegalOnly(!legalOnly)} className="dk-chip">{t("전설 영역만", "Legend domains only")}</button>
            <span className="ml-auto font-num text-xs text-muted"><b className="text-[15px] text-gold">{pool.length}</b> {t("종", "cards")}{filtered && <button type="button" onClick={resetFilters} className="ml-2.5 underline underline-offset-2 hover:text-ink">{t("필터 지우기", "Clear filters")}</button>}</span>
          </div>

          {pool.length ? (
            <div className="dk-grid">
              {pool.map((c, i) => {
                const n = inDeck(c), off = !isLegalFor(c, legend), max = isMax(c) && n > 0;
                return (
                  <div key={c.id} className={`dk-card ${n ? "is-in" : ""} ${off ? "is-off" : ""} ${max ? "is-max" : ""} ${c.banned ? "is-banned" : ""}`} style={vars({ "--c": colorOf(c), "--i": i })}>
                    <button type="button" onClick={() => pickCard(c)} onContextMenu={(e) => { e.preventDefault(); setOpenId(c.id); }} title={`${c.no} · ${rar(c.rarity)} — ${t("오른쪽 클릭: 상세", "right-click: details")}`} className="dk-card-btn">
                      <span className="dk-artwrap">
                        <span className="dk-art">
                          <Image src={art(c.id)} alt="" fill unoptimized sizes="140px" />
                          {c.banned && <span className="dk-ban" aria-label={t("스탠다드 밴 카드", "Banned in Standard")}><b>{t("밴", "BAN")}</b></span>}
                          {max && <span className="dk-ribbon">MAX</span>}
                        </span>
                        {n > 0 && <span className="dk-gem font-num">{n}</span>}
                      </span>
                      <span className="dk-cardname block">{c.type === "전설" && cat.champName.has(c.id) ? <>{cat.champName.get(c.id)} <small className="font-normal text-muted">{c.name}</small></> : c.name}</span>
                      <span className="dk-cardmeta"><span className="font-num">{c.no}</span><span>{rar(c.rarity)}</span></span>
                    </button>
                    {n > 0 && <button type="button" aria-label={t(`${c.name} 한 장 빼기`, `Remove one ${c.name}`)} onClick={() => update(removeOne(c))} className="dk-minus">−</button>}
                  </div>
                );
              })}
            </div>
          ) : <p className="py-14 text-center text-muted">{t("조건에 맞는 카드가 없습니다.", "No cards match.")}</p>}
        </section>

        {/* ── 내 덱 ── */}
        <aside className={`dk-panel dk-scroll p-4 lg:sticky lg:top-[64px] lg:max-h-[calc(100vh-84px)] lg:overflow-auto ${pane === "deck" ? "" : "hidden lg:block"}`} aria-label={t("내 덱", "My deck")}>
          <div className="mb-3.5 flex items-center justify-between gap-2">
            <div className="dk-tabs" role="group" aria-label={t("덱 패널", "Deck panel")}>
              {([["deck", t("덱", "Deck")], ["stats", t("통계", "Stats")], ["hand", t("샘플 핸드", "Hand")], ["submit", t("제출", "Submit")]] as const).map(([k, t]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)} className="dk-tab">{t}</button>)}
            </div>
            <span className={`dk-status ${complete ? "is-ok" : severe ? "is-bad" : "is-warn"}`}>{complete ? t("규격 충족", "Legal") : severe ? t("규칙 위반", "Illegal") : t("미완성", "Incomplete")}</span>
          </div>

          {tab === "deck" && <>
            {legend ? (
              <div className="dk-hero">
                <span className="dk-hero-bg" style={{ backgroundImage: `url(${art(legend.id)})` }} aria-hidden />
                <button type="button" onClick={() => setOpenId(legend.id)} className="dk-hero-card" aria-label={t(`${legend.name} 상세`, `${legend.name} details`)}><Image src={art(legend.id)} alt="" fill unoptimized sizes="90px" className="object-cover" /></button>
                <div className="min-w-0">
                  <p className="dk-kicker mb-1">{t("전설", "Legend")}</p>
                  <p className="dk-title text-[19px] leading-tight [overflow-wrap:anywhere]">{cat.champName.get(legend.id) ?? legend.name}</p>
                  {cat.champName.has(legend.id) && <p className="text-xs text-muted">{legend.name}</p>}
                  <p className="mt-1.5 flex items-center gap-2 text-xs text-muted">
                    {legend.domains.map((d) => <span key={d} className="flex items-center gap-1"><i className="dk-orb dk-orb-sm inline-block" style={vars({ "--c": DOMAIN_VAR[d] })} />{dom(d)}</span>)}
                    <button type="button" onClick={() => update({ ...deck, legendId: null })} className="ml-auto underline underline-offset-2 hover:text-bad">{t("바꾸기", "Change")}</button>
                  </p>
                </div>
              </div>
            ) : <button type="button" onClick={() => setGroup("legend")} className="dk-hero-empty w-full"><span><b className="dk-title text-base">{t("전설부터 고르세요", "Pick your Legend first")}</b><br /><span className="text-xs">{t("전설의 영역이 이 덱에 넣을 수 있는 카드를 정합니다", "Your Legend's domains decide which cards you can play")}</span></span></button>}

            <div className="dk-rings mt-3">
              <Ring label={t("주 덱", "Main")} n={mainCount(deck)} target={RULES.main} /><Ring label={t("룬", "Runes")} n={sum(deck.runes)} target={RULES.runes} />
              <Ring label={t("전장", "Battlefields")} n={deck.battlefields.length} target={RULES.battlefields} /><Ring label={t("사이드", "Side")} n={sum(deck.side)} target={RULES.side} soft />
            </div>

            <Sec title={t("선발 챔피언", "Chosen Champion")}><Count n={deck.championId ? 1 : 0} target={1} exact /></Sec>
            <SingleRow id={deck.championId} cat={cat} onOpen={setOpenId} onRemove={() => update({ ...deck, championId: null })}
              empty={t("전설과 같은 챔피언 유닛을 누르면 자동으로 들어갑니다. 주 덱에 이미 있으면 그 줄의 \"선발\"을 누르세요. 첫 게임은 이 챔피언으로 시작합니다.",
                "Click a unit of your Legend's champion and it goes here. If it's already in your main deck, press \"Choose\" on its row. You start game 1 with this champion.")} />
            <Sec title={t("주 덱", "Main deck")}><Count n={mainCount(deck)} target={RULES.main} exact /></Sec>
            <ZoneRows deck={deck} zone="main" grouped cat={cat} onOpen={setOpenId} onBump={bumpZone} onChoose={(id) => update(chooseChampion(deck, id))} />
            <Sec title={t("전장", "Battlefields")}><Count n={deck.battlefields.length} target={RULES.battlefields} exact /></Sec>
            {deck.battlefields.length ? deck.battlefields.map((id) => <SingleRow key={id} id={id} cat={cat} onOpen={setOpenId} onRemove={() => update({ ...deck, battlefields: deck.battlefields.filter((x) => x !== id) })} />) : <div className="dk-slot">{t(`서로 다른 전장 ${RULES.battlefields}장을 고르세요.`, `Pick ${RULES.battlefields} different Battlefields.`)}</div>}
            <Sec title={t("룬 덱", "Rune deck")}><Count n={sum(deck.runes)} target={RULES.runes} exact /></Sec>
            <ZoneRows deck={deck} zone="runes" cat={cat} onOpen={setOpenId} onBump={bumpZone} />
            <Sec title={t("사이드보드", "Sideboard")}><span className="text-muted">{sum(deck.side)} / {RULES.side}</span></Sec>
            {sum(deck.side) ? <ZoneRows deck={deck} zone="side" cat={cat} onOpen={setOpenId} onBump={bumpZone} /> : <div className="dk-slot">{t(`카드 목록 위 "사이드보드" 탭을 켜고 카드를 누르세요. (선택, ${RULES.side}장까지)`, `Turn on the "Sideboard" tab above the pool, then click cards. (Optional, up to ${RULES.side})`)}</div>}

            <Sec title={t("덱 검사", "Deck check")} />
            <ul>{checks.map((c) => <li key={c.text} className={`dk-check ${c.ok ? "" : c.severe ? "is-no is-bad" : "is-no"}`}>{c.text}</li>)}</ul>
          </>}

          {tab === "stats" && <>
            <Sec title={t("에너지 곡선", "Energy curve")}>{stats.avgEnergy == null ? "" : `${t("평균", "avg")} ${stats.avgEnergy.toFixed(2)}`}</Sec>
            <div className="dk-curve">{curve.map((n, i) => <div key={i}><b>{n || ""}</b><i style={{ height: `${(n / curveMax) * 100}%`, animationDelay: `${i * 50}ms` }} /><span>{i === 7 ? "7+" : i}</span></div>)}</div>

            <Sec title={t("종류", "Types")} />
            <Meter parts={MAIN_TYPES.map((x) => ({ key: typ(x), n: stats.types[x] ?? 0, color: TYPE_COLOR[x] }))} />
            <p className="mt-1.5 flex flex-wrap gap-x-3.5 text-xs text-muted">{MAIN_TYPES.map((x) => <span key={x} className="flex items-center gap-1.5"><i className="inline-block size-2 rounded-full" style={{ background: TYPE_COLOR[x] }} />{typ(x)} <b className="font-num text-ink">{stats.types[x] ?? 0}</b></span>)}</p>
            <Sec title={t("영역", "Domains")} />
            <Meter parts={DOMAINS.map((x) => ({ key: dom(x), n: stats.domains[x] ?? 0, color: DOMAIN_VAR[x] }))} />
            <p className="mt-1.5 flex flex-wrap gap-x-3.5 text-xs text-muted">{DOMAINS.filter((x) => stats.domains[x]).map((x) => <span key={x} className="flex items-center gap-1.5"><i className="dk-orb dk-orb-sm inline-block" style={vars({ "--c": DOMAIN_VAR[x] })} />{dom(x)} <b className="font-num text-ink">{stats.domains[x]}</b></span>)}</p>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="dk-stat"><strong>{stats.powered}<small className="text-xs font-semibold text-muted"> {t("장", "cards")}</small></strong><span>{t("힘 비용이 있는 카드", "Cards with a power cost")}</span></div>
              <div className="dk-stat" title={t(`선발 챔피언을 뺀 ${stats.library}장 중 에너지 2 이하 ${stats.cheap}장`, `${stats.cheap} of ${stats.library} cards (excl. Chosen Champion) cost 2 or less`)}><strong className="text-accent">{stats.library ? pct(stats.cheapInHand) : "—"}</strong><span>{t("시작 핸드에 에너지 2 이하", "Opening hand has a 2-cost or less")}</span></div>
              <div className="dk-stat"><strong className="text-accent">{stats.library ? pct(stats.cheapByTurn3) : "—"}</strong><span>{t("3턴째 드로우까지 (7장)", "By turn 3 draw (7 cards)")}</span></div>
            </div>

          </>}

          {tab === "hand" && <>
            <div className="flex items-center justify-between"><span className="dk-kicker">{t("시작 핸드", "Opening hand")}</span><button type="button" onClick={() => setHand(sampleHand(deck, 7))} className="dk-btn dk-btn-gold">{hand.length ? t("다시 뽑기", "Redraw") : t("4장 뽑기", "Draw 4")}</button></div>
            {hand.length ? <>
              <div className="dk-hand" key={hand.join(",")}>{hand.slice(0, 4).map((id, k) => { const c = cat.byId.get(id); return c ? <button key={k} type="button" onClick={() => setOpenId(id)} aria-label={c.name} style={vars({ "--k": k, "--y": `${Math.abs(k - 1.5) * 8}px` })}><span className="dk-art"><Image src={art(c.id)} alt="" fill unoptimized sizes="110px" /></span></button> : null; })}</div>
              <p className="dk-kicker mb-2 mt-4 justify-center">{t("이어지는 드로우 1 · 2 · 3턴", "Next draws · turns 1 · 2 · 3")}</p>
              <div className="dk-draws">{hand.slice(4, 7).map((id, k) => { const c = cat.byId.get(id); return c ? <button key={k} type="button" onClick={() => setOpenId(id)} aria-label={c.name}><span className="dk-art"><Image src={art(c.id)} alt="" fill unoptimized sizes="80px" /></span></button> : null; })}</div>
            </> : <p className="dk-slot mt-3">{t("주 덱에서 시작 핸드 4장과 이어지는 드로우 3장을 무작위로 뽑아 봅니다. 선발 챔피언은 챔피언 구역에서 시작하므로 제외됩니다.", "Draws a random 4-card opening hand and the next 3 draws from your main deck. Your Chosen Champion starts in the champion zone, so it's left out.")}</p>}
          </>}


          {tab === "submit" && onsite && <OnsitePanel event={event} deck={deck} checks={checks} complete={complete} code={onsite.code} invite={onsite.invite} invalid={onsite.invalid}
            onLoad={(d) => { update({ ...EMPTY, ...d }); setGroup(d.legendId ? "main" : "legend"); setTab("deck"); }} />}
          {tab === "submit" && !onsite && <SubmitPanel event={event} deck={deck} checks={checks} complete={complete} who={who} onWho={setWho}
            onLoad={(d) => { update({ ...EMPTY, ...d }); setGroup(d.legendId ? "main" : "legend"); setTab("deck"); }} />}
        </aside>
      </div>

      <CardDialog card={open} onClose={() => setOpenId(null)} />
      <DeckImportDialog open={importing} cat={cat} onClose={() => setImporting(false)}
        onApply={(parts) => { update({ ...deck, ...parts }); setImporting(false); setHand([]); }} />
    </div>
  );
}
