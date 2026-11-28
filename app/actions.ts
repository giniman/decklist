"use server";

import { RULES, buildCatalog, checkDeck, copiesOf, exportText, sum } from "@/lib/deck";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE, ADMIN_LOGIN, ADMIN_MAX_AGE, adminTokenFor, isAdminToken, safeNext } from "@/lib/admin-auth";
import { getCatalog, mariaDb, rpc } from "@/lib/dal";
import { parseRoster } from "@/lib/roster-import";
import { cardStatistics, getRoster, pushToSheet, toSheetRows } from "@/lib/roster";
import { translator, type Lang } from "@/lib/i18n";
import { cleanCode, INVITE_ALPHABET, type Invite, type InviteRow } from "@/lib/invite";
import { fetchInvite } from "@/lib/invites";
import type { Deck, Zone } from "@/lib/types";
import { randomBytes } from "node:crypto";

export type Who = { name: string; riotId: string; tag: string; phone4: string };
export type Confirmed = { no?: number; name: string; riotId: string | null; kind: string | null; updatedAt: string | null; count?: number };

const ERRORS: Record<string, [string, string]> = {
  not_on_roster: ["확정 참가자 명단에서 찾지 못했습니다. 접수할 때 입력한 이름·Riot ID·태그·휴대폰 뒤 4자리를 확인해 주세요.",
    "We couldn't find you on the confirmed player list. Check your registered name, Riot ID, tag, and last four phone digits."],
  unlisted_identity_required: ["명단 외 참가자는 Riot ID와 태그를 모두 입력해 주세요.", "Unlisted participants must enter both their Riot ID and tag."],
  event_closed: ["제출이 마감되었습니다.", "Submissions are closed."],
  event_not_found: ["대회를 찾을 수 없습니다.", "Event not found."],
  invite_invalid: ["현장 제출 코드가 맞지 않거나 기한이 지났습니다. 운영진에게 다시 받아 주세요.", "This on-site code is wrong or has expired. Please ask the staff for a new one."],
  not_admin: ["관리자 확인에 실패했습니다. 관리 화면 암호를 다시 입력해 주세요.", "Admin check failed."],
  bad_expiry: ["코드 기한이 맞지 않습니다.", "Invalid code expiry."],
};
const okLang = (l: unknown): Lang => (l === "en" ? "en" : "ko");
function dbError(m: string, lang: Lang) {
  const { t } = translator(lang), e = ERRORS[Object.keys(ERRORS).find((k) => m.includes(k)) ?? ""];
  return e ? t(e[0], e[1]) : t("처리하지 못했습니다: ", "Something went wrong: ") + m;
}

function checkWho(who: Who, lang: Lang): string | null {
  const { t } = translator(lang);
  if (!who || typeof who.name !== "string" || !who.name.trim() || who.name.length > 60) return t("이름을 입력해 주세요.", "Please enter your name.");
  if (typeof who.phone4 !== "string" || !/^\d{4}$/.test(who.phone4.trim())) return t("휴대폰 번호 뒤 4자리를 숫자로 입력해 주세요.", "Enter the last 4 digits of your phone number.");
  if (typeof who.riotId !== "string" || who.riotId.length > 80) return t("Riot ID는 80자 이내로 입력해 주세요.", "Riot ID must be 80 characters or fewer.");
  if (typeof who.tag !== "string" || who.tag.length > 80) return t("태그는 80자 이내로 입력해 주세요.", "Tag must be 80 characters or fewer.");
  return null;
}

const cleanZone = (z: Zone): Zone =>
  Object.fromEntries(Object.entries(z ?? {}).filter(([k, n]) => typeof k === "string" && k.length < 20 && Number.isInteger(n) && n > 0 && n < 100));

