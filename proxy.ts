import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_COOKIE, ADMIN_LOGIN, isAdminToken } from "@/lib/admin-auth";
import { LANG_COOKIE } from "@/lib/i18n";

// 주소 앞부분 중 이 사이트가 아는 모양: /, /e/<대회>, /e/<대회>/onsite, /admin/<대회>/<접수 ID>
const KNOWN = /^\/(?:(?:e|admin)(?:\/[a-z0-9-]+)?(?:\/(?:\d+|onsite))?)?/;

export function proxy(request: NextRequest) {
  const url = request.nextUrl.clone();
  let changed = false;

  // 메신저(카톡 등)가 링크 뒤의 괄호·마침표·별표·"에서" 같은 글자까지 주소로 잡는 경우 → 군더더기를 떼고 보냄
  let path = url.pathname;
  try { path = decodeURIComponent(path); } catch { /* 깨진 인코딩은 그대로 */ }
  const head = KNOWN.exec(path)?.[0] ?? "/";
  const rest = path.slice(head.length);
  if (rest && /^[^a-z0-9]/i.test(rest)) { url.pathname = head || "/"; changed = true; }

  // 공지용 ?lang=en / ?lang=ko → 언어를 쿠키에 기억하고 주소에서 뺌 (뒤에 글자가 붙어도 앞 두 글자로 판단)
  const raw = url.searchParams.get("lang")?.toLowerCase() ?? "";
  const lang = raw.startsWith("en") ? "en" : raw.startsWith("ko") ? "ko" : null;
  if (url.searchParams.has("lang")) { url.searchParams.delete("lang"); changed = true; }

  if (changed) {
    const res = NextResponse.redirect(url);
    if (lang) res.cookies.set(LANG_COOKIE, lang, { path: "/", maxAge: 31536000, sameSite: "lax" });
    return res;
  }

  // 관리 화면은 암호를 넣은 브라우저(쿠키)만. 처음이면 암호 화면으로 보내고, 맞으면 원래 주소로 돌아옴
  if (/^\/admin(\/|$)/i.test(path) && path !== ADMIN_LOGIN && !isAdminToken(request.cookies.get(ADMIN_COOKIE)?.value)) {
    const login = new URL(ADMIN_LOGIN, request.url);
    login.searchParams.set("next", path);
    return NextResponse.redirect(login);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/|cards/|favicon.ico|icon.png|apple-icon.png).*)"] };
