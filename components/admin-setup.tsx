"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteEvent, generateExternalApiKey, importRoster, saveEvent, type EventForm } from "@/app/actions";

export type SetupEvent = { slug: string; name: string; nameEn: string | null; organizer: string | null; externalApiKey: string | null; deadline: string | null; isOpen: boolean; allowUnlisted: boolean; participants: number; submissions: number; sheetUrl: string | null; sheetEnabled: boolean };

const FIELD = "h-[36px] min-w-0 rounded-lg border border-line bg-surface px-2.5 text-ink";
const LABEL = "flex min-w-0 flex-col gap-1 text-xs text-muted";
const BTN = "rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-40";
const MAIN = "rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink disabled:opacity-40";

/** 저장된 시각(UTC) → 입력 칸에 넣을 한국 시각 "YYYY-MM-DDTHH:MM" */
const toKstInput = (iso: string | null) => (iso ? new Date(Date.parse(iso) + 9 * 3600_000).toISOString().slice(0, 16) : "");
const blank: EventForm = { slug: "", name: "", nameEn: "", organizer: "", deadline: "", isOpen: false, allowUnlisted: false, sheetUrl: "", sheetSecret: "" };

/** 대회 설정(자체 운영 모드): 대회마다 정보 고치기 · 명단 붙여넣기 · 삭제, 맨 아래 새 대회 */
export function AdminSetup({ events, site }: { events: SetupEvent[]; site: string }) {
  return (
    <div className="mx-auto flex max-w-[860px] flex-col gap-4">
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="text-lg font-bold">대회 설정</h1>
        <Link href="/admin" className="text-sm text-accent underline">← 관리 화면</Link>
      </div>
      {events.map((e) => <EventCard key={e.slug} event={e} site={site} />)}
      <EventCard event={null} site={site} />
    </div>
  );
}

