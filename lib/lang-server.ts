import "server-only";
import { cookies, headers } from "next/headers";
import { LANG_COOKIE, langFromHeader, type Lang } from "@/lib/i18n";

/** 지금 요청의 화면 언어: 쿠키(전환 버튼·?lang= 링크) → 브라우저 언어 */
export async function getLang(): Promise<Lang> {
  const c = (await cookies()).get(LANG_COOKIE)?.value;
  if (c === "ko" || c === "en") return c;
  return langFromHeader((await headers()).get("accept-language"));
}
