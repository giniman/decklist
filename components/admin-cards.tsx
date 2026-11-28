"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { updateCardData } from "@/app/actions";
import type { Card } from "@/lib/types";

const input = "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink";
const label = "flex flex-col gap-1 text-xs text-muted";
type Values = { name: string; nameEn: string; type: string; supertype: string; rarity: string; text: string; domains: string; tags: string; energy: string; power: string; might: string; banned: boolean };
const valuesOf = (c: Card): Values => ({ name: c.name, nameEn: c.nameEn, type: c.type, supertype: c.supertype, rarity: c.rarity, text: c.text,
  domains: c.domains.join(", "), tags: c.tags.join(", "), energy: c.energy == null ? "" : String(c.energy), power: c.power == null ? "" : String(c.power), might: c.might == null ? "" : String(c.might), banned: c.banned });
const emptyValues: Values = { name: "", nameEn: "", type: "", supertype: "", rarity: "", text: "", domains: "", tags: "", energy: "", power: "", might: "", banned: false };

export function AdminCards({ cards }: { cards: Card[] }) {
  const [query, setQuery] = useState(""), [selectedId, setSelectedId] = useState(cards[0]?.id ?? "");
  const [form, setForm] = useState<Values>(() => cards[0] ? valuesOf(cards[0]) : emptyValues);
  const [pending, start] = useTransition(), [message, setMessage] = useState("");
  const selected = cards.find((c) => c.id === selectedId);
  const filtered = useMemo(() => cards.filter((c) => `${c.name} ${c.nameEn} ${c.no}`.toLowerCase().includes(query.toLowerCase())), [cards, query]);
  const choose = (id: string) => { setSelectedId(id); const card = cards.find((c) => c.id === id); if (card) setForm(valuesOf(card)); setMessage(""); };
  const set = (key: keyof Values, value: string | boolean) => setForm((old) => ({ ...old, [key]: value }));
  const save = () => {
    if (!selected) return;
    setMessage(""); start(async () => {
      const result = await updateCardData(selected.id, form);
      setMessage(result.error ?? "카드 정보를 저장했습니다.");
    });
  };
  return <main className="mx-auto max-w-[1050px]">
    <div className="mb-4 flex items-center gap-3"><h1 className="text-lg font-bold">카드 데이터 관리</h1><Link href="/admin" className="text-sm text-accent underline">← 관리 화면</Link><span className="ml-auto text-xs text-muted">기존 카드만 수정할 수 있습니다.</span></div>
    <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
      <section className="rounded-xl border border-line bg-surface p-3">
        <label className={label}>카드 검색<input className={input} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="이름 또는 카드 번호" /></label>
        <p className="mt-2 text-[11px] text-muted">검색 결과 {filtered.length}장 / 전체 {cards.length}장</p>
        <div className="mt-2 max-h-[70vh] overflow-y-auto">{filtered.map((c) => <button key={c.id} type="button" onClick={() => choose(c.id)} className={`block w-full rounded px-2 py-1.5 text-left text-sm ${selectedId === c.id ? "bg-accent/15 font-bold" : "hover:bg-surface2"}`}>{c.name}<span className="ml-2 text-xs text-muted">{c.no}</span>{c.banned && <span className="ml-2 text-xs text-bad">금지</span>}</button>)}
          {!filtered.length && <p className="py-6 text-center text-xs text-muted">검색 결과가 없습니다.</p>}
        </div>
      </section>
      {selected && <section className="rounded-xl border border-line bg-surface p-4">
        <h2 className="mb-3 font-semibold">{selected.no} · {selected.name}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>한국어 이름<input className={input} value={form.name} onChange={(e) => set("name", e.target.value)} /></label>
          <label className={label}>영어 이름<input className={input} value={form.nameEn} onChange={(e) => set("nameEn", e.target.value)} /></label>
          <label className={label}>카드 종류<input className={input} value={form.type} onChange={(e) => set("type", e.target.value)} /></label>
          <label className={label}>상위 종류<input className={input} value={form.supertype} onChange={(e) => set("supertype", e.target.value)} /></label>
          <label className={label}>희귀도<input className={input} value={form.rarity} onChange={(e) => set("rarity", e.target.value)} /></label>
          <label className={label}>도메인 (쉼표 구분)<input className={input} value={form.domains} onChange={(e) => set("domains", e.target.value)} /></label>
          <label className={label}>태그 (쉼표 구분)<input className={input} value={form.tags} onChange={(e) => set("tags", e.target.value)} /></label>
          <div className="grid grid-cols-3 gap-2">{(["energy", "power", "might"] as const).map((k) => <label key={k} className={label}>{k}<input className={input} inputMode="numeric" value={form[k]} onChange={(e) => set(k, e.target.value)} /></label>)}</div>
          <label className={`${label} sm:col-span-2`}>한국어 효과<textarea className={`${input} min-h-32`} value={form.text} onChange={(e) => set("text", e.target.value)} /></label>
          <label className="flex items-center gap-2 text-sm text-ink sm:col-span-2"><input type="checkbox" checked={form.banned} onChange={(e) => set("banned", e.target.checked)} />금지 카드</label>
        </div>
        <div className="mt-4 flex items-center gap-3"><button type="button" disabled={pending} onClick={save} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-ink disabled:opacity-50">{pending ? "저장 중…" : "변경 저장"}</button>{message && <p role="status" className="text-sm text-muted">{message}</p>}</div>
      </section>}
    </div>
  </main>;
}
