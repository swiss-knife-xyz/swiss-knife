"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { isAddress, keccak256 } from "viem";
import { useCustomChains, waitForCustomChains } from "@/lib/customChains/store";
import { getPublicClient } from "@/lib/publicClient";
import {
  parseHistoricalTarget,
  resolveHistoricalBlock,
} from "@/lib/historicalQuery";
import {
  parseTransactionExplorerUrl,
  parseContractAddressInput,
} from "@/lib/contractExplorerInput";
import { resolveNameToAddress } from "@/lib/nameResolution";
import { createBrowserStorageSession } from "@/lib/storage/browser";
import type { StorageReadSession } from "@/lib/storage/reader";
import { resolveStorageCode, type CodeResolution } from "@/lib/storage/proxy";
import {
  discoverStorageNamespaces,
  resolveStorageLayout,
} from "@/lib/storage/layout";
import {
  childLocation,
  resolveLocation,
  rootLocation,
} from "@/lib/storage/access";
import { inferStorageScope, type InferredScope } from "@/lib/storage/inference";
import { decodeStorageValue } from "@/lib/storage/decode";
import { importStorageLayout } from "@/lib/storage/schema";
import {
  uint256,
  type LayoutArtifact,
  type StorageLocation,
  type StorageScope,
} from "@/lib/storage/model";
import {
  parseStorageShare,
  storageInputMode,
  parseStorageTransactionShare,
  storageShareUrl,
  storageTransactionShareUrl,
  type StorageInputMode,
  type StorageTransactionInput,
  parseStoragePath,
  type StorageShare,
  type StorageView,
} from "@/lib/storage/share";
import type { StorageRow } from "./StorageViews";
import {
  storageExamplePreview,
  storageExampleTransition,
} from "@/lib/storage/exampleLayouts";
import {
  compareStorageLocation,
  type StorageComparison,
} from "@/lib/storage/compare";
export type Inspection = {
  session: StorageReadSession;
  code: CodeResolution;
  artifact?: LayoutArtifact;
  ownerArtifact?: LayoutArtifact;
  inferred?: InferredScope;
  scope?: StorageScope;
};
const ownerPrefix = "owner:";
const ownerScope = (scope: StorageScope): StorageScope => ({
  ...scope,
  id: `${ownerPrefix}${scope.id}`,
  label: `Proxy · ${scope.label}`,
});
export function inspectionScopes(context?: Inspection) {
  return [
    ...(context?.artifact?.scopes ?? []),
    ...(context?.inferred ? [context.inferred] : []),
    ...(context?.ownerArtifact?.scopes.map(ownerScope) ?? []),
  ];
}
export function inspectionArtifact(context?: Inspection) {
  return context?.scope?.id.startsWith(ownerPrefix)
    ? context.ownerArtifact
    : context?.artifact;
}
function inspectionCode(context: Inspection) {
  return context.scope?.id.startsWith(ownerPrefix)
    ? {
        code: context.code.ownerCode ?? context.code.code,
        codeAddress: context.code.storageAddress,
      }
    : { code: context.code.code, codeAddress: context.code.codeAddress };
}
const rowId = (l: StorageLocation) =>
  JSON.stringify([l.declaration, l.slot.toString(), l.offset, l.type, l.path]);
const message = (error: unknown) =>
  error instanceof Error ? error.message : "Storage inspection failed.";

