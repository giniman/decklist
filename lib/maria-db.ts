import "server-only";
import mysql, { type Pool, type PoolConnection, type RowDataPacket } from "mysql2/promise";
import CARD_DATA from "@/lib/cards.json";
import { normName, type RosterInput } from "@/lib/roster-import";
import { isAdminToken } from "@/lib/admin-auth";

type EventRow = RowDataPacket & { id: number; slug: string; name: string; name_en: string | null; organizer: string | null; external_api_key: string | null; deadline: string | null; is_open: number; allow_unlisted: number; sheet_url: string | null; sheet_secret: string | null; created_at: string };
type PlayerRow = RowDataPacket & { id: number; event_id: number; roster_no: number; name: string; riot_id: string | null; tag: string | null; phone4: string; kind: string | null; is_confirmed: number };
type SubmissionRow = RowDataPacket & { participant_id: number; deck_name: string | null; legend_id: string | null; champion_id: string | null; battlefields: unknown; main: unknown; runes: unknown; side: unknown; deck_text: string; submit_count: number; created_at: string; updated_at: string };
type InviteRow = RowDataPacket & { code: string; participant_id: number; created_at: string; expires_at: string; revoked: number; used_count: number; used_at: string | null };
type Args = Record<string, unknown>;

let pool: Pool | undefined;
let ready: Promise<void> | undefined;
const mysqlPool = () => pool ??= mysql.createPool({
  host: process.env.DB_HOST || "localhost", port: Number(process.env.DB_PORT || 3306),
  database: process.env.DB_NAME, user: process.env.DB_USER, password: process.env.DB_PASSWORD,
  waitForConnections: true, connectionLimit: 10, queueLimit: 0, timezone: "Z", charset: "utf8mb4",
  dateStrings: true, enableKeepAlive: true,
});
const now = () => new Date().toISOString();
const decode = <T>(v: unknown, fallback: T): T => {
  if (typeof v === "string") { try { return JSON.parse(v) as T; } catch { return fallback; } }
  return (v as T) ?? fallback;
};
const fail = (code: string): never => { throw new Error(code); };
const accepting = (e: EventRow) => !!e.is_open && (!e.deadline || Date.parse(e.deadline) > Date.now());
const adminOK = (token: string) => isAdminToken(token);

