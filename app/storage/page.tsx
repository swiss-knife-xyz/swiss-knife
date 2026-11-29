import { Suspense } from "react";
import StoragePage from "./StoragePage";
// History availability is runtime operator configuration, not a build-time promise.
export const dynamic = "force-dynamic";
export default function Page() {
  return (
    <Suspense>
      <StoragePage
        historyEnabled={Boolean(process.env.STORAGE_HISTORY_DB?.trim())}
      />
    </Suspense>
  );
}
