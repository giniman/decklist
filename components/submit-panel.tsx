"use client";

import { useState, useTransition } from "react";
import { checkInvite, loadMySubmission, submitDeck, submitDeckOnsite, type Confirmed, type Who } from "@/app/actions";
import type { Check } from "@/lib/deck";
import { useLang } from "@/components/lang";
import { formatDeadline, type DeckEvent } from "@/lib/event";
import { cleanCode, onsitePath, type Invite } from "@/lib/invite";
import type { Deck } from "@/lib/types";

const when = (iso: string, lang: string) => new Date(iso).toLocaleString(lang === "en" ? "en-US" : "ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });

/** 제출 탭: 이름 + 휴대폰 뒤 4자리로 확정 참가자 명단과 맞춰 본 뒤 제출합니다. 다시 내면 덮어씁니다. */
export function SubmitPanel({ event, deck, checks, complete, who, onWho, onLoad }: {
  event: DeckEvent; deck: Deck; checks: Check[]; complete: boolean; who: Who; onWho: (w: Who) => void; onLoad: (d: Omit<Deck, "id" | "updatedAt">) => void;
}) {
  const { name, tag, phone4 } = who;
  const { lang, t } = useLang();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Confirmed | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const ready = name.trim() && /^\d{4}$/.test(phone4);
  const failed = checks.filter((c) => !c.ok);

  const submit = () => {
    setError(null); setNotice(null);
    start(async () => {
      const r = await submitDeck(event.slug, who, deck, lang).catch((e) => ({ error: String(e) }));
      if ("ok" in r && r.ok) setDone(r.ok); else setError(r.error ?? t("제출하지 못했습니다.", "Could not submit."));
    });
  };
  const load = () => {
    if (!confirm(t("제출했던 덱을 불러오면 지금 만들던 덱은 지워집니다. 계속할까요?", "Loading your submitted deck replaces the deck you are building. Continue?"))) return;
    setError(null); setNotice(null); setDone(null);
    start(async () => {
      const r = await loadMySubmission(event.slug, who, lang).catch((e) => ({ error: String(e) }));
      if (!("ok" in r) || !r.ok) { setError(r.error ?? t("불러오지 못했습니다.", "Could not load.")); return; }
      if (!r.ok.deck) { setNotice(t(`${r.ok.name}님은 아직 제출한 덱이 없습니다.`, `${r.ok.name} has not submitted a deck yet.`)); return; }
      onLoad(r.ok.deck);
    });
  };

  const field = "dk-field w-full";
  return (
    <div className="flex flex-col gap-3.5">
      <div>
        <p className="dk-kicker mb-1">{t("대회", "Event")}</p>
        {event.organizer && <p className="mb-1 text-xs text-muted">{t("주최", "Organizer")}: {event.organizer}</p>}
        <p className="dk-title text-[17px] leading-tight">{event.name}</p>
        {lang === "en" && event.nameKo && event.nameEn && <p className="mt-0.5 text-xs text-muted">{event.nameKo}</p>}
        <p className="mt-1 text-xs text-muted">
          {event.accepting ? <>{event.deadline && <>{t("제출 마감", "Deadline")} <b className="text-ink">{formatDeadline(event.deadline, lang)}</b> · </>}{t("마감 전까지 몇 번이든 다시 낼 수 있고, 마지막 제출이 기준입니다.", "You can resubmit any time before the deadline; your last submission counts.")}</>
            : <b className="text-bad">{t("제출이 마감되었습니다.", "Submissions are closed.")}</b>}
        </p>
      </div>

      <div>
        <p className="dk-kicker mb-1.5">{t("덱 검사", "Deck check")}</p>
        {complete ? <p className="dk-check">{t("대회 규격을 모두 충족합니다.", "Your deck meets all event rules.")}</p>
          : <ul>{failed.map((c) => <li key={c.text} className={`dk-check is-no ${c.severe ? "is-bad" : ""}`}>{c.text}</li>)}</ul>}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-xs text-muted">{t("참가자 이름", "Name (as registered)")}
          <input id="who-name" value={name} onChange={(e) => onWho({ ...who, name: e.target.value })} maxLength={60} autoComplete="name" placeholder={t("접수할 때 적은 이름", "Name you registered with")} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">Riot ID
          <input id="who-riot-id" value={who.riotId} onChange={(e) => onWho({ ...who, riotId: e.target.value })} maxLength={80} autoCapitalize="none" autoComplete="off" placeholder={t("접수한 Riot ID", "Registered Riot ID")} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">{t("태그", "Tag")}
          <input id="who-tag" value={tag} onChange={(e) => onWho({ ...who, tag: e.target.value.replace(/^#/, "") })} maxLength={80} autoCapitalize="none" autoComplete="off" placeholder={t("접수한 태그", "Registered tag")} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">{t("휴대폰 뒤 4자리", "Last 4 digits of phone")}
          <input id="who-phone4" value={phone4} onChange={(e) => onWho({ ...who, phone4: e.target.value.replace(/\D/g, "").slice(0, 4) })} inputMode="numeric" autoComplete="off" placeholder="0000" className={`${field} font-num`} />
        </label>
      </div>
      <p className="-mt-1.5 text-[11.5px] text-muted">{event.allowUnlisted
        ? t("이름·Riot ID·태그·휴대폰 뒤 4자리가 모두 일치하면 명단 참가자로 연결됩니다. 일치하는 참가자가 없으면 명단 외 참가자로 등록됩니다. 태그의 맨 앞 #은 빼고 입력하세요.", "Name, Riot ID, tag, and phone digits must all match to use a listed entry. Otherwise, you will be added as an unlisted participant. Omit the leading # from the tag.")
        : t("이름·Riot ID·태그·휴대폰 뒤 4자리가 확정 명단과 모두 일치해야 합니다. 태그의 맨 앞 #은 빼고 입력하세요.", "Name, Riot ID, tag, and phone digits must all match the confirmed list. Omit the leading # from the tag.")}</p>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={submit} disabled={!event.accepting || !complete || !ready || pending} className="dk-btn dk-btn-gold flex-1 disabled:opacity-40">
          {pending ? t("처리 중…", "Working…") : t("덱리스트 제출", "Submit decklist")}
        </button>
        <button type="button" onClick={load} disabled={!ready || pending} className="dk-btn disabled:opacity-40" title={t("이름과 뒤 4자리로 내가 제출했던 덱을 불러와 고칩니다", "Load the deck you submitted to edit it")}>{t("내 제출 불러오기", "Load my submission")}</button>
      </div>
      {!complete && event.accepting && <p className="text-xs text-warn">{t("덱이 규격을 모두 충족해야 제출할 수 있습니다. 상단의 '덱'을 클릭하여 규격에 맞게 수정해주십시오.", "Your deck must meet all rules before you can submit. Click 'Deck' at the top and edit your deck to meet the rules.")}</p>}
      {error && <p role="alert" className="text-[13px] text-bad">{error}</p>}
      {notice && <p role="status" className="text-[13px] text-muted">{notice}</p>}
      {done && (
        <div role="status" className="rounded-xl border border-good/60 bg-good/10 p-3 text-[13px]">
          <b className="text-good">{t("제출되었습니다 ✓", "Submitted ✓")}</b>
          <p className="mt-1"><b>{done.name}</b>{done.riotId ? <span className="text-muted"> · {done.riotId}</span> : null}{done.kind ? <span className="text-muted"> · {t(done.kind, done.kind === "메인" ? "Main event" : done.kind === "사이드" ? "Side event" : done.kind)}</span> : null}</p>
          {done.updatedAt && <p className="text-xs text-muted">{t(`${when(done.updatedAt, lang)} 기준`, `As of ${when(done.updatedAt, lang)}`)}{done.count && done.count > 1 ? t(` · ${done.count}번째 제출(이전 제출은 덮어씀)`, ` · submission #${done.count} (replaces the previous one)`) : ""}</p>}
        </div>
      )}
    </div>
  );
}

/** 대회 당일 현장 제출(마감 뒤): 관리 화면에서 만든 코드가 가리키는 참가자 한 명의 덱만 냅니다. 이름·뒤 4자리 대신 코드로 확인 */
export function OnsitePanel({ event, deck, checks, complete, code, invite, invalid, onLoad }: {
  event: DeckEvent; deck: Deck; checks: Check[]; complete: boolean; code: string; invite: Invite | null; invalid: boolean;
  onLoad: (d: Omit<Deck, "id" | "updatedAt">) => void;
}) {
  const { lang, t } = useLang();
  const [pending, start] = useTransition();
  const [input, setInput] = useState(code);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Confirmed | null>(null);
  const failed = checks.filter((c) => !c.ok);
  const field = "dk-field w-full";

  const go = () => { const c = cleanCode(input); if (c) window.location.href = onsitePath(event.slug, c); else setError(t("코드 6자리를 확인해 주세요.", "Check the 6-character code.")); };
  const submit = () => {
    setError(null);
    start(async () => {
      const r = await submitDeckOnsite(event.slug, code, deck, lang).catch((e) => ({ error: String(e) }));
      if ("ok" in r && r.ok) setDone(r.ok); else setError(r.error ?? t("제출하지 못했습니다.", "Could not submit."));
    });
  };
  const load = () => {
    if (!confirm(t("제출했던 덱을 불러오면 지금 만들던 덱은 지워집니다. 계속할까요?", "Loading the submitted deck replaces the deck you are building. Continue?"))) return;
    setError(null);
    start(async () => {
      const r = await checkInvite(event.slug, code, lang).catch((e) => ({ error: String(e) }));
      if (!("ok" in r) || !r.ok) { setError(r.error ?? t("불러오지 못했습니다.", "Could not load.")); return; }
      if (!r.ok.deck) { setError(t("아직 제출된 덱이 없습니다.", "No deck has been submitted yet.")); return; }
      onLoad(r.ok.deck);
    });
  };

  return (
    <div className="flex flex-col gap-3.5">
      <div>
        <p className="dk-kicker mb-1">{t("현장 제출", "On-site submission")}</p>
        <p className="dk-title text-[17px] leading-tight">{event.name}</p>
        <p className="mt-1 text-xs text-muted">{t("운영진이 준 코드로 마감 뒤에도 제출할 수 있습니다. 다시 내면 덮어쓰고, 마지막 제출이 기준입니다.", "With the code from the staff you can submit after the deadline. Resubmitting replaces your deck; the last one counts.")}</p>
      </div>

      {!invite ? (
        <div className="flex flex-col gap-2">
          {invalid && <p role="alert" className="text-[13px] text-bad">{t("코드가 맞지 않거나 기한이 지났습니다. 운영진에게 다시 받아 주세요.", "This code is wrong or has expired. Please ask the staff for a new one.")}</p>}
          <label className="flex flex-col gap-1 text-xs text-muted">{t("현장 제출 코드(6자리)", "On-site code (6 characters)")}
            <input id="onsite-code" value={input} onChange={(e) => setInput(e.target.value.toUpperCase().slice(0, 12))} onKeyDown={(e) => { if (e.key === "Enter") go(); }}
              autoComplete="off" autoCapitalize="characters" placeholder="ABC234" className={`${field} font-num tracking-widest`} />
          </label>
          <button type="button" onClick={go} className="dk-btn dk-btn-gold">{t("확인", "Continue")}</button>
          {error && <p role="alert" className="text-[13px] text-bad">{error}</p>}
        </div>
      ) : <>
        <div className="mb-3">
          {event.organizer && <p className="text-xs text-muted">{t("주최", "Organizer")}: {event.organizer}</p>}
          <p className="dk-title text-[17px] leading-tight">{event.name}</p>
          {lang === "en" && event.nameKo && event.nameEn && <p className="text-xs text-muted">{event.nameKo}</p>}
        </div>
        <div className="rounded-xl border border-line p-3 text-[13px]">
          <p><b>{invite.name}</b>{invite.riotId ? <span className="text-muted"> · {invite.riotId}</span> : null}</p>
          <p className="mt-0.5 text-xs text-muted">{t("코드", "Code")} <b className="font-num text-ink">{code}</b> · {t(`${when(invite.expiresAt, lang)}까지`, `valid until ${when(invite.expiresAt, lang)}`)}</p>
          <p className="mt-0.5 text-xs text-muted">{invite.updatedAt
            ? t(`지금 제출된 덱: ${when(invite.updatedAt, lang)}${invite.count && invite.count > 1 ? ` (${invite.count}번 제출)` : ""}`, `Current deck submitted ${when(invite.updatedAt, lang)}`)
            : t("아직 제출된 덱이 없습니다.", "No deck submitted yet.")}</p>
        </div>

        <div>
          <p className="dk-kicker mb-1.5">{t("덱 검사", "Deck check")}</p>
          {complete ? <p className="dk-check">{t("대회 규격을 모두 충족합니다.", "Your deck meets all event rules.")}</p>
            : <ul>{failed.map((c) => <li key={c.text} className={`dk-check is-no ${c.severe ? "is-bad" : ""}`}>{c.text}</li>)}</ul>}
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={submit} disabled={!complete || pending} className="dk-btn dk-btn-gold flex-1 disabled:opacity-40">
            {pending ? t("처리 중…", "Working…") : t("현장 제출", "Submit on-site")}
          </button>
          <button type="button" onClick={load} disabled={pending || !invite.updatedAt} className="dk-btn disabled:opacity-40">{t("제출했던 덱 불러오기", "Load submitted deck")}</button>
        </div>
        {!complete && <p className="text-xs text-warn">{t("덱이 규격을 모두 충족해야 제출할 수 있습니다. 상단의 '덱'을 클릭하여 규격에 맞게 수정해주십시오.", "Your deck must meet all rules before you can submit. Click 'Deck' at the top and edit your deck to meet the rules.")}</p>}
        {error && <p role="alert" className="text-[13px] text-bad">{error}</p>}
        {done && (
          <div role="status" className="rounded-xl border border-good/60 bg-good/10 p-3 text-[13px]">
            <b className="text-good">{t("제출되었습니다 ✓", "Submitted ✓")}</b>
            <p className="mt-1"><b>{done.name}</b>{done.riotId ? <span className="text-muted"> · {done.riotId}</span> : null}</p>
            {done.updatedAt && <p className="text-xs text-muted">{t(`${when(done.updatedAt, lang)} 기준`, `As of ${when(done.updatedAt, lang)}`)}{done.count && done.count > 1 ? t(` · ${done.count}번째 제출(이전 제출은 덮어씀)`, ` · submission #${done.count} (replaces the previous one)`) : ""}</p>}
          </div>
        )}
      </>}
    </div>
  );
}
