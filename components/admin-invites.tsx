"use client";

import { useState, useTransition } from "react";
import { createInvite, revokeInvite } from "@/app/actions";
import { onsitePath, type InviteRow } from "@/lib/invite";

const kst = (iso: string) => new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });

/** 덱 상세의 "현장 제출 코드": 마감 뒤에 이 참가자 덱을 받을 때(대회 당일 패널티 뒤 재제출 등) 코드를 만들어 링크로 보내거나 직접 열어 입력 */
export function AdminInvites({ slug, no, site, initial }: { slug: string; no: number; site: string; initial: InviteRow[] }) {
  const [rows, setRows] = useState(initial);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [now] = useState(() => Date.now());   // 기한 지남 표시 기준(화면을 연 때)
  const live = (r: InviteRow) => !r.revoked && Date.parse(r.expiresAt) > now;
  const link = (code: string) => site + onsitePath(slug, code);
  const btn = "rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink disabled:opacity-40";

  const make = () => {
    setMsg(null);
    start(async () => {
      const r = await createInvite(slug, no).catch((e) => ({ error: String(e) }));
      if ("ok" in r && r.ok) setRows((x) => [r.ok!, ...x]); else setMsg(r.error ?? "코드를 만들지 못했습니다.");
    });
  };
  const revoke = (code: string) => {
    if (!confirm(`코드 ${code} 를 취소할까요? 이 코드로는 더 이상 낼 수 없습니다.`)) return;
    setMsg(null);
    start(async () => {
      const r = await revokeInvite(slug, no, code).catch((e) => ({ error: String(e) }));
      if ("ok" in r && r.ok) setRows((x) => x.map((y) => (y.code === code ? { ...y, revoked: true } : y))); else setMsg(r.error ?? "취소하지 못했습니다.");
    });
  };
  const copy = async (code: string) => {
    try { await navigator.clipboard.writeText(link(code)); } catch { window.prompt("아래 링크를 복사하세요", link(code)); }
    setCopied(code); setTimeout(() => setCopied(null), 1500);
  };

  return (
    <section className="mt-3 rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-bold">현장 제출 코드</h2>
        <span className="text-xs text-muted">마감 뒤에도 이 참가자 덱만 낼 수 있는 코드(오늘 23:59까지). 링크를 보내거나, 열어서 운영진이 직접 입력</span>
        <button type="button" onClick={make} disabled={pending} className={`${btn} ml-auto`}>{pending ? "처리 중…" : "코드 만들기"}</button>
      </div>
      {msg && <p role="alert" className="mt-2 text-[13px] text-bad">{msg}</p>}
      {rows.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1.5">
          {rows.map((r) => (
            <li key={r.code} className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line px-3 py-2 text-[13px] ${live(r) ? "" : "text-muted"}`}>
              <b className={`font-num text-base tracking-widest ${live(r) ? "text-ink" : "line-through"}`}>{r.code}</b>
              <span className="text-xs">{r.revoked ? "취소됨" : live(r) ? `${kst(r.expiresAt)}까지` : "기한 지남"}</span>
              <span className="text-xs text-muted">{r.usedCount ? `${r.usedCount}번 제출 · 마지막 ${kst(r.usedAt!)}` : "아직 안 씀"}</span>
              {live(r) && <span className="ml-auto flex gap-1.5">
                <button type="button" onClick={() => copy(r.code)} className={btn}>{copied === r.code ? "복사됨" : "링크 복사"}</button>
                <a href={onsitePath(slug, r.code)} target="_blank" rel="noopener noreferrer" className={btn}>열기</a>
                <button type="button" onClick={() => revoke(r.code)} disabled={pending} className={`${btn} text-bad`}>취소</button>
              </span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