export function useStorageInspector() {
  const [chainId, setChainId] = useState(1);
  const [mode, setMode] = useState<StorageInputMode>("contract");
  const modeRef = useRef<StorageInputMode>("contract");
  const [transactionInput, setTransactionInput] =
    useState<StorageTransactionInput>();
  const [transactionAutoLoad, setTransactionAutoLoad] = useState(false);
  const transactionNetworkProvided = useRef(false);
  const lastTransaction = useRef<StorageTransactionInput | undefined>(
    undefined
  );
  const updateTransactionUrl = useCallback((input: StorageTransactionInput) => {
    setError("");
    lastTransaction.current = input;
    transactionNetworkProvided.current = true;
    if (modeRef.current === "transaction")
      window.history.replaceState(
        null,
        "",
        storageTransactionShareUrl(window.location.href, input)
      );
  }, []);
  const [address, setAddress] = useState("");
  const [block, setBlock] = useState("");
  const [targetMode, setTargetMode] = useState<"block" | "time">("block");
  const [targetTime, setTargetTime] = useState("");
  const [compareBlock, setCompareBlock] = useState("");
  const [compareMode, setCompareMode] = useState<"block" | "time">("block");
  const [compareTime, setCompareTime] = useState("");
  const [comparison, setComparison] = useState<StorageComparison>();
  const [view, setView] = useState<StorageView>("map");
  const [rawTab, setRawTab] = useState<"table" | "custom">("table");
  const [inspection, setInspection] = useState<Inspection>();
  const [examplePreview, setExamplePreview] = useState<LayoutArtifact>();
  const [rows, setRows] = useState<StorageRow[]>([]);
  const [selected, setSelected] = useState<StorageRow>();
  const [queryResult, setQueryResult] = useState<StorageRow>();
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [declarationPage, setDeclarationPage] = useState(0);
  const [children, setChildren] = useState<StorageRow[]>([]);
  const [childrenStart, setChildrenStart] = useState(0n);
  const [lookup, setLookup] = useState("");
  const [rawSlot, setRawSlot] = useState("0");
  const [rawEnd, setRawEnd] = useState("");
  const [rawRows, setRawRows] = useState<StorageRow[]>([]);
  const [rawRequest, setRawRequest] = useState<number>();
  const [namespace, setNamespace] = useState("");
  const [manual, setManual] = useState("");
  const [manualRoot, setManualRoot] = useState("0");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [share, setShare] = useState("");
  const [recent, setRecent] = useState<StorageRow[]>([]);
  const operation = useRef(0);
  const explicitSnapshotBlock = useRef<string | undefined>(undefined);
  const saved = useCustomChains();
  const generation = useRef(0);
  const active = useRef<AbortController | undefined>(undefined);
  const metadata = useRef<AbortController | undefined>(undefined);
  const layoutRequest = useRef(0);
  function invalidateDraft() {
    active.current?.abort();
    metadata.current?.abort();
    layoutRequest.current++;
    generation.current++;
    operation.current++;
    setInspection(undefined);
    setExamplePreview(undefined);
    setRows([]);
    setRawRows([]);
    setRawRequest(undefined);
    setRecent([]);
    setChildren([]);
    setSelected(undefined);
    setQueryResult(undefined);
    setComparison(undefined);
    setShare("");
    setError("");
    setNotice("");
    setLoading(false);
    setBusy(false);
  }
  const editAddress = (value: string) => {
    const parsed = parseContractAddressInput(value);
    const next = parsed?.address ?? value;
    if (next !== address || (parsed && parsed.chainId !== chainId))
      invalidateDraft();
    if (parsed) setChainId(parsed.chainId);
    setAddress(next);
  };
  const editNetwork = (value: number) => {
    if (value !== chainId) invalidateDraft();
    setChainId(value);
  };
  const editBlock = (value: string) => {
    if (value !== block) invalidateDraft();
    setBlock(value);
  };
  const editTargetMode = (value: "block" | "time") => {
    if (value !== targetMode) invalidateDraft();
    setTargetMode(value);
  };
  const editTargetTime = (value: string) => {
    if (value !== targetTime) invalidateDraft();
    setTargetTime(value);
  };

  useEffect(() => {
    function restore() {
      active.current?.abort();
      metadata.current?.abort();
      layoutRequest.current++;
      generation.current++;
      operation.current++;
      setInspection(undefined);
      setExamplePreview(undefined);
      setComparison(undefined);
      setRows([]);
      setChildren([]);
      setRawRows([]);
      setRawRequest(undefined);
      setRecent([]);
      setSelected(undefined);
      setQueryResult(undefined);
      setShare("");
      setError("");
      setTransactionInput(undefined);
      lastTransaction.current = undefined;
      setLoading(false);
      setBusy(false);
      if (!saved.ready) return;
      try {
        const url = new URL(window.location.href);
        const nextMode = storageInputMode(url);
        modeRef.current = nextMode;
        setMode(nextMode);
        const tx = parseStorageTransactionShare(url);
        setTransactionInput(tx);
        const hasTxNetwork =
          url.searchParams.has("chainId") ||
          Boolean(
            parseTransactionExplorerUrl(url.searchParams.get("tx") ?? "")
          );
        transactionNetworkProvided.current = hasTxNetwork;
        setTransactionAutoLoad(Boolean(tx?.hash && hasTxNetwork));
        lastTransaction.current = tx?.hash ? tx : undefined;
        const input = parseStorageShare(url);
        if (input) {
          setChainId(input.chainId);
          setAddress(input.address);
          setBlock(input.block ?? "");
          setTargetMode("block");
          setCompareBlock(input.compareBlock ?? "");
          setCompareMode("block");
          setCompareTime("");
          setView(input.view);
          setRawTab(input.rawTab ?? "table");
          if (
            url.searchParams.has("chainId") ||
            parseContractAddressInput(url.searchParams.get("address") ?? "")
          )
            void inspect(input, true);
        }
      } catch (e) {
        setError(message(e));
      }
    }
    restore();
    window.addEventListener("popstate", restore);
    window.addEventListener("hashchange", restore);
    return () => {
      window.removeEventListener("popstate", restore);
      window.removeEventListener("hashchange", restore);
      active.current?.abort();
      metadata.current?.abort();
    };
    // Saved endpoint changes and browser navigation restore their own identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved.ready, saved.revision]);

  function changeMode(next: StorageInputMode) {
    setError("");
    setMode(next);
    modeRef.current = next;
    const base = window.location.href;
    if (next === "transaction" && lastTransaction.current) {
      const url = new URL(
        storageTransactionShareUrl(base, lastTransaction.current)
      );
      if (!transactionNetworkProvided.current)
        url.searchParams.delete("chainId");
      window.history.replaceState(null, "", url.toString());
    } else if (next === "contract" && inspection) {
      window.history.replaceState(
        null,
        "",
        storageShareUrl(base, {
          chainId: inspection.session.identity.chainId,
          address: inspection.session.identity.address,
          block: explicitSnapshotBlock.current,
          view,
          rawTab,
        })
      );
    } else {
      const url = new URL(base);
      url.search = "";
      url.hash = "";
      if (next === "transaction") url.searchParams.set("tab", next);
      window.history.replaceState(null, "", url.toString());
    }
  }
  function changeView(next: StorageView) {
    // Map and Table share declarations. Raw selects entire storage words.
    if ((next === "raw") !== (view === "raw")) {
      choose();
      setRawRequest(undefined);
    }
    setView(next);
    if (modeRef.current !== "contract" || !inspection) return;
    const url = new URL(window.location.href);
    url.searchParams.set("view", next);
    if (next === "raw") {
      url.hash = "";
      url.searchParams.delete("compareBlock");
    }
    window.history.replaceState(null, "", url.toString());
  }
  function changeRawTab(next: "table" | "custom") {
    if (next !== rawTab) {
      operation.current++;
      setRawRows([]);
      setRawRequest(undefined);
      setSelected(undefined);
      setQueryResult(undefined);
      setComparison(undefined);
      setBusy(false);
    }
    setRawTab(next);
    if (modeRef.current !== "contract" || !inspection) return;
    const url = new URL(window.location.href);
    if (next === "custom") url.searchParams.set("rawTab", next);
    else url.searchParams.delete("rawTab");
    window.history.replaceState(null, "", url.toString());
  }

  async function readRows(context: Inspection, locations: StorageLocation[]) {
    if (!context.scope) return [];
    const action = context.session.action();
    const result = await Promise.all(
      locations.map(async (location) => {
        try {
          return {
            id: rowId(location),
            location,
            value: await decodeStorageValue(
              context.scope!.layout,
              location,
              action.read
            ),
          };
        } catch (e) {
          return { id: rowId(location), location, error: message(e) };
        }
      })
    );
    await action.finish();
    return result;
  }
  function clearSnapshot() {
    setBlock("");
    setTargetTime("");
    setTargetMode("block");
    explicitSnapshotBlock.current = undefined;
    const url = new URL(window.location.href);
    url.searchParams.delete("block");
    window.history.replaceState(null, "", url.toString());
    if (address.trim()) {
      void inspect(
        {
          chainId,
          address,
          block: "",
          view,
          rawTab,
        },
        true
      );
    }
  }
  async function inspect(input?: StorageShare, restoring = false) {
    active.current?.abort();
    metadata.current?.abort();
    const layoutController = new AbortController();
    metadata.current = layoutController;
    const layoutTask = ++layoutRequest.current;
    const controller = new AbortController();
    const metadataSignal = AbortSignal.any([
      controller.signal,
      layoutController.signal,
    ]);
    active.current = controller;
    const request = ++generation.current;
    const selectionTask = ++operation.current;
    setRecent([]);
    setLoading(true);
    setBusy(false);
    setError("");
    setNotice("");
    setInspection(undefined);
    setExamplePreview(undefined);
    setComparison(undefined);
    setRows([]);
    setChildren([]);
    setDeclarationPage(0);
    setAppliedSearch("");
    setSearch("");
    setRawRows([]);
    setRawRequest(undefined);
    setSelected(undefined);
    setQueryResult(undefined);
    setShare("");
    let exampleTransition: Promise<void> | undefined;
    try {
      const text = input?.address ?? address.trim();
      const parsed = parseContractAddressInput(text);
      const targetChain = parsed?.chainId ?? input?.chainId ?? chainId;
      const targetAddress = parsed?.address ?? text;
      if (!parsed && targetAddress.includes("/"))
        throw new Error(
          "Explorer not recognized. Paste the address and select its network."
        );
      const resolved = isAddress(targetAddress)
        ? targetAddress
        : await resolveNameToAddress(targetAddress);
      if (!resolved)
        throw new Error("Enter a valid contract address or supported name.");
      let targetBlock = restoring
        ? (input?.block ?? "")
        : (input?.block ?? block);
      if (!restoring && !input?.block && targetMode === "time") {
        const target = parseHistoricalTarget("time", targetTime);
        await waitForCustomChains();
        try {
          const resolvedBlock = await resolveHistoricalBlock(
            getPublicClient(targetChain),
            target,
            { signal: controller.signal, rpcKey: `saved:${saved.revision}` }
          );
          targetBlock = resolvedBlock.number.toString();
        } catch {
          controller.signal.throwIfAborted();
          throw new Error(
            "The selected RPC could not resolve that historical date. Check its block-history availability."
          );
        }
      }
      if (!targetBlock && (input?.view ?? view) === "map" && !input?.path) {
        const preview = storageExamplePreview(targetChain, resolved);
        if (preview)
          exampleTransition = storageExampleTransition(
            controller.signal,
            () => {
              if (
                request === generation.current &&
                layoutTask === layoutRequest.current
              )
                setExamplePreview(preview);
            }
          );
      }
      const session = await createBrowserStorageSession({
        chainId: targetChain,
        address: resolved,
        blockNumber: targetBlock ? uint256(targetBlock) : undefined,
        endpoint: `saved:${saved.revision}`,
        signal: controller.signal,
      });
      let code: CodeResolution;
      try {
        code = await resolveStorageCode(session);
      } catch (error) {
        controller.signal.throwIfAborted();
        const ownerCode = await session.code();
        code = {
          storageAddress: session.identity.address,
          codeAddress: session.identity.address,
          code: ownerCode,
          ownerCode,
          hops: [],
          warnings: [
            message(error),
            "Forwarding is unresolved. Raw storage and explicit manual interpretation remain available.",
          ],
        };
      }
      const context: Inspection = { session, code };
      if (request !== generation.current) return;
      setChainId(targetChain);
      explicitSnapshotBlock.current = targetBlock || undefined;
      if (modeRef.current === "contract") {
        window.history.replaceState(
          null,
          "",
          storageShareUrl(window.location.href, {
            chainId: targetChain,
            address: resolved,
            block: targetBlock || undefined,
            view: input?.view ?? view,
            rawTab: input?.rawTab ?? rawTab,
            ...(input?.path ? { path: input.path } : {}),
            ...(input?.compareBlock
              ? { compareBlock: input.compareBlock }
              : {}),
          })
        );
      }
      // Publish the pinned reader before slow metadata/worker work. Keep this
      // object separate: later layout augmentation must not mutate rendered raw state.
      setInspection({ ...context });
      setAddress(resolved);
      setNotice(
        "Resolving layout. Raw slots and manual layout import are available."
      );
      let warning = code.warnings.join(" ");
      try {
        if (code.code === "0x")
          throw new Error(
            "No contract code exists at the selected snapshot. Raw slots and manual layouts remain available."
          );
        context.artifact = await resolveStorageLayout({
          chainId: targetChain,
          address: code.codeAddress,
          runtime: code.code,
          signal: metadataSignal,
          onStatus: (status) => {
            if (
              request === generation.current &&
              layoutTask === layoutRequest.current
            )
              setNotice(status);
          },
        });
        if (layoutTask !== layoutRequest.current) return;
        context.scope = context.artifact.scopes[0];
        if (
          !context.scope.layout.storage.length ||
          input?.path?.scope.startsWith("erc7201:")
        ) {
          try {
            context.artifact = await discoverStorageNamespaces(
              context.artifact,
              metadataSignal,
              (status) => {
                if (
                  request === generation.current &&
                  layoutTask === layoutRequest.current
                )
                  setNotice(status);
              }
            );
            context.scope =
              context.artifact.scopes.find(
                (s) => s.id === input?.path?.scope
              ) ??
              context.artifact.scopes.find(
                (s) => s.layout.storage.length > 0
              ) ??
              context.artifact.scopes[0];
          } catch (error) {
            if (layoutTask !== layoutRequest.current) return;
            controller.signal.throwIfAborted();
            context.artifact.warnings = [
              ...context.artifact.warnings,
              message(error),
            ];
          }
        }
        warning = [...code.warnings, ...context.artifact.warnings].join(" ");
      } catch (e) {
        if (layoutTask !== layoutRequest.current) return;
        controller.signal.throwIfAborted();
        warning = [...code.warnings, message(e)].join(" ");
        // Keep guesses local to this inspection, out of verified artifacts,
        // transaction decoding, the indexer and persistent layout caches.
        if (
          code.code !== "0x" &&
          !context.artifact &&
          !input?.path?.scope.startsWith(ownerPrefix)
        ) {
          metadataSignal.throwIfAborted();
          setNotice("Inferring storage from runtime bytecode…");
          try {
            context.inferred = await inferStorageScope(
              code.code,
              metadataSignal
            );
            context.scope = context.inferred;
          } catch (error) {
            warning += " " + message(error);
          }
          if (layoutTask !== layoutRequest.current) return;
          metadataSignal.throwIfAborted();
        }
      }
      if (
        input?.path?.scope.startsWith(ownerPrefix) &&
        code.hops.length &&
        code.ownerCode
      ) {
        try {
          context.ownerArtifact = await resolveStorageLayout({
            chainId: targetChain,
            address: code.storageAddress,
            runtime: code.ownerCode,
            signal: metadataSignal,
          });
          if (input.path.scope.slice(ownerPrefix.length).startsWith("erc7201:"))
            context.ownerArtifact = await discoverStorageNamespaces(
              context.ownerArtifact,
              metadataSignal
            );
          context.scope = context.ownerArtifact.scopes
            .map(ownerScope)
            .find((s) => s.id === input.path!.scope);
          if (!context.scope)
            throw new Error(
              "The shared proxy storage scope is unavailable at this snapshot."
            );
        } catch (e) {
          metadataSignal.throwIfAborted();
          context.scope = undefined;
          warning = message(e);
        }
      }
      const result = context.scope
        ? await readRows(
            context,
            context.scope.layout.storage
              .slice(0, 50)
              .map((_, i) =>
                rootLocation(
                  context.scope!.layout,
                  i,
                  uint256(context.scope!.root)
                )
              )
          )
        : [];
      if (
        request !== generation.current ||
        layoutTask !== layoutRequest.current
      )
        return;
      setInspection(context);
      setRows(result);
      setNotice(warning);
      setAddress(resolved);
      if (!context.scope) setView("raw");
      if (
        input?.path &&
        input.view !== "raw" &&
        context.scope?.id === input.path.scope &&
        selectionTask === operation.current
      ) {
        const action = session.action();
        const location = await resolveLocation(
          context.scope.layout,
          input.path.declaration,
          input.path.steps,
          action.read,
          uint256(context.scope.root)
        );
        await action.finish();
        const [row] = await readRows(context, [location]);
        if (
          request === generation.current &&
          selectionTask === operation.current
        ) {
          setSelected(row);
          if (input.compareBlock)
            await compareSelection(row, context, input.compareBlock);
        }
      }
    } catch (e) {
      if (
        request === generation.current &&
        layoutTask === layoutRequest.current &&
        !controller.signal.aborted
      )
        setError(message(e));
    } finally {
      await exampleTransition;
      if (request === generation.current) setLoading(false);
    }
  }
  function choose(row?: StorageRow) {
    setQueryResult(undefined);
    operation.current++;
    setSelected(row);
    setChildren([]);
    setChildrenStart(0n);
    setComparison(undefined);
    setLookup("");
    setShare("");
    setBusy(false);
  }
  async function navigate(
    steps: Parameters<typeof resolveLocation>[2],
    keepInputs = false
  ) {
    if (
      !selected ||
      !inspection?.scope ||
      selected.location.declaration === undefined
    )
      return;
    const request = generation.current;
    const task = ++operation.current;
    const current = () =>
      request === generation.current && task === operation.current;
    setQueryResult(undefined);
    setBusy(true);
    setChildren([]);
    setComparison(undefined);
    setError("");
    try {
      const action = inspection.session.action();
      const location = await resolveLocation(
        inspection.scope.layout,
        selected.location.declaration,
        steps,
        action.read,
        uint256(inspection.scope.root)
      );
      await action.finish();
      const [row] = await readRows(inspection, [location]);
      if (!current()) return;
      if (keepInputs) setQueryResult(row);
      else setSelected(row);
      setLookup("");
      setShare("");
      if (steps.length)
        setRecent((previous) =>
          [row, ...previous.filter((r) => r.id !== row.id)].slice(0, 50)
        );
    } catch (e) {
      if (current()) setError(message(e));
    } finally {
      if (current()) setBusy(false);
    }
  }
  async function explore(step: Parameters<typeof childLocation>[2]) {
    if (selected) await navigate([...selected.location.path, step]);
  }
  async function openObservedPath(
    input: unknown,
    scope: string,
    codeHash: string,
    slot: string
  ) {
    if (!inspection?.scope) return;
    const request = generation.current,
      task = ++operation.current;
    const current = () =>
      request === generation.current && task === operation.current;
    setBusy(true);
    setError("");
    setComparison(undefined);
    try {
      if (
        (inspection.scope.id !== scope &&
          !(
            inspection.scope.id.startsWith(ownerPrefix) &&
            inspection.scope.id.slice(ownerPrefix.length) === scope
          ) &&
          inspection.scope.provenance !== "manual") ||
        keccak256(inspectionCode(inspection).code) !== codeHash
      )
        throw new Error(
          "This indexed path belongs to a different code/scope. Inspect its physical slot or indexed transaction instead."
        );
      const path = parseStoragePath({
        ...(input && typeof input === "object" ? input : {}),
        scope,
      });
      const action = inspection.session.action();
      const location = await resolveLocation(
        inspection.scope.layout,
        path.declaration,
        path.steps,
        action.read,
        uint256(inspection.scope.root)
      );
      if (location.slot !== uint256(slot))
        throw new Error(
          "The current layout derives a different slot for this indexed path. Use raw inspection instead."
        );
      await action.finish();
      const [row] = await readRows(inspection, [location]);
      if (!current()) return;
      setSelected(row);
      setQueryResult(undefined);
      setChildren([]);
      setLookup("");
      setShare("");
      setView("table");
      setRecent((previous) =>
        [row, ...previous.filter((r) => r.id !== row.id)].slice(0, 50)
      );
    } catch (e) {
      if (current()) setError(message(e));
    } finally {
      if (current()) setBusy(false);
    }
  }
  async function rawRead(input?: {
    slot: string;
    end?: string;
    select?: boolean;
  }) {
    if (!inspection) return;
    const request = generation.current;
    const task = ++operation.current;
    const current = () =>
      request === generation.current && task === operation.current;
    setBusy(true);
    setRawRequest(task);
    setComparison(undefined);
    setError("");
    try {
      const slot = uint256(input?.slot ?? rawSlot);
      const requestedEnd = input ? (input.end ?? "") : rawEnd;
      const end = requestedEnd ? uint256(requestedEnd) : slot;
      if (end < slot || end - slot >= 256n)
        throw new Error("Choose an inclusive range of at most 256 slots.");
      const action = inspection.session.action();
      const result: StorageRow[] = await Promise.all(
        Array.from({ length: Number(end - slot + 1n) }, async (_, index) => {
          const physical = slot + BigInt(index);
          const location: StorageLocation = {
            slot: physical,
            offset: 0,
            type: "bytes32",
            label: `Slot ${physical}`,
            path: [],
          };
          try {
            const raw = await action.read(physical);
            return {
              id: `raw:${physical}`,
              location,
              value: { kind: "scalar", type: "bytes32", raw, value: raw },
            };
          } catch (error) {
            return { id: `raw:${physical}`, location, error: message(error) };
          }
        })
      );
      await action.finish();
      if (current()) {
        setRawRows(result);
        setSelected(input?.select === false ? undefined : result[0]);
        setQueryResult(undefined);
      }
    } catch (e) {
      if (current()) setError(message(e));
    } finally {
      setRawRequest((pending) => (pending === task ? undefined : pending));
      if (current()) setBusy(false);
    }
  }
  async function applyManual() {
    if (!inspection) return;
    const request = generation.current;
    const task = ++operation.current;
    const current = () =>
      request === generation.current && task === operation.current;
    setBusy(true);
    setError("");
    try {
      const scope: StorageScope = {
        id: "manual",
        label: "Manual scope",
        root: uint256(manualRoot).toString(),
        provenance: "manual",
        layout: importStorageLayout(manual),
      };
      layoutRequest.current++;
      metadata.current?.abort();
      setLoading(false);
      const context = { ...inspection, scope };
      const result = await readRows(
        context,
        scope.layout.storage
          .slice(0, 50)
          .map((_, i) => rootLocation(scope.layout, i, uint256(scope.root)))
      );
      if (!current()) return;
      setInspection(context);
      setRows(result);
      setRecent([]);
      setSelected(undefined);
      setQueryResult(undefined);
      setView("map");
      setNotice(
        "User-supplied layout. The association with deployed code has not been verified."
      );
      setManualOpen(false);
      setDeclarationPage(0);
      setAppliedSearch("");
      setSearch("");
      setChildren([]);
    } catch (e) {
      if (current()) setError(message(e));
    } finally {
      if (current()) setBusy(false);
    }
  }
  async function chooseScope(id: string, source = inspection) {
    if (!source) return;
    const scope = inspectionScopes(source).find((s) => s.id === id);
    if (!scope) return;
    const request = generation.current;
    const task = ++operation.current;
    setBusy(true);
    setComparison(undefined);
    setError("");
    try {
      const context = { ...source, scope };
      const result = await readRows(
        context,
        scope.layout.storage
          .slice(0, 50)
          .map((_, i) => rootLocation(scope.layout, i, uint256(scope.root)))
      );
      if (request !== generation.current || task !== operation.current) return;
      setInspection(context);
      setDeclarationPage(0);
      setAppliedSearch("");
      setSearch("");
      setChildren([]);
      setRows(result);
      setSelected(undefined);
      setQueryResult(undefined);
      setRecent([]);
      setShare("");
      setNotice(
        [
          ...source.code.warnings,
          ...(inspectionArtifact(context)?.warnings ?? []),
        ].join(" ")
      );
    } catch (error) {
      if (request === generation.current && task === operation.current)
        setError(message(error));
    } finally {
      if (request === generation.current && task === operation.current)
        setBusy(false);
    }
  }
  async function loadProxyLayout() {
    if (
      loading ||
      !inspection ||
      !active.current ||
      !inspection.code.hops.length ||
      !inspection.code.ownerCode
    )
      return;
    const request = generation.current,
      task = ++operation.current;
    setBusy(true);
    setError("");
    try {
      const ownerArtifact =
        inspection.ownerArtifact ??
        (await resolveStorageLayout({
          chainId: inspection.session.identity.chainId,
          address: inspection.code.storageAddress,
          runtime: inspection.code.ownerCode,
          signal: active.current.signal,
        }));
      if (request !== generation.current || task !== operation.current) return;
      const context = { ...inspection, ownerArtifact };
      await chooseScope(ownerScope(ownerArtifact.scopes[0]).id, context);
    } catch (error) {
      if (request === generation.current && task === operation.current)
        setError(message(error));
    } finally {
      if (request === generation.current && task === operation.current)
        setBusy(false);
    }
  }
  async function discoverNamespaces() {
    const source = inspectionArtifact(inspection);
    if (!inspection || !source || !active.current) return;
    const owner = inspection.scope?.id.startsWith(ownerPrefix);
    const request = generation.current;
    const task = ++operation.current;
    setBusy(true);
    setError("");
    try {
      const artifact = await discoverStorageNamespaces(
        source,
        active.current.signal,
        (text) => {
          if (request === generation.current && task === operation.current)
            setNotice(text);
        }
      );
      if (request !== generation.current || task !== operation.current) return;
      const context = {
        ...inspection,
        ...(owner ? { ownerArtifact: artifact } : { artifact }),
      };
      const id = artifact.scopes.find((s) => s.id !== "root")?.id ?? "root";
      await chooseScope(owner ? `${ownerPrefix}${id}` : id, context);
    } catch (error) {
      if (request === generation.current && task === operation.current)
        setError(message(error));
    } finally {
      if (request === generation.current && task === operation.current)
        setBusy(false);
    }
  }
  async function compareSelection(
    target = selected,
    context = inspection,
    requested?: string
  ) {
    if (!target || !context || !active.current) return;
    const request = generation.current;
    const task = ++operation.current;
    const current = () =>
      request === generation.current && task === operation.current;
    setBusy(true);
    setError("");
    setComparison(undefined);
    try {
      const historicalTarget =
        requested !== undefined
          ? parseHistoricalTarget("block", requested)
          : parseHistoricalTarget(
              compareMode,
              compareMode === "block" ? compareBlock : compareTime
            );
      let blockNumber: bigint;
      if (historicalTarget.mode === "time") {
        await waitForCustomChains();
        const resolved = await resolveHistoricalBlock(
          getPublicClient(context.session.identity.chainId),
          historicalTarget,
          {
            signal: active.current.signal,
            rpcKey: context.session.identity.endpoint,
          }
        );
        blockNumber = resolved.number;
      } else blockNumber = historicalTarget.blockNumber;
      if (!current()) return;
      const beforeSession = await createBrowserStorageSession({
        chainId: context.session.identity.chainId,
        address: context.session.identity.address,
        blockNumber,
        endpoint: context.session.identity.endpoint,
        signal: active.current.signal,
      });
      let code: CodeResolution;
      try {
        code = await resolveStorageCode(beforeSession);
      } catch {
        code = {
          storageAddress: beforeSession.identity.address,
          codeAddress: beforeSession.identity.address,
          code: await beforeSession.code(),
          hops: [],
          warnings: ["Earlier forwarding context could not be resolved."],
        };
      }
      const owner = context.scope?.id.startsWith(ownerPrefix);
      const beforeCode = owner
        ? {
            code: code.ownerCode ?? (await beforeSession.code()),
            codeAddress: code.storageAddress,
          }
        : { code: code.code, codeAddress: code.codeAddress };
      const afterCode = inspectionCode(context);
      const scopeId = owner
        ? context.scope!.id.slice(ownerPrefix.length)
        : context.scope?.id;
      let scope: StorageScope | undefined;
      if (beforeCode.code === afterCode.code) scope = context.scope;
      else if (
        beforeCode.code !== "0x" &&
        context.scope?.provenance !== "manual"
      ) {
        try {
          let artifact = await resolveStorageLayout({
            chainId: beforeSession.identity.chainId,
            address: beforeCode.codeAddress,
            runtime: beforeCode.code,
            signal: active.current.signal,
          });
          if (scopeId?.startsWith("erc7201:"))
            artifact = await discoverStorageNamespaces(
              artifact,
              active.current.signal
            );
          scope = artifact.scopes.find((s) => s.id === scopeId);
          if (scope && owner) scope = ownerScope(scope);
        } catch {
          active.current.signal.throwIfAborted();
        }
      }
      const result = await compareStorageLocation(
        {
          session: beforeSession,
          ...beforeCode,
          scope,
        },
        {
          session: context.session,
          ...afterCode,
          scope: context.scope,
        },
        target.location
      );
      if (current()) {
        setComparison(result);
        setShare("");
      }
    } catch (error) {
      if (current()) setError(message(error));
    } finally {
      if (current()) setBusy(false);
    }
  }
  async function loadDeclarations(page: number, query = appliedSearch) {
    if (!inspection?.scope || !Number.isSafeInteger(page) || page < 0) return;
    const request = generation.current;
    const task = ++operation.current;
    setBusy(true);
    setError("");
    try {
      const matches = inspection.scope.layout.storage
        .map((declaration, index) => ({ declaration, index }))
        .filter(({ declaration }) =>
          declaration.label.toLowerCase().includes(query.toLowerCase())
        );
      if (page * 50 >= matches.length && page !== 0)
        throw new Error("Declaration page is outside this layout.");
      const locations = matches
        .slice(page * 50, page * 50 + 50)
        .map(({ index }) =>
          rootLocation(
            inspection.scope!.layout,
            index,
            uint256(inspection.scope!.root)
          )
        );
      const result = await readRows(inspection, locations);
      if (request !== generation.current || task !== operation.current) return;
      setRows(result);
      setDeclarationPage(page);
      setAppliedSearch(query);
    } catch (error) {
      if (request === generation.current && task === operation.current)
        setError(message(error));
    } finally {
      if (request === generation.current && task === operation.current)
        setBusy(false);
    }
  }
  async function browseArray(start: bigint) {
    if (!selected || !inspection?.scope || selected.value?.kind !== "array")
      return;
    const length = selected.value.length;
    if (length === undefined || start < 0n || start >= length) return;
    const count = Number(length - start < 50n ? length - start : 50n);
    const request = generation.current;
    const task = ++operation.current;
    setBusy(true);
    setError("");
    try {
      const action = inspection.session.action();
      const locations = await Promise.all(
        Array.from({ length: count }, (_, index) =>
          childLocation(
            inspection.scope!.layout,
            selected.location,
            { kind: "index", index: (start + BigInt(index)).toString() },
            action.read
          )
        )
      );
      await action.finish();
      const result = await readRows(inspection, locations);
      if (request !== generation.current || task !== operation.current) return;
      setChildren(result);
      setChildrenStart(start);
    } catch (error) {
      if (request === generation.current && task === operation.current)
        setError(message(error));
    } finally {
      if (request === generation.current && task === operation.current)
        setBusy(false);
    }
  }
  async function expandBytes(target = selected) {
    if (!target || !inspection?.scope || !target.value?.truncated) return;
    const request = generation.current;
    const task = ++operation.current;
    setBusy(true);
    setError("");
    try {
      const action = inspection.session.action(2050);
      const value = await decodeStorageValue(
        inspection.scope.layout,
        target.location,
        action.read,
        65536
      );
      await action.finish();
      if (request === generation.current && task === operation.current) {
        if (target.id === selected?.id) setSelected({ ...target, value });
        else setQueryResult({ ...target, value });
      }
    } catch (error) {
      if (request === generation.current && task === operation.current)
        setError(message(error));
    } finally {
      if (request === generation.current && task === operation.current)
        setBusy(false);
    }
  }
  return {
    ready: saved.ready,
    mode,
    changeMode,
    transactionInput,
    transactionAutoLoad,
    updateTransactionUrl,
    chainId,
    setChainId: editNetwork,
    address,
    setAddress: editAddress,
    block,
    setBlock: editBlock,
    clearSnapshot,
    targetMode,
    setTargetMode: editTargetMode,
    targetTime,
    setTargetTime: editTargetTime,
    compareBlock,
    compareMode,
    setCompareMode,
    compareTime,
    setCompareTime,
    setCompareBlock,
    comparison,
    compareSelection,
    view,
    setView: changeView,
    rawTab,
    setRawTab: changeRawTab,
    inspection,
    examplePreview,
    rows,
    selected,
    queryResult,
    search,
    setSearch,
    appliedSearch,
    declarationPage,
    loadDeclarations,
    children,
    childrenStart,
    browseArray,
    expandBytes,
    lookup,
    setLookup,
    rawSlot,
    setRawSlot,
    rawEnd,
    setRawEnd,
    rawRows,
    namespace,
    setNamespace,
    manual,
    setManual,
    manualRoot,
    setManualRoot,
    error,
    setError,
    notice,
    loading,
    busy,
    rawLoading: rawRequest !== undefined,
    manualOpen,
    setManualOpen,
    share,
    setShare,
    recent,
    inspect,
    choose,
    navigate,
    explore,
    rawRead,
    openObservedPath,
    applyManual,
    chooseScope,
    discoverNamespaces,
    loadProxyLayout,
    availableScopes: inspectionScopes(inspection),
    activeArtifact: inspectionArtifact(inspection),
  };
}
