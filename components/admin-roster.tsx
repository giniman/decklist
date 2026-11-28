"use client";

import Link from "next/link";
import { useDeferredValue, useMemo, useState, useTransition } from "react";
import { resyncSheet } from "@/app/actions";
import { formatDeadline, type DeckEvent } from "@/lib/event";

export type RosterView = {
  /** no = 명단 ID(주소·시트 링크), seq = 화면에 보이는 ID(오픈 예선은 시트 '참여자' 탭 id, 거기 없으면 null) */
  no: number; seq: number | null; name: string; riotId: string | null; tag: string | null; kind: string | null; isConfirmed: boolean;
  submitted: { legend: string | null; champion: string | null; count: number; updatedAt: string; text: string } | null;
};
type SortKey = "no" | "name" | "riot" | "tag" | "kind" | "status" | "legend" | "time";

const FIELD = "h-[34px] min-w-0 rounded-lg border border-line bg-surface px-2.5";
const kst = (iso: string) => new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });

/** 확정 참가자 표: 이름·Riot ID·제출 여부·전설. 이름을 누르면 그 사람 덱(/admin/<대회>/<접수 ID>) */
/** setup: 대회 설정(/admin/setup) 링크를 보임 */
export function AdminRoster({ event, rows, site, sheet, idNote, setup }: { event: DeckEvent; rows: RosterView[]; site: string; sheet: "ready" | "unset"; idNote: string | null; setup?: boolean }) {
  const [query, setQuery] = useState(""), q = useDeferredValue(query).trim().toLowerCase().replace(/\s+/g, "");
  const [status, setStatus] = useState<"" | "yes" | "no">(""), [kind, setKind] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "no", dir: 1 });
  const [copied, setCopied] = useState<string | null>(null);
  const [syncing, startSync] = useTransition();
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  const kinds = useMemo(() => [...new Set(rows.map((r) => r.kind).filter((k): k is string => !!k))], [rows]);
  const done = rows.filter((r) => r.submitted).length;
  const view = useMemo(() => {
    const list = rows.filter((r) => (!status || (status === "yes") === !!r.submitted) && (!kind || r.kind === kind) &&
      (!q || `${r.seq ?? ""} ${r.name} ${r.riotId ?? ""} ${r.tag ?? ""} ${r.submitted?.legend ?? ""}`.toLowerCase().replace(/\s+/g, "").includes(q)));
    const val = (r: RosterView): string | number => {
      switch (sort.key) {
        case "no": return r.seq ?? Number.MAX_SAFE_INTEGER;
        case "name": return r.name;
        case "riot": return r.riotId ?? "";
        case "tag": return r.tag ?? "";
        case "kind": return r.kind ?? "";
        case "status": return r.submitted ? 1 : 0;
        case "legend": return r.submitted?.legend ?? "";
        case "time": return r.submitted?.updatedAt ?? "";
      }
    };
    return list.sort((a, b) => {
      const x = val(a), y = val(b);
      const c = typeof x === "number" ? x - (y as number) : x.localeCompare(y as string, "ko");
      return c * sort.dir || a.no - b.no;
    });
  }, [rows, status, kind, q, sort]);

  const legends = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) if (r.submitted?.legend) m.set(r.submitted.legend, (m.get(r.submitted.legend) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]);
  }, [rows]);

  const link = (no: number) => `${site}/admin/${event.slug}/${no}`;
  const copy = async (key: string, text: string) => {
    try { await navigator.clipboard.writeText(text); } catch { window.prompt("아래 내용을 복사하세요", text); }
    setCopied(key); setTimeout(() => setCopied(null), 1500);
  };
  const resync = () => {
    setSyncMsg(null);
    startSync(async () => {
      const r = await resyncSheet(event.slug).catch((e) => ({ error: String(e) }));
      setSyncMsg("error" in r && r.error ? `시트에 쓰지 못했습니다: ${r.error}` : `시트의 "덱리스트 제출" 탭을 ${"count" in r ? r.count : ""}명 기준으로 다시 썼습니다.`);
    });
  };
  const exportCsv = () => {
    const cell = (v: string | number | null) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const head = ["ID", "이름", "Riot ID", "태그", "유형", "등록 구분", "제출", "전설", "선발 챔피언", "제출 시각", "제출 횟수", "덱 링크", "덱리스트"];
    const body = view.map((r) => [r.seq, r.name, r.riotId, r.tag ? `#${r.tag}` : null, r.kind, r.isConfirmed ? "확정 명단" : "명단 외 자동 등록", r.submitted ? "제출" : "미제출", r.submitted?.legend ?? null, r.submitted?.champion ?? null,
      r.submitted ? kst(r.submitted.updatedAt) : null, r.submitted?.count ?? null, link(r.no), r.submitted?.text ?? null]);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + [head, ...body].map((l) => l.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = `덱리스트-${event.slug}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const submitUrl = `${site}/e/${event.slug}`;
  const stat = "flex min-w-0 flex-col gap-0.5 bg-surface px-4 py-2.5", label = "text-[11px] font-semibold tracking-widest text-muted";
  const btn = "rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink disabled:opacity-40";
  const head = (k: SortKey, t: string) => (
    <th scope="col" aria-sort={sort.key === k ? (sort.dir === 1 ? "ascending" : "descending") : "none"} className="sticky top-0 z-10 border-b border-line bg-surface2 px-2 py-2 text-left text-xs font-semibold text-muted">
      <button type="button" onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? (s.dir === 1 ? -1 : 1) : 1 }))} className="whitespace-nowrap hover:text-ink">{t}{sort.key === k ? (sort.dir === 1 ? " ▲" : " ▼") : ""}</button>
    </th>
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-lg font-bold">{event.name} · 덱리스트 관리</h1>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${event.accepting ? "bg-good/15 text-good" : "bg-bad/15 text-bad"}`}>
          {event.accepting ? (event.deadline ? `제출 받는 중 · 마감 ${formatDeadline(event.deadline)}` : "제출 받는 중 · 마감 미정") : "마감"}
        </span>
        {setup && <Link href="/admin/setup" className={`${btn} hover:bg-surface2`}>대회 설정 · 명단</Link>}
        <span className="ml-auto flex flex-wrap items-center gap-2 text-xs text-muted">
          참가자 제출 주소 <a href={submitUrl} target="_blank" rel="noopener noreferrer" className="font-num text-accent underline">{submitUrl}</a>
          <button type="button" onClick={() => copy("url", submitUrl)} className={btn}>{copied === "url" ? "복사됨" : "주소 복사"}</button>
        </span>
      </div>

      <div className="my-3 grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-px overflow-hidden rounded-xl border border-line bg-line">
        <div className={stat}><span className={label}>제출</span><b className="font-num text-lg">{done}<span className="text-sm font-medium"> / {rows.length}명</span></b>
          <span className="mt-1 block h-[5px] overflow-hidden rounded bg-surface2"><i className="block h-full bg-accent" style={{ width: `${rows.length ? (done / rows.length) * 100 : 0}%` }} /></span></div>
        <div className={stat}><span className={label}>미제출</span><b className="font-num text-lg">{rows.length - done}<span className="text-sm font-medium"> 명</span></b></div>
        <div className={`${stat} col-span-2`}><span className={label}>전설 분포</span>
          <span className="text-xs leading-relaxed text-muted">{legends.length ? legends.map(([n, c]) => <span key={n} className="mr-2.5 whitespace-nowrap">{n} <b className="font-num text-ink">{c}</b></span>) : "—"}</span></div>
        <div className={stat}><span className={label}>구글 시트</span>
          {sheet === "ready" ? <button type="button" onClick={resync} disabled={syncing} className={`${btn} mt-1 w-fit`}>{syncing ? "쓰는 중…" : "시트 전체 다시 쓰기"}</button>
            : <span className="text-xs text-warn">연동 주소 또는 비밀값 미설정 · 대회 설정에서 입력</span>}</div>
      </div>
      {syncMsg && <p role="status" className="mb-2 text-[13px] text-muted">{syncMsg}</p>}
      {idNote && <p className="mb-2 text-[13px] text-warn">{idNote}</p>}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input id="roster-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="이름 · ID · Riot ID · 전설 검색" autoComplete="off" className={`${FIELD} w-[min(260px,100%)]`} />
        <select aria-label="제출 여부" value={status} onChange={(e) => setStatus(e.target.value as "" | "yes" | "no")} className={FIELD}><option value="">제출+미제출</option><option value="yes">제출</option><option value="no">미제출</option></select>
        {kinds.length > 1 && <select aria-label="유형" value={kind} onChange={(e) => setKind(e.target.value)} className={FIELD}><option value="">전체 유형</option>{kinds.map((k) => <option key={k}>{k}</option>)}</select>}
        <span className="ml-auto flex items-center gap-2 text-xs text-muted"><b className="font-num text-ink">{view.length}</b>명
          <button type="button" onClick={exportCsv} disabled={!view.length} className={btn}>CSV 내보내기</button></span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full border-collapse text-[13px]">
          <thead><tr>{head("no", "ID")}{head("name", "이름")}{head("riot", "Riot ID")}{head("tag", "태그")}
            <th className="sticky top-0 z-10 border-b border-line bg-surface2 px-2 py-2 text-left text-xs font-semibold text-muted">등록 구분</th>{head("kind", "유형")}{head("status", "제출")}{head("legend", "전설")}{head("time", "제출 시각")}
            <th className="sticky top-0 z-10 border-b border-line bg-surface2 px-2 py-2 text-left text-xs font-semibold text-muted">덱리스트</th></tr></thead>
          <tbody>
            {view.map((r) => (
              <tr key={r.no} className={`border-b border-line hover:bg-surface2 ${r.submitted ? "" : "text-muted"}`}>
                <td className="px-2 py-1.5 font-num" title={`명단 ID ${r.no}`}>{r.seq ?? "—"}</td>
                <td className="px-2 py-1.5"><Link href={`/admin/${event.slug}/${r.no}`} className="font-semibold text-ink hover:underline">{r.name}</Link></td>
                <td className="max-w-[200px] truncate px-2 py-1.5" title={r.riotId ?? undefined}>{r.riotId}</td>
                <td className="px-2 py-1.5">{r.tag ? `#${r.tag}` : ""}</td>
                <td className="px-2 py-1.5">{r.isConfirmed ? "확정 명단" : <span className="font-semibold text-warn">명단 외 자동 등록</span>}</td>
                <td className="px-2 py-1.5">{r.kind}</td>
                <td className="px-2 py-1.5">{r.submitted ? <b className="text-good">제출{r.submitted.count > 1 ? <span className="ml-1 font-num text-[11px] font-medium text-muted">×{r.submitted.count}</span> : null}{event.deadline && Date.parse(r.submitted.updatedAt) > Date.parse(event.deadline) ? <span className="ml-1 rounded bg-warn/15 px-1 text-[11px] text-warn">마감 후</span> : null}</b> : <span className="text-warn">미제출</span>}</td>
                <td className="px-2 py-1.5">{r.submitted?.legend ?? ""}</td>
                <td className="whitespace-nowrap px-2 py-1.5 font-num text-xs">{r.submitted ? kst(r.submitted.updatedAt) : ""}</td>
                <td className="px-2 py-1.5"><Link href={`/admin/${event.slug}/${r.no}`} className={`${btn} inline-block whitespace-nowrap hover:bg-surface2`}>덱리스트 →</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!view.length && <p className="py-10 text-center text-muted">조건에 맞는 참가자가 없습니다.</p>}
      </div>
    </>
  );
}
