"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useMemo, useTransition } from "react";
import { LANG_COOKIE, translator, type Lang, type Translator } from "@/lib/i18n";

const LangContext = createContext<Translator>(translator("ko"));

export function LangProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  const value = useMemo(() => translator(lang), [lang]);
  return <LangContext value={value}>{children}</LangContext>;
}

export const useLang = () => useContext(LangContext);

function saveLang(l: Lang) {
  document.cookie = `${LANG_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
}

/** 머리줄의 한국어 / English 전환. 쿠키에 기억하고 화면을 서버에서 다시 받습니다(카드 이름·효과가 바뀌므로). */
export function LangToggle() {
  const { lang } = useLang();
  const router = useRouter();
  const [pending, start] = useTransition();
  const set = (l: Lang) => {
    if (l === lang) return;
    saveLang(l);
    start(() => router.refresh());
  };
  const btn = (l: Lang, label: string) => (
    <button type="button" aria-pressed={lang === l} onClick={() => set(l)}
      className={`rounded-md px-2.5 py-1 text-[13px] font-semibold ${lang === l ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}>{label}</button>
  );
  return (
    <span className={`ml-auto inline-flex gap-0.5 rounded-lg bg-surface2 p-[3px] font-sans ${pending ? "opacity-60" : ""}`} role="group" aria-label="Language">
      {btn("ko", "한국어")}{btn("en", "English")}
    </span>
  );
}