function EventCard({ event, site }: { event: SetupEvent | null; site: string }) {
  const router = useRouter();
  const [form, setForm] = useState<EventForm>(event ? { slug: event.slug, name: event.name, nameEn: event.nameEn ?? "", organizer: event.organizer ?? "", deadline: toKstInput(event.deadline), isOpen: event.isOpen, allowUnlisted: event.allowUnlisted, sheetUrl: event.sheetUrl ?? "", sheetSecret: "" } : blank);
  const [text, setText] = useState("");
  const [externalApiKey, setExternalApiKey] = useState(event?.externalApiKey ?? "");
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ bad: boolean; text: string } | null>(null);
  const set = <K extends keyof EventForm>(k: K, v: EventForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  const act = (job: () => Promise<{ error?: string; ok?: unknown }>, done: (ok: unknown) => string) => {
    setMsg(null);
    start(async () => {
      const r = await job().catch((e) => ({ error: String(e) } as { error?: string; ok?: unknown }));
      if (r.error) return setMsg({ bad: true, text: r.error });
      setMsg({ bad: false, text: done(r.ok) });
      router.refresh();
    });
  };
  const save = () => act(() => saveEvent(event?.slug ?? null, form), () => {
    if (!event) setForm(blank);
    return event ? "저장했습니다." : "대회를 만들었습니다. 위에 생긴 칸에서 명단을 넣어 주세요.";
  });
  const roster = (replace: boolean) => {
    if (replace && !confirm(`"${event!.name}" 확정 참가자 명단을 붙여 넣은 목록으로 통째로 바꿉니다.\n목록에서 빠진 확정 참가자와 그 제출 덱은 삭제됩니다. 명단 외 자동 등록 참가자는 유지됩니다. 계속할까요?`)) return;
    act(() => importRoster(event!.slug, text, replace), (ok) => {
      const c = ok as { added: number; updated: number; removed: number; total: number };
      setText("");
      return `명단 ${c.total}명 — 새로 ${c.added} · 고침 ${c.updated}${replace ? ` · 지움 ${c.removed}` : ""}`;
    });
  };
  const remove = () => {
    if (prompt(`"${event!.name}" 대회와 명단 ${event!.participants}명 · 제출 ${event!.submissions}건을 모두 지웁니다. 되돌릴 수 없습니다.\n지우려면 대회 주소(${event!.slug})를 그대로 입력하세요.`) !== event!.slug) return;
    act(() => deleteEvent(event!.slug), () => "지웠습니다.");
  };
  const makeExternalKey = () => {
    if (externalApiKey && !confirm("기존 외부 조회 키를 교체합니다. 기존 키를 사용하는 연동은 새 키로 업데이트해야 합니다. 계속할까요?")) return;
    act(() => generateExternalApiKey(event!.slug), (ok) => {
      const result = ok as { key: string };
      setExternalApiKey(result.key);
      return "외부 조회 키를 생성했습니다.";
    });
  };

  return (
    <section className="rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="text-sm font-bold">{event ? event.name : "새 대회 만들기"}</h2>
        {event && <>
          <span className="text-xs text-muted">명단 <b className="font-num text-ink">{event.participants}</b>명 · 제출 <b className="font-num text-ink">{event.submissions}</b></span>
          <span className="ml-auto flex flex-wrap gap-2 text-xs">
            <Link href={`/admin/${event.slug}`} className="text-accent underline">제출 현황</Link>
            <a href={`/e/${event.slug}`} target="_blank" rel="noopener noreferrer" className="font-num text-accent underline">{site}/e/{event.slug}</a>
          </span>
        </>}
      </div>

      <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-3">
        <label className={LABEL}>대회 이름<input value={form.name} onChange={(e) => set("name", e.target.value)} maxLength={80} className={FIELD} /></label>
        <label className={LABEL}>영어 이름 (선택)<input value={form.nameEn} onChange={(e) => set("nameEn", e.target.value)} maxLength={80} className={FIELD} /></label>
        <label className={LABEL}>주최자 정보<input value={form.organizer} onChange={(e) => set("organizer", e.target.value)} maxLength={160} className={FIELD} /></label>
        <label className={LABEL}>주소 (영문 소문자 · 숫자 · -)<input value={form.slug} onChange={(e) => set("slug", e.target.value.toLowerCase())} maxLength={40} placeholder="open-qualifier" autoCapitalize="none" spellCheck={false} className={`${FIELD} font-num`} /></label>
        <label className={LABEL}>제출 마감 (한국 시각, 비우면 마감 없음)<input type="datetime-local" value={form.deadline} onChange={(e) => set("deadline", e.target.value)} className={`${FIELD} font-num`} /></label>
        <label className={`${LABEL} sm:col-span-2`}>대회 스프레드시트 웹 앱 URL<input type="url" value={form.sheetUrl} onChange={(e) => set("sheetUrl", e.target.value)} placeholder="https://script.google.com/macros/s/.../exec" className={FIELD} /></label>
        <label className={LABEL}>시트 연동 비밀값<input type="password" autoComplete="new-password" value={form.sheetSecret} onChange={(e) => set("sheetSecret", e.target.value)} placeholder={event?.sheetEnabled ? "설정됨 · 바꾸려면 새 값 입력" : "Apps Script와 같은 비밀값"} className={FIELD} /></label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isOpen} onChange={(e) => set("isOpen", e.target.checked)} className="size-4" />제출 받기 (끄면 마감 전이라도 닫힘)</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.allowUnlisted} onChange={(e) => set("allowUnlisted", e.target.checked)} className="size-4" />확정 명단 외 참가자 제출 허용</label>
        <button type="button" onClick={save} disabled={pending} className={`${MAIN} ml-auto`}>{pending ? "처리 중…" : event ? "저장" : "대회 만들기"}</button>
      </div>
      {form.allowUnlisted && <p className="mt-2 text-xs text-warn">명단과 일치하는 이름·Riot ID·태그·휴대폰 뒤 4자리가 없으면 명단 외 참가자로 자동 등록한 뒤 제출합니다. 자동 등록된 참가자도 제출 현황과 시트에 표시됩니다.</p>}
      {event && form.slug !== event.slug && <p className="mt-2 text-xs text-warn">주소를 바꾸면 이미 공지한 링크와 참가자 브라우저에 임시 저장된 덱이 이어지지 않습니다.</p>}

      {event && <div className="mt-4 border-t border-line pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-xs font-bold">외부 앱 덱 조회 API</h3>
          <button type="button" onClick={makeExternalKey} disabled={pending} className={BTN}>{externalApiKey ? "키 교체" : "무작위 키 생성"}</button>
        </div>
        <p className="mt-1 text-xs text-muted">대회별 키와 Riot ID·태그가 일치하는 참가자의 덱을 반환합니다. 같은 Riot ID·태그로 여러 건이 있으면 가장 최근 제출 건을 반환합니다. 새 키를 만들면 기존 키는 즉시 사용할 수 없게 됩니다.</p>
        {externalApiKey && <div className="mt-2 grid gap-1 rounded-lg bg-surface2 p-2 font-num text-xs">
          <p className="break-all"><b>POST</b> {site}/api/events/{event.slug}/deck</p>
          <p className="break-all"><b>key</b>: {externalApiKey}</p>
          <p>JSON body: {`{"key":"<위 키>","riotId":"Player#KR1","tag":"KR1"}`}</p>
          <p className="break-all">브라우저 주소 조회: {site}/api/events/{event.slug}/deck?key={externalApiKey}&amp;riotId=Player%23KR1&amp;tag=KR1</p>
          <p className="break-all"><b>시각화 페이지</b>: {site}/deck/{event.slug}?key={externalApiKey}&amp;riotId=RiotID&amp;tag=태그</p>
        </div>}
      </div>}

      {event && (
        <div className="mt-4 border-t border-line pt-3">
          <h3 className="text-xs font-bold">명단 붙여넣기</h3>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            엑셀·구글 시트에서 <b className="text-ink">명단 ID · 이름 · Riot ID · 태그 · 휴대폰 뒤 4자리 · 유형</b> 여섯 열을 그대로 복사해 붙여 넣습니다(머리글 줄은 있어도 됨, Riot ID · 태그 · 유형은 비워도 됨). 태그 칸에는 맨 앞의 <code>#</code>을 제외하고 입력하세요.
            전체 번호를 넣으면 뒤 4자리만 쓰고, 엑셀이 앞의 0을 지운 값(123)은 0123 으로 채웁니다. 휴대폰 뒤 4자리는 저장만 하고 어느 화면에도 다시 보여 주지 않습니다.
          </p>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} spellCheck={false} placeholder={"1\t홍길동\tHong#KR1\tHongKR1\t0123\t메인\n2\t김철수\t\t\t4567\t메인"}
            className="mt-2 w-full rounded-lg border border-line bg-surface p-2.5 font-num text-[13px] text-ink" />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => roster(false)} disabled={pending || !text.trim()} className={MAIN}>추가 · 수정</button>
            <span className="text-xs text-muted">명단 ID 가 같은 사람은 고치고(낸 덱은 그대로) 없는 사람은 더합니다</span>
            <button type="button" onClick={() => roster(true)} disabled={pending || !text.trim()} className={`${BTN} ml-auto text-bad`}>전체 교체</button>
            <button type="button" onClick={remove} disabled={pending} className={`${BTN} text-bad`}>대회 삭제</button>
          </div>
        </div>
      )}
      {msg && <p role={msg.bad ? "alert" : "status"} className={`mt-3 whitespace-pre-line text-[13px] ${msg.bad ? "text-bad" : "text-good"}`}>{msg.text}</p>}
    </section>
  );
}
