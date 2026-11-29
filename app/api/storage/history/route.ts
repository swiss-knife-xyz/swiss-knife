import { createStorageHistoryHandler } from "@/lib/storage/historyServer";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = createStorageHistoryHandler();