/** 덱 제출(이미 냈으면 덮어씀). 대회 규격을 모두 충족한 덱만 받습니다. */
export async function submitDeck(slug: string, who: Who, deck: Deck, langIn?: Lang): Promise<{ error?: string; ok?: Confirmed }> {
  const lang = okLang(langIn);
  const bad = checkWho(who, lang);
  if (bad) return { error: bad };
  const ready = await prepareDeck(deck, lang);
  if ("error" in ready) return ready;
  const { data, error } = await rpc("submit_deck", { p_slug: slug, p_name: who.name.trim(), p_riot_id: who.riotId.trim(), p_tag: who.tag.trim().replace(/^#/, ""), p_phone4: who.phone4.trim(), ...ready });
  if (error) return { error: dbError(error.message, lang) };
  return { ok: afterSubmit(slug, data as Confirmed) };
}

/** 대회 당일 현장 제출: 관리자가 만든 코드로(마감과 상관없이 코드 기한 안에서). 덱 검사는 보통 제출과 같음 */
export async function submitDeckOnsite(slug: string, code: string, deck: Deck, langIn?: Lang): Promise<{ error?: string; ok?: Confirmed }> {
  const lang = okLang(langIn), c = cleanCode(code);
  if (!c) return { error: dbError("invite_invalid", lang) };
  const ready = await prepareDeck(deck, lang);
  if ("error" in ready) return ready;
  const { data, error } = await rpc("deck_invite_submit", { p_slug: slug, p_code: c, ...ready });
  if (error) return { error: dbError(error.message, lang) };
  return { ok: afterSubmit(slug, data as Confirmed) };
}

/** 현장 제출 화면: 코드로 참가자와 지금 제출된 덱 다시 불러오기 */
export async function checkInvite(slug: string, code: string, langIn?: Lang): Promise<{ error?: string; ok?: Invite }> {
  const lang = okLang(langIn), c = cleanCode(code);
  if (!c) return { error: dbError("invite_invalid", lang) };
  const r = await fetchInvite(slug, c);
  return r.error ? { error: dbError(r.error, lang) } : { ok: r.ok };
}

/** 관리자: 참가자 한 명에게 현장 제출 코드 만들기. 기한 = 오늘(한국 시각) 23:59, 다만 적어도 3시간 */
export async function createInvite(slug: string, no: number): Promise<{ error?: string; ok?: InviteRow }> {
  const key = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!isAdminToken(key)) return { error: "관리자 암호를 먼저 입력해 주세요." };
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
  const expires = new Date(Math.max(Date.parse(`${today}T23:59:59+09:00`), Date.now() + 3 * 3600_000)).toISOString();
  for (let k = 0; k < 3; k++) {   // 코드가 겹치면(드묾) 새로 만들어 다시
    const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => INVITE_ALPHABET[b % 32]).join("");
    const { data, error } = await rpc("deck_create_invite", { p_slug: slug, p_no: no, p_code: code, p_expires: expires, p_admin: key });
    if (!error) { revalidatePath(`/admin/${slug}/${no}`); return { ok: data as InviteRow }; }
    if (!/duplicate key|duplicate entry|deck_invites_pkey/i.test(error.message)) return { error: dbError(error.message, "ko") };
  }
  return { error: "코드를 만들지 못했습니다. 다시 눌러 주세요." };
}

/** 관리자: 현장 제출 코드 취소 */
export async function revokeInvite(slug: string, no: number, code: string): Promise<{ error?: string; ok?: boolean }> {
  const key = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!isAdminToken(key)) return { error: "관리자 암호를 먼저 입력해 주세요." };
  const { data, error } = await rpc("deck_revoke_invite", { p_slug: slug, p_code: cleanCode(code), p_admin: key });
  if (error) return { error: dbError(error.message, "ko") };
  revalidatePath(`/admin/${slug}/${no}`);
  return { ok: !!data };
}

/** 제출이 끝난 뒤: 응답을 먼저 보내고, 뒤에서 구글 시트의 그 참가자 줄을 갱신합니다(시트가 느리거나 실패해도 제출은 이미 끝남) */
function afterSubmit(slug: string, ok: Confirmed): Confirmed {
  after(async () => {
    const roster = await getRoster(slug).catch(() => null);
    if (!roster) return;
    const stats = await cardStatistics(roster.rows);
    if (ok.no == null) {
      const r = await pushToSheet(slug, "replace", await toSheetRows(slug, roster.rows), stats);
      if (!r.ok && !r.skipped) console.error("시트 반영 실패:", r.error);
      return;
    }
    const row = roster.rows.find((r) => r.no === ok.no);
    if (!row) return;
    const r = await pushToSheet(slug, "upsert", await toSheetRows(slug, [row]), stats);
    if (!r.ok && !r.skipped) console.error("시트 반영 실패:", r.error);
  });
  revalidatePath("/admin", "layout");
  return ok;
}

