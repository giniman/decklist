import "server-only";
import { rpc } from "@/lib/dal";
import type { Invite, InviteRow } from "@/lib/invite";

/** 코드로 참가자·지금 덱 불러오기. 쓸 수 없는 코드면 error 에 DB 오류 이름(invite_invalid 등) */
export async function fetchInvite(slug: string, code: string): Promise<{ ok?: Invite; error?: string }> {
  const { data, error } = await rpc("deck_invite_get", { p_slug: slug, p_code: code });
  return error ? { error: error.message } : { ok: data as Invite };
}

/** 관리자: 참가자 한 명의 코드 목록. adminKey = 확인된 관리 화면 쿠키 값 */
export async function listInvites(slug: string, no: number, adminKey: string): Promise<InviteRow[]> {
  const { data, error } = await rpc("deck_list_invites", { p_slug: slug, p_no: no, p_admin: adminKey });
  if (error) throw new Error("현장 제출 코드를 불러오지 못했습니다: " + error.message);
  return (data ?? []) as InviteRow[];
}
