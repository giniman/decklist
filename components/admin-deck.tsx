"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { CardArt } from "@/components/card-bits";
import { CardDialog } from "@/components/card-dialog";
import { buildCatalog, checkDeck, mainCount, sum } from "@/lib/deck";
import type { DeckEvent } from "@/lib/event";
import type { RosterRow } from "@/lib/roster";
import type { Card, Zone } from "@/lib/types";

const MAIN_TYPES = ["유닛", "주문", "도구"];
const kst = (iso: string) => new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });

/** 제출된 덱 한 벌을 카드 이미지로: 전설·선발 챔피언·전장 / 주 덱(종류별) / 룬 / 사이드보드 + 텍스트 */
type Near = { no: number; seq: number | null; name: string } | null;

/** seq = 화면에 보이는 ID(오픈 예선은 시트 '참여자' 탭 id), 주소는 명단 ID(no) */
export function AdminDeck({ event, row, seq, cards, prev, next, children, publicView = false }: {
  event: DeckEvent; row: RosterRow; seq: number | null; cards: Card[]; prev: Near; next: Near; children?: ReactNode; publicView?: boolean;
}) {
  const cat = useMemo(() => buildCatalog(cards), [cards]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const s = row.sub, deck = s?.deck;
  const checks = deck ? checkDeck(deck, cat).filter((c) => !c.ok) : [];
  const open = openId ? cat.byId.get(openId) ?? null : null;
  const late = !!(s && event.deadline && Date.parse(s.updatedAt) > Date.parse(event.deadline));   // 마감 뒤(현장 제출 코드로) 낸 덱

  const tile = (id: string, n?: number, label?: string) => {
    const c = cat.byId.get(id);
    if (!c) return <span key={id} className="text-xs text-bad">알 수 없는 카드 {id}</span>;
    return (
      <button key={id + (label ?? "")} type="button" onClick={() => setOpenId(id)} title={`${c.no} · ${c.name}`} className="flex min-w-0 flex-col gap-1 text-left">
        <CardArt card={c} sizes="120px">
          {n != null && <span className="absolute bottom-1 right-1 rounded-md bg-black/75 px-1.5 py-0.5 font-num text-[13px] font-bold text-white">×{n}</span>}
          {label && <span className="absolute left-1 top-1 rounded bg-gold px-1.5 text-[10.5px] font-bold text-white">{label}</span>}
        </CardArt>
        <span className="text-[12px] font-semibold leading-tight [overflow-wrap:anywhere]">{c.name}</span>
      </button>
    );
  };
  const sorted = (z: Zone) => Object.keys(z).filter((id) => cat.byId.has(id))
    .sort((a, b) => (cat.byId.get(a)!.energy ?? 99) - (cat.byId.get(b)!.energy ?? 99) || cat.byId.get(a)!.sort - cat.byId.get(b)!.sort);
  const grid = "grid grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-x-2 gap-y-3 sm:grid-cols-[repeat(auto-fill,minmax(110px,1fr))]";
  const sec = (title: string, n: number | string) => <h2 className="mb-2 mt-5 flex items-baseline gap-2 text-sm font-bold">{title}<span className="font-num text-xs font-medium text-muted">{n}</span></h2>;
  const btn = "rounded-lg border border-line bg-surface px-3 py-1.5 text-[13px] font-semibold";

  const copy = async () => {
    if (!s) return;
    try { await navigator.clipboard.writeText(s.text); } catch { window.prompt("아래 내용을 복사하세요", s.text); }
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  };
  const download = () => {
    if (!s) return;
    const url = URL.createObjectURL(new Blob([s.text], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `덱리스트-${event.slug}-${row.no}.txt`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <>
      {!publicView && <div className="mt-4 flex flex-wrap items-center gap-2 text-[13px]">
        <Link href={`/admin/${event.slug}`} className={btn}>← {event.name} 명단</Link>
        <span className="ml-auto flex gap-2">
          {prev && <Link href={`/admin/${event.slug}/${prev.no}`} className={btn} title={prev.name}>← 이전{prev.seq != null && ` #${prev.seq}`}</Link>}
          {next && <Link href={`/admin/${event.slug}/${next.no}`} className={btn} title={next.name}>다음{next.seq != null && ` #${next.seq}`} →</Link>}
        </span>
      </div>}

      <header className="mt-3 rounded-xl border border-line bg-surface p-4">
        {!publicView && <p className="text-xs text-muted" title={`명단 ID ${row.no}`}>ID <b className="font-num text-ink">{seq ?? "—"}</b>{row.kind ? ` · ${row.kind}` : ""}</p>}
        <h1 className="text-xl font-bold">{row.name}{row.riotId && <span className="ml-2 text-sm font-medium text-muted">{row.riotId}</span>}{row.tag && <span className="ml-2 text-sm font-medium text-muted">#{row.tag}</span>}</h1>
        {s ? (
          <p className="mt-1 text-[13px] text-muted">
            {s.deckName && <><b className="text-ink">{s.deckName}</b> · </>}
            제출 {kst(s.updatedAt)}{late && <b className="ml-1 rounded bg-warn/15 px-1.5 text-xs text-warn">마감 후</b>}{s.count > 1 ? ` · ${s.count}번 제출(마지막 기준, 첫 제출 ${kst(s.createdAt)})` : ""}
          </p>
        ) : <p className="mt-1 font-semibold text-warn">아직 덱리스트를 제출하지 않았습니다.</p>}
        {s && (checks.length
          ? <p className="mt-2 text-[13px] text-bad">규격 문제: {checks.map((c) => c.text).join(" · ")}</p>
          : <p className="mt-2 text-[13px] text-good">대회 규격 충족 · 주 덱 {mainCount(deck!)} · 룬 {sum(deck!.runes)} · 전장 {deck!.battlefields.length} · 사이드 {sum(deck!.side)}</p>)}
      </header>
      {children}

      {s && deck && <>
        {sec("전설 · 선발 챔피언", "")}
        <div className={grid}>
          {deck.legendId && tile(deck.legendId, undefined, "전설")}
          {deck.championId && tile(deck.championId, undefined, "챔피언")}
        </div>
        {sec("전장", deck.battlefields.length)}
        {/* 전장은 가로형 그림 → 넓은 칸에 한 줄 3장 */}
        <div className="grid max-w-[820px] grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-x-3 gap-y-3 sm:grid-cols-3">
          {deck.battlefields.map((id) => tile(id))}
        </div>
        {MAIN_TYPES.map((t) => {
          const ids = sorted(deck.main).filter((id) => cat.byId.get(id)!.type === t);
          return ids.length ? <div key={t}>{sec(`주 덱 · ${t}`, ids.reduce((n, id) => n + deck.main[id], 0))}<div className={grid}>{ids.map((id) => tile(id, deck.main[id]))}</div></div> : null;
        })}
        {sec("룬", sum(deck.runes))}
        <div className={grid}>{sorted(deck.runes).map((id) => tile(id, deck.runes[id]))}</div>
        {sum(deck.side) > 0 && <>{sec("사이드보드", sum(deck.side))}<div className={grid}>{sorted(deck.side).map((id) => tile(id, deck.side[id]))}</div></>}

        <div className="mb-2 mt-6 flex items-center justify-between"><h2 className="text-sm font-bold">덱리스트 텍스트</h2><span className="flex gap-2"><button type="button" onClick={download} className={btn}>개별 내보내기</button><button type="button" onClick={copy} className={btn}>{copied ? "복사됨 ✓" : "복사"}</button></span></div>
        <pre className="overflow-x-auto whitespace-pre-wrap rounded-xl border border-line bg-surface p-4 font-num text-[13px] leading-relaxed">{s.text}</pre>
      </>}

      <CardDialog card={open} onClose={() => setOpenId(null)} />
    </>
  );
}
