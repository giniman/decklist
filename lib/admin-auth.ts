import { scryptSync, timingSafeEqual } from "node:crypto";

export const ADMIN_COOKIE = "admin_auth";
export const ADMIN_LOGIN = "/admin/login";
export const ADMIN_MAX_AGE = 60 * 60 * 24 * 365;
const tokenFor = (password: string) => scryptSync(password, "riftbound-decklist-admin-v1", 32).toString("hex");
const configuredToken = () => process.env.ADMIN_PASSWORD ? tokenFor(process.env.ADMIN_PASSWORD) : null;
export const adminPasswordMissing = () => !configuredToken();
export const isAdminToken = (value: string | undefined) => {
  const expected = configuredToken(); if (!value || !expected) return false;
  const a = Buffer.from(value), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};
export async function adminTokenFor(password: string): Promise<string | null> {
  const expected = configuredToken(); if (!expected) return null;
  const token = tokenFor(password), a = Buffer.from(token), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b) ? token : null;
}
export const safeNext = (value: unknown) => typeof value === "string" && /^\/admin(\/[a-z0-9-]+)*(\/\d+)?$/i.test(value) && value !== ADMIN_LOGIN ? value : "/admin";
