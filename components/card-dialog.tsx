"use client";

import { useEffect, useRef } from "react";
import { CardArt, DomainDot, RARITY_TEXT, RulesText } from "@/components/card-bits";
import { useLang } from "@/components/lang";
import type { Card } from "@/lib/types";

export function CardDialog({ card, onClose }: { card: Card | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t, dom, typ, rar } = useLang();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (card && !d.open) d.showModal();
    if (!card && d.open) d.close();
  }, [card]);

  const stats = card ? ([[t("종류", "Type"), typ(card.type) + (card.supertype ? ` · ${typ(card.supertype)}` : "")], [t("에너지", "Energy"), card.energy], [t("파워", "Power"), card.power], [t("위력", "Might"), card.might]] as const)
    .filter(([, v]) => v != null && v !== "") : [];

  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }} aria-labelledby="card-dialog-title"
      className="m-auto max-h-[calc(100vh-24px)] w-[min(760px,calc(100vw-24px))] rounded-[14px] border border-line bg-surface p-0 text-ink shadow-xl">
      {card && (
        <div className="relative grid gap-5 p-5 sm:grid-cols-[240px_1fr]">
          <button type="button" onClick={onClose} aria-label={t("닫기", "Close")} className="absolute right-2.5 top-2.5 z-10 size-8 rounded-lg bg-surface2 text-base">✕</button>
          <div className="mx-auto w-[min(220px,70%)] sm:w-full"><CardArt card={card} sizes="240px" /></div>
          <div className="min-w-0">
            <h2 id="card-dialog-title" className="pr-10 text-xl font-bold leading-tight [text-wrap:balance]">{card.name}</h2>
            <p className="text-[13px] text-muted">
              {card.nameEn} · <span className="font-num">{card.no}</span> · <b className={RARITY_TEXT[card.rarity]}>{rar(card.rarity)}</b>
              {card.banned && <> · <b className="text-bad">{t("스탠다드 밴", "Banned in Standard")}</b></>}
            </p>
            <div className="my-2.5 flex flex-wrap gap-1.5 text-[12.5px]">
              {card.domains.map((d) => <span key={d} className="flex items-center gap-1.5 rounded-md bg-surface2 px-2 py-0.5"><DomainDot domain={d} />{dom(d)}</span>)}
              {stats.map(([k, v]) => <span key={k} className="rounded-md bg-surface2 px-2 py-0.5">{k} <b className="font-num">{v}</b></span>)}
              {card.tags.map((t) => <span key={t} className="rounded-md bg-surface2 px-2 py-0.5">{t}</span>)}
            </div>
            {card.text && <RulesText text={card.text} />}
          </div>
        </div>
      )}
    </dialog>
  );
}
