import { browserDatabase } from "@/lib/browser/database";
import { parseStorageLayout } from "./schema";
import { associateRuntime } from "./sourcify";
import type { LayoutArtifact } from "./model";
import type { Hex } from "viem";

const openDatabase = browserDatabase(
  "ethsh-storage-layouts",
  1,
  (db) => {
    db.createObjectStore("layouts", { keyPath: "key" }).createIndex(
      "savedAt",
      "savedAt"
    );
  },
  "Storage layout cache is busy."
);

export async function readLayoutCache(
  key: string,
  chainId: number,
  address: string,
  runtime: Hex
): Promise<LayoutArtifact | undefined> {
  try {
    const db = await openDatabase();
    const entry = await new Promise<{ artifact: LayoutArtifact } | undefined>(
      (resolve, reject) => {
        const tx = db.transaction("layouts");
        const request = tx.objectStore("layouts").get(key);
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = tx.onerror = () => reject(tx.error);
      }
    );
    const artifact = entry?.artifact;
    if (
      !artifact ||
      artifact.version !== 1 ||
      artifact.chainId !== chainId ||
      artifact.address.toLowerCase() !== address.toLowerCase() ||
      !Array.isArray(artifact.scopes)
    )
      return;
    return associateRuntime(
      {
        ...artifact,
        scopes: artifact.scopes.map((scope) => ({
          ...scope,
          layout: parseStorageLayout(scope.layout),
        })),
      },
      runtime
    );
  } catch {
    return;
  }
}

export async function writeLayoutCache(key: string, artifact: LayoutArtifact) {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("layouts", "readwrite");
      const store = tx.objectStore("layouts");
      store.put({ key, artifact, savedAt: Date.now() });
      const count = store.count();
      count.onsuccess = () => {
        let excess = count.result - 64;
        if (excess <= 0) return;
        const cursor = store.index("savedAt").openCursor();
        cursor.onsuccess = () => {
          if (cursor.result && excess-- > 0) {
            cursor.result.delete();
            cursor.result.continue();
          }
        };
      };
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  } catch {
    /* Disabled storage or quota must not prevent decoding. */
  }
}
