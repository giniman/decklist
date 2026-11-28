import Link from "next/link";
import { connection } from "next/server";
import { getOpenEvents } from "@/lib/dal";
import { formatDeadline } from "@/lib/event";
import { getLang } from "@/lib/lang-server";

export default async function Home() {
  await connection();   // 대회 열기·닫기가 바로 반영되게 요청마다 새로
  const lang = await getLang();
  const events = await getOpenEvents(lang);
  return (
    <div className="mx-auto mt-16 max-w-[560px] rounded-xl border border-line bg-surface p-6">
      <h1 className="text-lg font-bold">{lang === "en" ? "Decklist Submission" : "덱리스트 제출"}</h1>
      {events.length ? (
        <ul className="mt-3 flex flex-col gap-2">
          {events.map((e) => (
            <li key={e.slug}>
              <div className="rounded-lg border border-line px-4 py-3">
                {e.organizer && <p className="text-xs text-muted">{lang === "en" ? "Organizer" : "주최자"}: {e.organizer}</p>}
                <b className="mt-1 block">{lang === "en" ? (e.nameEn || e.name) : (e.nameKo ?? e.name)}</b>
                {lang === "en" && e.nameKo && e.nameEn && <p className="text-sm text-muted">{e.nameKo}</p>}
                <p className="mt-2 text-xs text-muted">{lang === "en" ? "Deadline" : "제출 마감일"}: {e.deadline ? formatDeadline(e.deadline, lang) : (lang === "en" ? "No deadline" : "마감 없음")}</p>
                <Link href={`/e/${e.slug}`} className="mt-3 inline-flex rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-accent-ink">{lang === "en" ? "Go to submission page" : "제출 페이지 가기"}</Link>
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="mt-2 text-muted">{lang === "en" ? "No event is accepting decklists right now." : "지금 덱리스트를 받는 대회가 없습니다."}</p>}
    </div>
  );
}