/** 보낸 덱을 정리하고 대회 규격 검사. 통과하면 DB 함수에 넘길 덱(p_deck)과 덱리스트 텍스트(p_text) */
async function prepareDeck(deck: Deck, lang: Lang): Promise<{ error: string } | { p_deck: Record<string, unknown>; p_text: string }> {
  const { t } = translator(lang);
  const cat = buildCatalog(await getCatalog());                 // 덱리스트 텍스트·시트는 한국어 기준
  const catView = lang === "ko" ? cat : buildCatalog(await getCatalog(lang));   // 오류 메시지의 카드 이름은 보는 언어로
  const d: Deck = {
    id: "submit", updatedAt: "", name: String(deck?.name ?? "").slice(0, 80),
    legendId: typeof deck?.legendId === "string" ? deck.legendId : null, championId: typeof deck?.championId === "string" ? deck.championId : null,
    battlefields: Array.isArray(deck?.battlefields) ? deck.battlefields.filter((x) => typeof x === "string").slice(0, 10) : [],
    main: cleanZone(deck?.main), runes: cleanZone(deck?.runes), side: cleanZone(deck?.side),
  };
  // 화면의 덱 검사 + 화면에서는 애초에 못 만드는 경우(직접 보낸 요청)까지 서버에서 한 번 더
  const type = (id: string) => cat.byId.get(id)?.type;
  const extra: string[] = [];
  const ids = [...Object.keys(d.main), ...Object.keys(d.side), ...Object.keys(d.runes), ...d.battlefields, ...(d.legendId ? [d.legendId] : []), ...(d.championId ? [d.championId] : [])];
  if (ids.some((id) => !cat.byId.has(id))) extra.push(t("없는 카드가 들어 있습니다", "Contains an unknown card"));
  if ([...Object.keys(d.main), ...Object.keys(d.side)].some((id) => copiesOf(d, id) > RULES.copies)) extra.push(t(`같은 카드는 ${RULES.copies}장까지`, `Up to ${RULES.copies} copies of a card`));
  if (sum(d.side) > RULES.side) extra.push(t(`사이드보드는 ${RULES.side}장까지`, `Sideboard up to ${RULES.side} cards`));
  if (Object.keys(d.runes).some((id) => type(id) !== "룬") || d.battlefields.some((id) => type(id) !== "전장") || new Set(d.battlefields).size !== d.battlefields.length
    || (d.legendId && type(d.legendId) !== "전설")) extra.push(t("카드 종류가 맞지 않는 칸이 있습니다", "A card is in the wrong section"));
  const failed = [...checkDeck(d, catView, lang).filter((c) => !c.ok), ...extra.map((text) => ({ text }))];
  if (failed.length) return { error: t("덱이 대회 규격에 맞지 않습니다: ", "Your deck doesn't meet the event rules: ") + failed.map((c) => c.text).join(" · ") + t(" 상단의 '덱'을 클릭하여 규격에 맞게 수정해주십시오.", " Click 'Deck' at the top and edit your deck to meet the rules.") };
  return {
    p_deck: { name: d.name, legendId: d.legendId, championId: d.championId, battlefields: d.battlefields, main: d.main, runes: d.runes, side: d.side },
    p_text: exportText(d, cat),
  };
}

/** 관리 화면 암호 확인 → 맞으면 이 브라우저에 1년 기억하고 원래 보던 관리 화면으로 */
export async function adminLogin(formData: FormData) {
  const next = safeNext(formData.get("next"));
  const token = await adminTokenFor(String(formData.get("password") ?? ""));
  if (!token) redirect(`${ADMIN_LOGIN}?next=${encodeURIComponent(next)}&wrong=1`);
  // Apache 프록시 뒤의 실제 접속 프로토콜 기준으로 Secure 쿠키를 설정한다.
  // 인증서 연결 전 HTTP 운영 환경에서는 Secure 쿠키를 보내지 않아야 로그인 상태가 유지된다.
  const https = ((await headers()).get("x-forwarded-proto") ?? "").split(",")[0].trim() === "https";
  (await cookies()).set(ADMIN_COOKIE, token, { httpOnly: true, secure: https, sameSite: "lax", path: "/", maxAge: ADMIN_MAX_AGE });
  redirect(next);
}

