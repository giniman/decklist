import type { Metadata } from "next";
import { adminLogin } from "@/app/actions";
import { adminPasswordMissing, safeNext } from "@/lib/admin-auth";

export const metadata: Metadata = { title: "관리자 암호" };

/** 관리 화면 처음 들어올 때 암호. 맞으면 이 브라우저에 기억해서 다음부터는 안 물어봅니다(proxy.ts 가 여기로 보냄). */
export default async function AdminLogin({ searchParams }: PageProps<"/admin/login">) {
  const sp = await searchParams;
  const wrong = sp.wrong === "1";
  return (
    <form action={adminLogin} className="mx-auto mt-10 flex max-w-[400px] flex-col gap-3 rounded-xl border border-line bg-surface p-6">
      <h1 className="text-lg font-bold">덱리스트 관리</h1>
      <input type="hidden" name="next" value={safeNext(sp.next)} />
      {/* 브라우저 비밀번호 저장용(숨김) */}
      <input type="text" name="username" value="decklist-admin" autoComplete="username" readOnly hidden />
      <label className="flex flex-col gap-1 text-xs text-muted">관리자 암호
        <input name="password" type="password" required autoFocus autoComplete="current-password"
          className="h-[38px] min-w-0 rounded-lg border border-line bg-surface px-2.5 text-base text-ink" />
      </label>
      {wrong && <p role="alert" className="text-sm text-bad">암호가 맞지 않습니다.</p>}
      {adminPasswordMissing() && <p role="alert" className="text-sm text-warn">관리자 암호가 아직 정해지지 않았습니다. 서버 환경변수 ADMIN_PASSWORD 를 설정해 주세요.</p>}
      <button type="submit" className="rounded-lg bg-accent px-3 py-2 font-semibold text-accent-ink">들어가기</button>
      <p className="text-xs text-muted">한 번 들어가면 이 브라우저에서는 다시 묻지 않습니다.</p>
    </form>
  );
}