async function init() {
  const p = mysqlPool();
  const schema = [
    `CREATE TABLE IF NOT EXISTS deck_events (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, slug VARCHAR(40) NOT NULL UNIQUE,
      name VARCHAR(80) NOT NULL, name_en VARCHAR(80) NULL, organizer VARCHAR(160) NULL, external_api_key CHAR(64) NULL, deadline VARCHAR(40) NULL,
      is_open TINYINT(1) NOT NULL DEFAULT 1, allow_unlisted TINYINT(1) NOT NULL DEFAULT 0, sheet_url TEXT NULL, sheet_secret VARCHAR(255) NULL,
      created_at VARCHAR(40) NOT NULL, INDEX deck_events_created_idx(created_at)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS deck_participants (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, event_id BIGINT UNSIGNED NOT NULL,
      roster_no INT UNSIGNED NOT NULL, name VARCHAR(60) NOT NULL, riot_id VARCHAR(80) NULL,
      tag VARCHAR(80) NULL, phone4 CHAR(4) NOT NULL, kind VARCHAR(30) NULL, is_confirmed TINYINT(1) NOT NULL DEFAULT 1,
      UNIQUE KEY deck_participant_no(event_id, roster_no),
      CONSTRAINT deck_participant_event_fk FOREIGN KEY(event_id) REFERENCES deck_events(id) ON DELETE CASCADE,
      INDEX deck_participant_lookup(event_id, phone4)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS deck_submissions (
      participant_id BIGINT UNSIGNED NOT NULL PRIMARY KEY, deck_name VARCHAR(80) NULL, legend_id VARCHAR(32) NULL,
      champion_id VARCHAR(32) NULL, battlefields JSON NOT NULL, main JSON NOT NULL, runes JSON NOT NULL, side JSON NOT NULL,
      deck_text MEDIUMTEXT NOT NULL, submit_count INT UNSIGNED NOT NULL DEFAULT 1,
      created_at VARCHAR(40) NOT NULL, updated_at VARCHAR(40) NOT NULL,
      CONSTRAINT deck_submission_player_fk FOREIGN KEY(participant_id) REFERENCES deck_participants(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS deck_invites (
      code CHAR(6) PRIMARY KEY, participant_id BIGINT UNSIGNED NOT NULL, created_at VARCHAR(40) NOT NULL,
      expires_at VARCHAR(40) NOT NULL, revoked TINYINT(1) NOT NULL DEFAULT 0, used_count INT UNSIGNED NOT NULL DEFAULT 0,
      used_at VARCHAR(40) NULL, CONSTRAINT deck_invite_player_fk FOREIGN KEY(participant_id) REFERENCES deck_participants(id) ON DELETE CASCADE,
      INDEX deck_invite_player_idx(participant_id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS cards (
      id VARCHAR(32) PRIMARY KEY, no VARCHAR(32) NOT NULL, set_code VARCHAR(12) NOT NULL, name_ko VARCHAR(160) NOT NULL,
      name_en VARCHAR(160) NOT NULL DEFAULT '', rarity VARCHAR(24) NOT NULL DEFAULT '', type VARCHAR(24) NOT NULL DEFAULT '',
      supertype VARCHAR(32) NOT NULL DEFAULT '', domains JSON NULL, energy INT NULL, power INT NULL, might INT NULL, tags JSON NULL,
      text_ko MEDIUMTEXT NOT NULL, banned TINYINT(1) NOT NULL DEFAULT 0, group_id VARCHAR(32) NOT NULL, sort INT NOT NULL DEFAULT 0,
      INDEX cards_sort_idx(sort), INDEX cards_name_idx(name_ko)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  ];
  for (const sql of schema) await p.query(sql);
  await p.query("ALTER TABLE deck_events ADD COLUMN IF NOT EXISTS allow_unlisted TINYINT(1) NOT NULL DEFAULT 0");
  await p.query("ALTER TABLE deck_events ADD COLUMN IF NOT EXISTS organizer VARCHAR(160) NULL");
  await p.query("ALTER TABLE deck_events ADD COLUMN IF NOT EXISTS external_api_key CHAR(64) NULL");
  await p.query("ALTER TABLE deck_participants ADD COLUMN IF NOT EXISTS is_confirmed TINYINT(1) NOT NULL DEFAULT 1");
  const cards = CARD_DATA as Array<Record<string, unknown>>;
  const values = cards.map((c) => [c.id, c.no, c.set_code, c.name_ko, c.name_en ?? "", c.rarity ?? "", c.type ?? "", c.supertype ?? "",
    JSON.stringify(c.domains ?? []), c.energy ?? null, c.power ?? null, c.might ?? null, JSON.stringify(c.tags ?? []), c.text_ko ?? "", c.banned ? 1 : 0, c.group_id ?? c.id, c.sort ?? 0]);
  // 누락된 원본 카드만 보충하고 기존 관리 화면에서 수정한 값은 덮어쓰지 않습니다.
  if (values.length) await p.query("INSERT IGNORE INTO cards (id,no,set_code,name_ko,name_en,rarity,type,supertype,domains,energy,power,might,tags,text_ko,banned,group_id,sort) VALUES ?", [values] as never[]);
}
const db = async () => { ready ??= init(); await ready; return mysqlPool(); };
const q = async <T extends RowDataPacket[]>(sql: string, values: unknown[] = []) => (await (await db()).execute<T>(sql, values as never[]))[0];
const one = async <T extends RowDataPacket>(sql: string, values: unknown[] = []) => (await q<T[]>(sql, values))[0];
async function transaction<T>(fn: (c: PoolConnection) => Promise<T>): Promise<T> {
  const p = await db(), c = await p.getConnection();
  await c.beginTransaction();
  try { const result = await fn(c); await c.commit(); return result; }
  catch (e) { await c.rollback(); throw e; } finally { c.release(); }
}
const eBySlug = (slug: string) => one<EventRow>("SELECT * FROM deck_events WHERE slug=?", [slug]);
const pByNo = (slug: string, no: number) => one<PlayerRow>("SELECT p.* FROM deck_participants p JOIN deck_events e ON e.id=p.event_id WHERE e.slug=? AND p.roster_no=?", [slug, no]);
const submission = (id: number) => one<SubmissionRow>("SELECT * FROM deck_submissions WHERE participant_id=?", [id]);
const deckJson = (s?: Pick<SubmissionRow, "deck_name" | "legend_id" | "champion_id" | "battlefields" | "main" | "runes" | "side" | "updated_at"> | null) => s ? { name: s.deck_name ?? "", legendId: s.legend_id, championId: s.champion_id,
  battlefields: decode<string[]>(s.battlefields, []), main: decode<Record<string, number>>(s.main, {}), runes: decode<Record<string, number>>(s.runes, {}), side: decode<Record<string, number>>(s.side, {}) } : null;
const confirmed = (p: PlayerRow, s: SubmissionRow) => ({ no: p.roster_no, name: p.name, riotId: p.riot_id, kind: p.is_confirmed ? p.kind : "명단 외", updatedAt: s.updated_at, count: s.submit_count });
const inviteJson = (i: InviteRow) => ({ code: i.code, createdAt: i.created_at, expiresAt: i.expires_at, revoked: !!i.revoked, usedCount: i.used_count, usedAt: i.used_at });
async function findParticipant(slug: string, name: string, riotId: string, tag: string, phone4: string) {
  const rows = await q<PlayerRow[]>("SELECT p.* FROM deck_participants p JOIN deck_events e ON e.id=p.event_id WHERE e.slug=? AND p.phone4=? ORDER BY p.roster_no", [slug, phone4.trim()]);
  const norm = (v: string | null) => (v ?? "").trim().toLowerCase();
  const normTag = (v: string | null) => norm(v).replace(/^#/, "");
  return rows.find((p) => normName(p.name) === normName(name) && norm(p.riot_id) === norm(riotId) && normTag(p.tag) === normTag(tag));
}
type DeckIn = { name?: unknown; legendId?: unknown; championId?: unknown; battlefields?: unknown; main?: unknown; runes?: unknown; side?: unknown };
const str = (v: unknown) => typeof v === "string" && v ? v : null;
async function saveDeck(c: PoolConnection, p: PlayerRow, deck: DeckIn, text: string) {
  const t = now();
  await c.execute(`INSERT INTO deck_submissions(participant_id,deck_name,legend_id,champion_id,battlefields,main,runes,side,deck_text,submit_count,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,1,?,?) ON DUPLICATE KEY UPDATE deck_name=VALUES(deck_name),legend_id=VALUES(legend_id),champion_id=VALUES(champion_id),
    battlefields=VALUES(battlefields),main=VALUES(main),runes=VALUES(runes),side=VALUES(side),deck_text=VALUES(deck_text),submit_count=submit_count+1,updated_at=VALUES(updated_at)`,
  [p.id, str(deck.name), str(deck.legendId), str(deck.championId), JSON.stringify(deck.battlefields ?? []), JSON.stringify(deck.main ?? {}), JSON.stringify(deck.runes ?? {}), JSON.stringify(deck.side ?? {}), text, t, t]);
  const [rows] = await c.execute<SubmissionRow[]>("SELECT * FROM deck_submissions WHERE participant_id=?", [p.id]);
  return rows[0];
}
async function createUnlistedParticipant(c: PoolConnection, event: EventRow, name: string, riotId: string, tag: string, phone4: string) {
  const [rows] = await c.execute<RowDataPacket[]>("SELECT COALESCE(MAX(roster_no),99999)+1 AS next_no FROM deck_participants WHERE event_id=?", [event.id]);
  const no = Number(rows[0]?.next_no ?? 100000);
  if (!Number.isInteger(no) || no > 4294967295) fail("participant_id_exhausted");
  const [result] = await c.execute("INSERT INTO deck_participants(event_id,roster_no,name,riot_id,tag,phone4,kind,is_confirmed) VALUES(?,?,?,?,?,?,?,0)", [event.id, no, name, riotId || null, tag || null, phone4, "명단 외"]);
  const [players] = await c.execute<PlayerRow[]>("SELECT * FROM deck_participants WHERE id=?", [(result as { insertId: number }).insertId]);
  return players[0];
}
async function inviteOf(slug: string, rawCode: unknown) {
  const code = String(rawCode ?? "").trim().toUpperCase();
  const i = await one<InviteRow>("SELECT * FROM deck_invites WHERE code=?", [code]);
  if (!i || i.revoked || Date.parse(i.expires_at) <= Date.now()) fail("invite_invalid");
  const p = await one<PlayerRow>("SELECT p.* FROM deck_participants p JOIN deck_events e ON e.id=p.event_id WHERE p.id=? AND e.slug=?", [i.participant_id, slug]);
  if (!p) fail("invite_invalid");
  return { p, i };
}

const FN: Record<string, (a: Args) => Promise<unknown>> = {
  async submit_deck(a) {
    return transaction(async (c) => {
      const e = await one<EventRow>("SELECT * FROM deck_events WHERE slug=? FOR UPDATE", [String(a.p_slug)]);
      if (!e) fail("event_not_found"); if (!accepting(e)) fail("event_closed");
      const name = String(a.p_name).trim(), riotId = String(a.p_riot_id ?? "").trim(), tag = String(a.p_tag ?? "").trim().replace(/^#/, ""), phone4 = String(a.p_phone4).trim();
      let p = await findParticipant(String(a.p_slug), name, riotId, tag, phone4);
      if (!p && e.allow_unlisted) {
        if (!riotId || !tag) fail("unlisted_identity_required");
        p = await createUnlistedParticipant(c, e, name, riotId, tag, phone4);
      }
      const participant = p ?? fail("not_on_roster");
      const s = await saveDeck(c, participant, a.p_deck as DeckIn, String(a.p_text)); return confirmed(participant, s!);
    });
  },
  async get_my_submission(a) {
    const slug = String(a.p_slug), name = String(a.p_name).trim(), riotId = String(a.p_riot_id ?? "").trim(), tag = String(a.p_tag ?? "").trim().replace(/^#/, ""), phone4 = String(a.p_phone4).trim();
    const p = await findParticipant(slug, name, riotId, tag, phone4);
    if (p) { const s = await submission(p.id); return { name: p.name, riotId: p.riot_id, kind: p.kind, tag: p.tag, updatedAt: s?.updated_at ?? null, deck: deckJson(s) }; }
    const e = await eBySlug(slug); if (!e) fail("event_not_found");
    if (!e.allow_unlisted) fail("not_on_roster");
    return { name, riotId, kind: "명단 외", tag, updatedAt: null, deck: null };
  },
  async deck_public_roster(a) {
    const e = await eBySlug(String(a.p_slug)); if (!e) return { event: null, rows: [] };
    const players = await q<PlayerRow[]>("SELECT * FROM deck_participants WHERE event_id=? ORDER BY roster_no", [e.id]);
    const subs = await q<SubmissionRow[]>("SELECT s.* FROM deck_submissions s JOIN deck_participants p ON p.id=s.participant_id WHERE p.event_id=?", [e.id]);
    const byPlayer = new Map(subs.map((s) => [s.participant_id, s]));
    return { event: { slug: e.slug, name: e.name, deadline: e.deadline, isOpen: !!e.is_open, accepting: accepting(e), allowUnlisted: !!e.allow_unlisted }, rows: players.map((p) => {
      const s = byPlayer.get(p.id); return { no: p.roster_no, name: p.name, riotId: p.riot_id, tag: p.tag, kind: p.kind, isConfirmed: !!p.is_confirmed,
        sub: s ? { deckName: s.deck_name, legendId: s.legend_id, championId: s.champion_id, battlefields: decode(s.battlefields, []), main: decode(s.main, {}), runes: decode(s.runes, {}), side: decode(s.side, {}), text: s.deck_text, count: s.submit_count, createdAt: s.created_at, updatedAt: s.updated_at } : null };
    }) };
  },
  async deck_invite_get(a) { const { p, i } = await inviteOf(String(a.p_slug), a.p_code), s = await submission(p.id); return { no: p.roster_no, name: p.name, riotId: p.riot_id, tag: p.tag, kind: p.kind, expiresAt: i.expires_at, updatedAt: s?.updated_at ?? null, count: s?.submit_count ?? null, deck: deckJson(s) }; },
  async deck_invite_submit(a) { return transaction(async (c) => { const { p, i } = await inviteOf(String(a.p_slug), a.p_code); const s = await saveDeck(c, p, a.p_deck as DeckIn, String(a.p_text)); await c.execute("UPDATE deck_invites SET used_count=used_count+1,used_at=? WHERE code=?", [now(), i.code]); return confirmed(p, s!); }); },
  async deck_create_invite(a) {
    if (!adminOK(String(a.p_admin ?? ""))) fail("not_admin");
    const exp = new Date(String(a.p_expires)); const code = String(a.p_code ?? "").trim().toUpperCase();
    if (!(exp.getTime() > Date.now()) || exp.getTime() > Date.now() + 7 * 86400000) fail("bad_expiry");
    if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) fail("bad_code");
    const p = await pByNo(String(a.p_slug), Number(a.p_no)); if (!p) fail("not_on_roster");
    await (await db()).execute("INSERT INTO deck_invites(code,participant_id,created_at,expires_at) VALUES(?,?,?,?)", [code, p.id, now(), exp.toISOString()]);
    return inviteJson((await one<InviteRow>("SELECT * FROM deck_invites WHERE code=?", [code]))!);
  },
  async deck_list_invites(a) { if (!adminOK(String(a.p_admin ?? ""))) fail("not_admin"); const p = await pByNo(String(a.p_slug), Number(a.p_no)); return p ? (await q<InviteRow[]>("SELECT * FROM deck_invites WHERE participant_id=? ORDER BY created_at DESC", [p.id])).map(inviteJson) : []; },
  async deck_revoke_invite(a) { if (!adminOK(String(a.p_admin ?? ""))) fail("not_admin"); const [r] = await (await db()).execute("UPDATE deck_invites i JOIN deck_participants p ON p.id=i.participant_id JOIN deck_events e ON e.id=p.event_id SET i.revoked=1 WHERE i.code=? AND e.slug=?", [String(a.p_code), String(a.p_slug)]); return (r as { affectedRows: number }).affectedRows > 0; },
};

export async function localRpc(name: string, args: Args) {
  try { const f = FN[name] ?? fail("unknown_function: " + name); return { data: await f(args), error: null }; }
  catch (e) { return { data: null, error: { message: e instanceof Error ? e.message : String(e) } }; }
}

export type LocalEvent = { slug: string; name: string; name_en: string | null; organizer: string | null; deadline: string | null; is_open: boolean; allow_unlisted: boolean; sheet_url?: string | null };
const eventView = (e: EventRow): LocalEvent => ({ slug: e.slug, name: e.name, name_en: e.name_en, organizer: e.organizer, deadline: e.deadline, is_open: !!e.is_open, allow_unlisted: !!e.allow_unlisted, sheet_url: e.sheet_url });
export const listEvents = async () => (await q<EventRow[]>("SELECT * FROM deck_events ORDER BY created_at DESC,id DESC")).map(eventView);
export const getEvent = async (slug: string) => { const e = await eBySlug(slug); return e ? eventView(e) : null; };
export const listEventSummaries = async () => q<(EventRow & RowDataPacket)[]>(`SELECT e.*,(SELECT COUNT(*) FROM deck_participants p WHERE p.event_id=e.id) participants,
  (SELECT COUNT(*) FROM deck_submissions s JOIN deck_participants p ON p.id=s.participant_id WHERE p.event_id=e.id) submissions FROM deck_events e ORDER BY e.created_at DESC,e.id DESC`);
export async function setExternalApiKey(slug: string, key: string) {
  const [result] = await (await db()).execute("UPDATE deck_events SET external_api_key=? WHERE slug=?", [key, slug]);
  if (!(result as { affectedRows: number }).affectedRows) fail("event_not_found");
}
export async function findExternalDeck(slug: string, key: string, riotId: string, tag: string) {
  const row = await one<RowDataPacket & { name: string; riot_id: string | null; tag: string | null; deck_name: string | null; legend_id: string | null; champion_id: string | null; battlefields: unknown; main: unknown; runes: unknown; side: unknown; deck_text: string; submit_count: number; created_at: string; updated_at: string }>(
    `SELECT p.name,p.riot_id,p.tag,s.deck_name,s.legend_id,s.champion_id,s.battlefields,s.main,s.runes,s.side,s.deck_text,s.submit_count,s.created_at,s.updated_at
     FROM deck_events e JOIN deck_participants p ON p.event_id=e.id JOIN deck_submissions s ON s.participant_id=p.id
     WHERE e.slug=? AND e.external_api_key=? AND LOWER(TRIM(p.riot_id))=LOWER(TRIM(?))
       AND LOWER(TRIM(LEADING '#' FROM p.tag))=LOWER(TRIM(LEADING '#' FROM ?))
     ORDER BY s.updated_at DESC,s.participant_id DESC LIMIT 1`, [slug, key, riotId, tag]);
  if (!row) return null;
  return { name: row.name, riotId: row.riot_id, tag: row.tag, count: row.submit_count, createdAt: row.created_at, updatedAt: row.updated_at, deck: {
    name: row.deck_name ?? "", legendId: row.legend_id, championId: row.champion_id,
    battlefields: decode<string[]>(row.battlefields, []), main: decode<Record<string, number>>(row.main, {}),
    runes: decode<Record<string, number>>(row.runes, {}), side: decode<Record<string, number>>(row.side, {}), text: row.deck_text,
  } };
}
export type EventInput = { slug: string; name: string; nameEn: string | null; organizer: string | null; deadline: string | null; isOpen: boolean; allowUnlisted: boolean; sheetUrl?: string | null; sheetSecret?: string | null };
export async function saveEvent(original: string | null, v: EventInput) {
  if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(v.slug) || ["login", "setup"].includes(v.slug)) fail("bad_slug");
  if (!v.name || v.name.length > 80 || (v.nameEn && v.nameEn.length > 80) || (v.organizer && v.organizer.length > 160)) fail("bad_name");
  if (v.deadline && Number.isNaN(Date.parse(v.deadline))) fail("bad_deadline");
  if (v.slug !== original && await eBySlug(v.slug)) fail("slug_taken");
  const deadline = v.deadline ? new Date(v.deadline).toISOString() : null;
  const sheetUrl = v.sheetUrl?.trim() || null;
  if (sheetUrl) {
    try { const u = new URL(sheetUrl); if (u.protocol !== "https:" || u.hostname !== "script.google.com" || !u.pathname.startsWith("/macros/s/")) fail("bad_sheet_url"); }
    catch { fail("bad_sheet_url"); }
  }
  if (!original) await (await db()).execute("INSERT INTO deck_events(slug,name,name_en,organizer,deadline,is_open,allow_unlisted,sheet_url,sheet_secret,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)", [v.slug, v.name, v.nameEn, v.organizer, deadline, v.isOpen ? 1 : 0, v.allowUnlisted ? 1 : 0, sheetUrl, v.sheetSecret?.trim() || null, now()]);
  else {
    const old = await eBySlug(original); if (!old) fail("event_not_found");
    await (await db()).execute("UPDATE deck_events SET slug=?,name=?,name_en=?,organizer=?,deadline=?,is_open=?,allow_unlisted=?,sheet_url=?,sheet_secret=? WHERE slug=?", [v.slug, v.name, v.nameEn, v.organizer, deadline, v.isOpen ? 1 : 0, v.allowUnlisted ? 1 : 0, sheetUrl, v.sheetSecret?.trim() || old.sheet_secret, original]);
  }
}
export const deleteEvent = async (slug: string) => { const [r] = await (await db()).execute("DELETE FROM deck_events WHERE slug=?", [slug]); return (r as { affectedRows: number }).affectedRows > 0; };
export async function importRoster(slug: string, rows: RosterInput[], replace: boolean) {
  return transaction(async (c) => {
    const [events] = await c.execute<EventRow[]>("SELECT * FROM deck_events WHERE slug=? FOR UPDATE", [slug]); const e = events[0]; if (!e) fail("event_not_found");
    const [players] = await c.execute<PlayerRow[]>("SELECT * FROM deck_participants WHERE event_id=? FOR UPDATE", [e.id]);
    const confirmedPlayers = players.filter((p) => !!p.is_confirmed);
    const unlistedPlayers = players.filter((p) => !p.is_confirmed);
    const have = new Map(confirmedPlayers.map((p) => [p.roster_no, p])); let added = 0, updated = 0, removed = 0;
    for (const r of rows) {
      const tag = r.tag?.replace(/^#/, "") || null;
      let p = have.get(r.no);
      if (!p) p = unlistedPlayers.find((x) => x.phone4 === r.phone4 && normName(x.name) === normName(r.name) && (x.riot_id ?? "").trim().toLowerCase() === (r.riotId ?? "").trim().toLowerCase() && (x.tag ?? "").trim().replace(/^#/, "").toLowerCase() === (tag ?? "").trim().toLowerCase());
      if (p) { await c.execute("UPDATE deck_participants SET name=?,riot_id=?,tag=?,phone4=?,kind=? WHERE id=?", [r.name, r.riotId, tag, r.phone4, r.kind, p.id]); updated++; }
      else { await c.execute("INSERT INTO deck_participants(event_id,roster_no,name,riot_id,tag,phone4,kind,is_confirmed) VALUES(?,?,?,?,?,?,?,1)", [e.id, r.no, r.name, r.riotId, tag, r.phone4, r.kind]); added++; }
      if (p && !p.is_confirmed) await c.execute("UPDATE deck_participants SET roster_no=?,is_confirmed=1 WHERE id=?", [r.no, p.id]);
    }
    if (replace) { const keep = new Set(rows.map((r) => r.no)); for (const p of confirmedPlayers) if (!keep.has(p.roster_no)) { await c.execute("DELETE FROM deck_participants WHERE id=?", [p.id]); removed++; } }
    const [after] = await c.execute<PlayerRow[]>("SELECT * FROM deck_participants WHERE event_id=? ORDER BY roster_no", [e.id]);
    const seen = new Map<string, number>(); for (const p of after.filter((x) => !!x.is_confirmed)) { const key = normName(p.name) + "/" + p.phone4; if (seen.has(key)) fail(`same_person: 명단 ID ${seen.get(key)} · ${p.roster_no}`); seen.set(key, p.roster_no); }
    return { added, updated, removed, total: after.filter((p) => !!p.is_confirmed).length };
  });
}
export const getEventSheetSettings = async (slug: string) => { const e = await eBySlug(slug); return e ? { url: e.sheet_url, secret: e.sheet_secret } : null; };
export async function cardRows() { return q<(RowDataPacket & { domains: unknown; tags: unknown })[]>("SELECT * FROM cards ORDER BY sort,id"); }
export async function updateCardData(id: string, card: { name: string; nameEn: string; type: string; supertype: string; rarity: string; text: string; domains: string[]; tags: string[]; energy: number | null; power: number | null; might: number | null; banned: boolean }) {
  const [result] = await (await db()).execute("UPDATE cards SET name_ko=?,name_en=?,type=?,supertype=?,rarity=?,text_ko=?,domains=?,tags=?,energy=?,power=?,might=?,banned=? WHERE id=?", [
    card.name, card.nameEn, card.type, card.supertype, card.rarity, card.text, JSON.stringify(card.domains), JSON.stringify(card.tags), card.energy, card.power, card.might, card.banned ? 1 : 0, id,
  ]);
  if (!(result as { affectedRows: number }).affectedRows && !await one<RowDataPacket>("SELECT id FROM cards WHERE id=?", [id])) fail("card_not_found");
}