/** 관리 화면의 "시트 전체 다시 쓰기": DB 기준으로 시트의 "덱리스트 제출" 탭 전체와 명단 링크를 다시 맞춥니다. */
export async function resyncSheet(slug: string): Promise<{ error?: string; count?: number }> {
  if (!isAdminToken((await cookies()).get(ADMIN_COOKIE)?.value)) return { error: "관리자 암호를 먼저 입력해 주세요." };
  const roster = await getRoster(slug);
  if (!roster) return { error: "대회를 찾을 수 없습니다." };
  const r = await pushToSheet(slug, "replace", await toSheetRows(slug, roster.rows), await cardStatistics(roster.rows));
  return r.ok ? { count: roster.rows.length } : { error: r.error ?? "시트에 쓰지 못했습니다." };
}

/** 이름 + 뒤 4자리로 내가 낸 덱 불러오기 */
export async function loadMySubmission(slug: string, who: Who, langIn?: Lang): Promise<{ error?: string; ok?: Confirmed & { deck: Omit<Deck, "id" | "updatedAt"> | null } }> {
  const lang = okLang(langIn);
  const bad = checkWho(who, lang);
  if (bad) return { error: bad };
  const { data, error } = await rpc("get_my_submission", { p_slug: slug, p_name: who.name.trim(), p_riot_id: who.riotId.trim(), p_tag: who.tag.trim().replace(/^#/, ""), p_phone4: who.phone4.trim() });
  if (error) return { error: dbError(error.message, lang) };
  return { ok: data as Confirmed & { deck: Omit<Deck, "id" | "updatedAt"> | null } };
}

// ── 대회 설정(/admin/setup) ──

const SETUP_ERRORS: Record<string, string> = {
  bad_slug: "주소는 영문 소문자 · 숫자 · 하이픈(-)으로 2~40자, 첫 글자는 영문이나 숫자여야 합니다(login · setup 은 못 씀).",
  bad_name: "대회 이름은 1~80자여야 합니다.",
  bad_deadline: "마감 시각을 읽지 못했습니다.",
  bad_sheet_url: "스프레드시트 연동 URL은 https:// 주소여야 합니다.",
  slug_taken: "같은 주소의 대회가 이미 있습니다.",
  event_not_found: "대회를 찾을 수 없습니다.",
  same_person: "이름과 휴대폰 뒤 4자리가 둘 다 같은 사람이 있습니다(한 명만 제출할 수 있게 됨). 이름 뒤에 구분 글자를 붙여 주세요",
};
const setupError = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e), k = Object.keys(SETUP_ERRORS).find((x) => m.startsWith(x));
  return { error: k ? SETUP_ERRORS[k] + m.slice(k.length) : "처리하지 못했습니다: " + m };
};
/** 관리자 쿠키 확인 뒤 저장소를 돌려줌 */
async function setupDb(): Promise<{ db: Awaited<ReturnType<typeof mariaDb>> | null; error?: string }> {
  if (!isAdminToken((await cookies()).get(ADMIN_COOKIE)?.value)) return { db: null, error: "관리자 암호를 먼저 입력해 주세요." };
  return { db: await mariaDb() };
}

export type EventForm = { slug: string; name: string; nameEn: string; organizer: string; deadline: string; isOpen: boolean; allowUnlisted: boolean; sheetUrl: string; sheetSecret: string };

/** 대회 만들기(original = null) · 고치기. deadline 은 한국 시각 "YYYY-MM-DDTHH:MM"(비우면 마감 없음) */
export async function saveEvent(original: string | null, form: EventForm): Promise<{ error?: string; ok?: true }> {
  const s = await setupDb();
  if (!s.db) return s;
  const deadline = String(form?.deadline ?? "").trim();
  if (deadline && !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(deadline)) return setupError(new Error("bad_deadline"));
  try {
    await s.db.saveEvent(typeof original === "string" ? original : null, {
      slug: String(form?.slug ?? "").trim(), name: String(form?.name ?? "").trim(), nameEn: String(form?.nameEn ?? "").trim() || null, organizer: String(form?.organizer ?? "").trim() || null,
      deadline: deadline ? `${deadline}:00+09:00` : null, isOpen: !!form?.isOpen,
      allowUnlisted: !!form?.allowUnlisted,
      sheetUrl: String(form?.sheetUrl ?? "").trim() || null, sheetSecret: String(form?.sheetSecret ?? "").trim() || null,
    });
  } catch (e) { return setupError(e); }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** 대회별 외부 덱 조회 키 생성 또는 교체 */
export async function generateExternalApiKey(slug: string): Promise<{ error?: string; ok?: { key: string } }> {
  if (!isAdminToken((await cookies()).get(ADMIN_COOKIE)?.value)) return { error: "관리자 암호를 먼저 입력해 주세요." };
  const key = randomBytes(32).toString("hex");
  try { await (await mariaDb()).setExternalApiKey(String(slug), key); }
  catch (e) { return setupError(e); }
  revalidatePath("/admin/setup");
  return { ok: { key } };
}

/** 명단 붙여넣기. replace = true 면 목록에 없는 사람은 지움(그 사람의 제출도) */
export async function importRoster(slug: string, text: string, replace: boolean): Promise<{ error?: string; ok?: { added: number; updated: number; removed: number; total: number } }> {
  const s = await setupDb();
  if (!s.db) return s;
  const { rows, errors } = parseRoster(String(text ?? "").slice(0, 2_000_000));
  if (errors.length) return { error: errors.slice(0, 8).join("\n") + (errors.length > 8 ? `\n… 외 ${errors.length - 8}건` : "") };
  try {
    const ok = await s.db.importRoster(String(slug), rows, replace === true);
    revalidatePath("/admin", "layout");
    return { ok };
  } catch (e) { return setupError(e); }
}

/** 대회 삭제(명단 · 제출 · 현장 코드까지) */
export async function deleteEvent(slug: string): Promise<{ error?: string; ok?: true }> {
  const s = await setupDb();
  if (!s.db) return s;
  if (!await s.db.deleteEvent(String(slug))) return setupError(new Error("event_not_found"));
  revalidatePath("/", "layout");
  return { ok: true };
}

/** 기존 카드 데이터를 관리자 권한으로 수정합니다. 신규 카드 등록은 제공하지 않습니다. */
export async function updateCardData(id: string, value: Record<string, unknown>): Promise<{ error?: string; ok?: true }> {
  if (!isAdminToken((await cookies()).get(ADMIN_COOKIE)?.value)) return { error: "관리자 암호를 먼저 입력해 주세요." };
  const text = (key: string, max: number) => typeof value[key] === "string" ? String(value[key]).trim().slice(0, max) : "";
  const num = (key: string) => { const v = String(value[key] ?? "").trim(); return v && /^-?\d+$/.test(v) ? Number(v) : null; };
  const list = (key: string) => typeof value[key] === "string" ? String(value[key]).split(",").map((x) => x.trim()).filter(Boolean).slice(0, 20) : [];
  const card = { name: text("name", 160), nameEn: text("nameEn", 160), type: text("type", 24), supertype: text("supertype", 32), rarity: text("rarity", 24), text: text("text", 10000),
    domains: list("domains"), tags: list("tags"), energy: num("energy"), power: num("power"), might: num("might"), banned: value.banned === true };
  if (!id || !card.name || !card.type || !card.text) return { error: "카드 이름·종류·효과를 입력해 주세요." };
  try { await (await mariaDb()).updateCardData(id, card); }
  catch (e) { return { error: e instanceof Error && e.message === "card_not_found" ? "카드를 찾을 수 없습니다." : "카드 정보를 저장하지 못했습니다." }; }
  revalidatePath("/admin/cards"); revalidatePath("/e", "layout");
  return { ok: true };
}
