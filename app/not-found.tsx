import Link from "next/link";
import { getLang } from "@/lib/lang-server";

/** 없는 주소: 제출 화면으로 가는 버튼(메신저에서 주소가 잘려 들어오는 경우가 많음) */
export default async function NotFound() {
  const en = (await getLang()) === "en";
  return (
    <div className="mx-auto mt-16 max-w-[520px] rounded-xl border border-line bg-surface p-6 text-center">
      <p className="font-num text-3xl font-bold text-muted">404</p>
      <h1 className="mt-2 text-lg font-bold">{en ? "Page not found" : "페이지를 찾을 수 없습니다"}</h1>
      <p className="mt-1 text-sm text-muted">
        {en ? "The link may have been cut off or copied with extra characters." : "링크가 잘렸거나 주소 뒤에 다른 글자가 붙어 들어왔을 수 있습니다."}
      </p>
      <Link href="/" className="mt-5 inline-block rounded-lg bg-accent px-4 py-2 font-semibold text-accent-ink">
        {en ? "Go to decklist submission" : "덱리스트 제출하러 가기"}
      </Link>
    </div>
  );
}
