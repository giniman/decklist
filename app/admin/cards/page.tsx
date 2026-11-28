import type { Metadata } from "next";
import { connection } from "next/server";
import { AdminCards } from "@/components/admin-cards";
import { getCatalog } from "@/lib/dal";

export const metadata: Metadata = { title: "카드 데이터 관리" };
export default async function AdminCardsPage() {
  await connection();
  return <AdminCards cards={await getCatalog()} />;
}
