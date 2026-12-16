import type { InterfaceAbi } from "ethers";
import type { DecodedTraceCall, TraceAbis, createTraceDecoder } from "./decode";
import type { TraceCall } from "./model";
import { traceCodeAddress } from "./codeAddress";

export type TraceDecodeEntry = {
  status: "queued" | "loading" | "ready" | "error";
  data?: DecodedTraceCall;
  error?: string;
};
export type TraceDecodeSnapshot = {
  entries: Record<string, TraceDecodeEntry>;
  completed: number;
  requested: number;
};
type Decoder = ReturnType<typeof createTraceDecoder>;
type Loader = () => Promise<{ createTraceDecoder: typeof createTraceDecoder }>;

/** One store per trace. Subscribers own its lifetime; abandoned queues stop launching work. */
export function createTraceDecodeStore(
  chainId?: number,
  initialAbis: TraceAbis = {},
  loader: Loader = () => import("./decode"),
  initialEntries: Record<string, TraceDecodeEntry> = {}
) {
  let snapshot: TraceDecodeSnapshot = {
    entries: { ...initialEntries },
    completed: Object.values(initialEntries).filter((entry) => entry.status === "ready" || entry.status === "error").length,
    requested: Object.keys(initialEntries).length,
  };
  const listeners = new Set<() => void>();
  const requested = new Map<string, TraceCall>();
  let queue: TraceCall[] = [];
  let active = 0;
  const versions = new Map<string, number>();
  let decoder: Promise<Decoder> | undefined;
  const abis = { ...initialAbis };
  const getDecoder = () =>
    (decoder ??= loader().then((module) =>
      module.createTraceDecoder(chainId, abis)
    ));
  // Cached decodes can finish hundreds of calls in one microtask chain.
  // Copy the entries once per batch and publish one immutable React snapshot.
  let pending: TraceDecodeSnapshot["entries"] | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function edit() {
    if (!pending) {
      pending = { ...snapshot.entries };
      timer = setTimeout(publish, 50);
    }
    return pending;
  }
  function publish() {
    if (!pending) return;
    clearTimeout(timer);
    const entries = pending;
    pending = undefined;
    snapshot = {
      entries,
      requested: Object.keys(entries).length,
      completed: Object.values(entries).filter(
        (entry) => entry.status === "ready" || entry.status === "error"
      ).length,
    };
    listeners.forEach((listener) => listener());
  }
  let launched = 0;
  let yielding = false;
  function pump() {
    if (yielding) return;
    if (!active && (!queue.length || !listeners.size)) {
      launched = 0;
      publish();
      return;
    }
    while (listeners.size && active < 3 && queue.length) {
      // Give scrolling and paint a turn even if every decoder promise is cached.
      if (launched === 12) {
        yielding = true;
        setTimeout(() => {
          yielding = false;
          launched = 0;
          pump();
        }, 0);
        return;
      }
      launched++;
      const call = queue.shift()!;
      const version = versions.get(call.id) ?? 0;
      active++;
      edit()[call.id] = { status: "loading" };
      void getDecoder()
        .then((worker) => worker.decode(call))
        .then(
          (data) => {
            if ((versions.get(call.id) ?? 0) === version)
              edit()[call.id] = { status: "ready", data };
          },
          () => {
            if ((versions.get(call.id) ?? 0) === version)
              edit()[call.id] = { status: "error", error: "Decoding unavailable" };
          }
        )
        .finally(() => {
          active--;
          pump();
        });
    }
  }
  function enqueue(calls: readonly TraceCall[], priority = false) {
    const added: TraceCall[] = [];
    for (const call of calls) {
      requested.set(call.id, call);
      const existing = (pending ?? snapshot.entries)[call.id];
      if (existing) {
        if (priority && existing.status === "queued") {
          queue = queue.filter((queued) => queued.id !== call.id);
          queue.unshift(call);
        }
        continue;
      }
      edit()[call.id] = { status: "queued" };
      added.push(call);
    }
    if (priority) queue.unshift(...added);
    else queue.push(...added);

    pump();
  }
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      pump();
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,
    enqueue,
    async setAbi(address: string, abi: InterfaceAbi) {
      const worker = await getDecoder();
      abis[address.toLowerCase()] = abi;
      worker.setAbi(address, abi);
      const key = address.toLowerCase();
      const affected = [...requested.values()].filter(
        (call) =>
          traceCodeAddress(call)?.toLowerCase() === key ||
          call.logs.some((log) => log.address.toLowerCase() === key)
      );
      const ids = new Set(affected.map((call) => call.id));
      const entries = edit();
      for (const id of ids) {
        versions.set(id, (versions.get(id) ?? 0) + 1);
        delete entries[id];
      }
      queue = queue.filter((call) => !ids.has(call.id));

      enqueue(affected);
      // Immediately invalidate any visible values decoded with the old ABI.
      publish();
    },
  };
}
