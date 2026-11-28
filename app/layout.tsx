import type { Metadata } from "next";
import { Chakra_Petch, IBM_Plex_Sans_KR } from "next/font/google";
import "./globals.css";
import { LangProvider, LangToggle } from "@/components/lang";
import { getLang } from "@/lib/lang-server";

const plex = IBM_Plex_Sans_KR({ variable: "--font-plex", weight: ["400", "500", "600", "700"], subsets: ["latin"], display: "swap" });
const chakra = Chakra_Petch({ variable: "--font-chakra", weight: ["500", "600", "700"], subsets: ["latin"], display: "swap" });

// 화면 맨 위 제목. 환경변수 SITE_TITLE · SITE_TITLE_EN 으로 바꿀 수 있습니다.
const TITLE = process.env.SITE_TITLE || "리프트바운드 덱리스트 제출 서비스";
const TITLE_EN = process.env.SITE_TITLE_EN || "Riftbound Decklist Submission Service";

export const metadata: Metadata = {
  title: { default: TITLE, template: "%s" },
  description: `리프트바운드 ${TITLE}`,
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const lang = await getLang();
  return (
    <html lang={lang} className={`${plex.variable} ${chakra.variable} h-full antialiased`}>
      <body className="flex min-h-screen flex-col font-sans">
        <LangProvider lang={lang}>
        <header className="sticky top-0 z-20 border-b border-line bg-bg">
          <div className="mx-auto flex max-w-[1280px] items-center gap-2 px-4 py-2.5 font-num text-lg font-bold tracking-wide">
            <span aria-hidden className="inline-block h-4 w-3.5 bg-gold [clip-path:polygon(50%_0,100%_25%,100%_75%,50%_100%,0_75%,0_25%)]" />
            {lang === "en" ? TITLE_EN : TITLE}
            <LangToggle />
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 pb-12 pt-4">{children}</main>
        <footer className="border-t border-line bg-bg">
          <div className="mx-auto max-w-[1280px] px-4 py-4 text-xs text-muted">admin : giniman@gmail.com</div>
        </footer>
        </LangProvider>
      </body>
    </html>
  );
}
