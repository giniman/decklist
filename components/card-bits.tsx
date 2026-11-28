import Image from "next/image";
import type { ReactNode } from "react";
import { useLang } from "@/components/lang";
import type { Card } from "@/lib/types";

// Tailwind 가 클래스를 찾을 수 있게 전체 이름을 리터럴로 둡니다.
export const DOMAIN_BG: Record<string, string> = {
  분노: "bg-fury", 평정: "bg-calm", 정신: "bg-mind", 신체: "bg-body", 혼돈: "bg-chaos", 질서: "bg-order", 무색: "bg-none",
};
export const RARITY_TEXT: Record<string, string> = {
  커먼: "text-muted", 언커먼: "text-mind", 레어: "text-chaos", 에픽: "text-body", 쇼케이스: "text-gold",
};

export function DomainDot({ domain }: { domain: string }) {
  return <span title={domain} className={`inline-block size-[9px] shrink-0 rounded-full ${DOMAIN_BG[domain] ?? "bg-none"}`} />;
}

/** 카드 그림. 전장은 가로형 그림이라 가로 틀(7:5)로 */
export function CardArt({ card, dim = false, sizes = "160px", children }: { card: Card; dim?: boolean; sizes?: string; children?: ReactNode }) {
  return (
    <span className={`relative block ${card.type === "전장" ? "aspect-[7/5]" : "aspect-[5/7]"} overflow-hidden rounded-lg bg-surface2 shadow-md [container-type:inline-size]`}>
      <Image src={`/cards/${card.id}.webp`} alt="" fill unoptimized sizes={sizes}
        className={`object-contain ${dim ? "opacity-40 grayscale-[.85]" : ""} ${card.banned ? "grayscale-[.7] brightness-75" : ""}`} />
      {card.banned && (
        <span aria-label="스탠다드 밴 카드" className="pointer-events-none absolute inset-0 z-[3] grid place-items-center bg-[rgb(70_0_0/0.45)]">
          <span className="absolute inset-x-[-12%] top-1/2 h-[22%] -translate-y-1/2 -rotate-[8deg] border-y-2 border-white/70 bg-[linear-gradient(90deg,#8e0f0f,#e02020_30%,#ff3b30_50%,#e02020_70%,#8e0f0f)] shadow-[0_0_18px_rgb(255_40_40/0.75)]" />
          <b className="relative -rotate-[8deg] text-[clamp(18px,28cqw,44px)] font-black leading-none tracking-[0.12em] text-white [text-shadow:0_2px_6px_rgb(0_0_0/0.8)]">밴</b>
        </span>
      )}
      {children}
    </span>
  );
}

const RUNE_DOMAIN: Record<string, string> = { fury: "분노", calm: "평정", mind: "정신", body: "신체", chaos: "혼돈", order: "질서" };
const TOKEN = "inline-grid h-[18px] min-w-[18px] place-items-center rounded-full px-[3px] align-[-3px] font-num text-[11px] font-bold";

/** 카드 텍스트의 [키워드] · :rb_energy_1: · :rb_rune_fury: 같은 표기를 기호로 바꿔 그립니다. */
export function RulesText({ text }: { text: string }) {
  const { t, dom } = useLang();
  const lines = text.split(/ ?⏎ ?/);
  return (
    <div className="my-3 border-l-[3px] border-line pl-3 text-sm leading-relaxed [overflow-wrap:anywhere]">
      {lines.map((line, i) => (
        <p key={i}>
          {line.split(/(\[[^\]]+\]|:rb_[a-z0-9_]+:)/g).map((part, j) => {
            if (/^\[.+\]$/.test(part)) return <b key={j} className="text-accent">{part}</b>;
            const m = /^:rb_([a-z]+)_?([a-z0-9]*):$/.exec(part);
            if (!m) return part;
            if (m[1] === "energy") return <span key={j} className={`${TOKEN} border border-line bg-surface2`}>{m[2]}</span>;
            if (m[1] === "rune") {
              const d = RUNE_DOMAIN[m[2]];
              return <span key={j} title={d ? t(`${d} 룬`, `${dom(d)} rune`) : t("아무 룬", "Any rune")} className={`${TOKEN} ${d ? `${DOMAIN_BG[d]} text-white` : "border border-line bg-surface2"}`}>{t("룬", "R")}</span>;
            }
            if (m[1] === "might") return <span key={j} title={t("위력", "Might")} className={`${TOKEN} border border-line bg-surface2`}>{t("위", "M")}</span>;
            if (m[1] === "exhaust") return <span key={j} title={t("소진", "Exhaust")} className={`${TOKEN} border border-line bg-surface2`}>↷</span>;
            return null;
          })}
        </p>
      ))}
    </div>
  );
}
