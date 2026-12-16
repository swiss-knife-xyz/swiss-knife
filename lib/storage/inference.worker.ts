import { recoverStorage } from "./laymark";

self.onmessage = async ({ data }: MessageEvent<Uint8Array>) => {
  try {
    self.postMessage(await recoverStorage(data));
  } catch {
    self.postMessage(null);
  }
};
