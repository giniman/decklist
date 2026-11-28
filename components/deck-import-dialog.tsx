"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLang } from "@/components/lang";
import { RULES, importText, sum, type Catalog, type ImportResult } from "@/lib/deck";

const PLACEHOLDER_KO = `전설:
1 어둠의 아이, 입문자 (OGS-017)

주 덱:
3 붕괴
...

영문 리스트(Legend: / MainDeck: / Battlefields: / Runes: / Sideboard:)도 됩니다.`;
const PLACEHOLDER_EN = `Legend:
1 Daughter of the Void

MainDeck:
3 Kai'Sa, Survivor
3 ...

Battlefields:
...
Runes:
6 Fury Rune
Sideboard:
...

Lines like "3 Card Name" work too; a card number in brackets (OGN-123) wins.`;

/** 다른 사이트나 이 앱에서 복사한 덱 리스트를 붙여 넣어 지금 덱을 바꿉니다. */
export function DeckImportDialog({ open, cat, onApply, onClose }: {
  open: boolean; cat: Catalog; onApply: (parts: ImportResult["parts"]) => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { lang, t } = useLang();
  const [text, setText] = useState("");
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const result = useMemo(() => (text.trim() ? importText(text, cat, lang) : null), [text, cat, lang]);
  const p = result?.parts;
  const counts = p ? [["legend", t("전설", "Legend"), p.legendId ? 1 : 0, 1], ["champion", t("선발 챔피언", "Chosen Champion"), p.championId ? 1 : 0, 1],
    ["main", t("주 덱", "Main deck"), sum(p.main), RULES.main - 1],
    ["bf", t("전장", "Battlefields"), p.battlefields.length, RULES.battlefields], ["runes", t("룬", "Runes"), sum(p.runes), RULES.runes], ["side", t("사이드보드", "Sideboard"), sum(p.side), RULES.side]] as const : [];
  const usable = !!result && result.total > 0 && !result.errors.length;

  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }} aria-labelledby="deck-import-title"
      className="m-auto max-h-[calc(100vh-24px)] w-[min(720px,calc(100vw-24px))] rounded-[14px] border border-line bg-surface p-0 text-ink shadow-xl">
      <div className="grid gap-4 p-5 sm:grid-cols-[1fr_240px]">
        <div className="min-w-0">
          <h2 id="deck-import-title" className="mb-2 text-lg font-bold">{t("덱 리스트 가져오기", "Paste a deck list")}</h2>
          <textarea id="deck-import-text" value={text} onChange={(e) => setText(e.target.value)} placeholder={lang === "en" ? PLACEHOLDER_EN : PLACEHOLDER_KO} spellCheck={false} aria-label={t("덱 리스트", "Deck list")}
            className="h-[320px] w-full resize-y rounded-lg border border-line bg-bg p-2.5 font-num text-[12.5px]" />
        </div>
        <div className="flex min-w-0 flex-col gap-2 text-[13px]">
          <h3 className="text-xs tracking-widest text-muted">{t("미리 보기", "Preview")}</h3>
          {result ? (
            <>
              <ul className="flex flex-col gap-1">
                {counts.map(([key, label, n, target]) => (
                  <li key={key} className="flex justify-between"><span>{label}</span>
                    <b className={`font-num ${key === "side" ? (n <= target ? "" : "text-warn") : n === target ? "text-good" : "text-warn"}`}>{n} / {target}</b></li>
                ))}
              </ul>
              {result.errors.length > 0 && <ul className="flex flex-col gap-1 text-bad">{result.errors.slice(0, 8).map((e) => <li key={e}>{e}</li>)}{result.errors.length > 8 && <li>{t(`… 외 ${result.errors.length - 8}건`, `… and ${result.errors.length - 8} more`)}</li>}</ul>}
              {result.notes.length > 0 && <ul className="flex flex-col gap-1 text-muted">{result.notes.map((e) => <li key={e}>{e}</li>)}</ul>}
            </>
          ) : <p className="text-muted">{t("왼쪽에 리스트를 붙여 넣으면 읽은 결과가 여기에 나옵니다. 카드 이름은 한글·영문 모두 되고, 괄호 안 카드번호가 있으면 그걸 우선합니다.", "Paste a list on the left to preview it here. English or Korean card names both work; a card number in brackets takes priority. Lists copied from other deck builders usually work as is.")}</p>}
          <p className="mt-auto text-xs text-muted">{t("가져오면 지금 덱의 카드 구성이 통째로 바뀝니다.", "This replaces every card in your current deck.")}</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded-lg border border-line bg-surface px-3 py-1.5 font-semibold">{t("취소", "Cancel")}</button>
            <button type="button" disabled={!usable} onClick={() => { if (p) { onApply(p); setText(""); } }}
              className="rounded-lg bg-accent px-3 py-1.5 font-semibold text-accent-ink disabled:opacity-40">{t("이 리스트로 바꾸기", "Use this list")}</button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
