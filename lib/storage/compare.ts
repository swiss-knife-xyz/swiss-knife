import type { Hex } from "viem";
import { childLocation, resolveLocation, rootLocation } from "./access";
import { decodeStorageValue } from "./decode";
import {
  uint256,
  type StorageLocation,
  type StorageScope,
  type StorageValue,
} from "./model";
import type { StorageReadSession } from "./reader";

export interface ComparisonContext {
  session: StorageReadSession;
  code: Hex;
  codeAddress: string;
  scope?: StorageScope;
}
export interface SnapshotInterpretation {
  location: StorageLocation;
  value?: StorageValue;
  unavailable?: boolean;
}
export interface SnapshotSide {
  block: { number: string; hash: Hex };
  codeAddress: string;
  scope?: StorageScope;
  word?: Hex;
  unavailable?: boolean;
  interpretations: SnapshotInterpretation[];
}
export interface StorageComparison {
  slot: string;
  before: SnapshotSide;
  after: SnapshotSide;
  rawChanged?: boolean;
  valueChanged?: boolean;
  notes: string[];
}
/** Compare one explicit physical slot/path. Never re-label old state with an upgraded layout. */
export async function compareStorageLocation(
  before: ComparisonContext,
  after: ComparisonContext,
  location: StorageLocation
): Promise<StorageComparison> {
  if (
    before.session.identity.chainId !== after.session.identity.chainId ||
    before.session.identity.address !== after.session.identity.address ||
    before.session.identity.endpoint !== after.session.identity.endpoint
  )
    throw new Error(
      "Snapshot comparison requires the same chain, endpoint and storage address."
    );
  const beforeAction = before.session.action();
  const afterAction = after.session.action();
  const notes = [
    "Comparison covers this requested slot/path and bounded value previews, not every intervening write or container entry.",
  ];
  const side = (context: ComparisonContext): SnapshotSide => ({
    block: {
      number: context.session.identity.block.number.toString(),
      hash: context.session.identity.block.hash,
    },
    codeAddress: context.codeAddress,
    scope: context.scope,
    interpretations: [],
  });
  const a = side(before);
  const b = side(after);
  const [beforeWord, afterWord] = await Promise.allSettled([
    beforeAction.read(location.slot),
    afterAction.read(location.slot),
  ]);
  if (beforeWord.status === "fulfilled") a.word = beforeWord.value;
  else a.unavailable = true;
  if (afterWord.status === "fulfilled") b.word = afterWord.value;
  else b.unavailable = true;
  async function decode(
    scope: StorageScope,
    candidate: StorageLocation,
    read: typeof beforeAction.read
  ): Promise<SnapshotInterpretation> {
    try {
      return {
        location: candidate,
        value: await decodeStorageValue(scope.layout, candidate, read),
      };
    } catch {
      return { location: candidate, unavailable: true };
    }
  }
  if (after.scope && after.scope.layout.types[location.type])
    b.interpretations.push(
      await decode(after.scope, location, afterAction.read)
    );
  if (before.code.toLowerCase() === after.code.toLowerCase() && after.scope) {
    // Identical executed code supports the same declared physical interpretation.
    a.scope = after.scope;
    a.interpretations.push(
      await decode(after.scope, location, beforeAction.read)
    );
  } else if (before.scope) {
    notes.push(
      "Executed code differs between snapshots. Before and after retain their own layout interpretations."
    );
    const scope = before.scope;
    const candidates: StorageLocation[] = [];
    const desiredSize = BigInt(
      after.scope?.layout.types[location.type]?.numberOfBytes ?? "32"
    );
    const desiredEnd = Math.min(
      32,
      location.offset + Number(desiredSize > 32n ? 32n : desiredSize)
    );
    function intersects(candidate: StorageLocation) {
      const size = BigInt(scope.layout.types[candidate.type].numberOfBytes);
      return (
        candidate.slot === location.slot &&
        candidate.offset < desiredEnd &&
        candidate.offset + Number(size > 32n ? 32n : size) > location.offset
      );
    }
    async function staticMembers(candidate: StorageLocation, depth = 0) {
      if (depth > 64 || candidates.length >= 32) return;
      const type = scope.layout.types[candidate.type];
      if (type.members) {
        const end = candidate.slot + (BigInt(type.numberOfBytes) + 31n) / 32n;
        if (location.slot < candidate.slot || location.slot >= end) return;
        for (let i = 0; i < type.members.length; i++)
          await staticMembers(
            await childLocation(
              scope.layout,
              candidate,
              { kind: "member", index: i },
              beforeAction.read
            ),
            depth + 1
          );
      } else if (intersects(candidate)) candidates.push(candidate);
    }
    const rootAfter =
      after.scope && location.declaration !== undefined
        ? rootLocation(
            after.scope.layout,
            location.declaration,
            uint256(after.scope.root)
          )
        : undefined;
    for (let i = 0; i < scope.layout.storage.length; i++) {
      const root = rootLocation(scope.layout, i, uint256(scope.root));
      await staticMembers(root);
      if (
        rootAfter &&
        location.path.length &&
        root.slot === rootAfter.slot &&
        root.offset === rootAfter.offset
      ) {
        try {
          const candidate = await resolveLocation(
            scope.layout,
            i,
            location.path,
            beforeAction.read,
            uint256(scope.root)
          );
          if (intersects(candidate)) candidates.push(candidate);
        } catch {
          /* A former layout may not contain this path or array index. */
        }
      }
    }
    const unique = [
      ...new Map(
        candidates.map((c) => [
          JSON.stringify([c.slot.toString(), c.offset, c.type, c.path]),
          c,
        ])
      ).values(),
    ].slice(0, 32);
    a.interpretations = await Promise.all(
      unique.map((c) => decode(scope, c, beforeAction.read))
    );
  } else
    notes.push(
      "The earlier code has no resolved layout. Its raw slot word is preserved without applying the current layout."
    );
  await Promise.all([beforeAction.finish(), afterAction.finish()]);
  const av =
    a.interpretations.length === 1 ? a.interpretations[0].value : undefined;
  const bv =
    b.interpretations.length === 1 ? b.interpretations[0].value : undefined;
  let valueChanged: boolean | undefined;
  if (
    av?.type === bv?.type &&
    av?.value !== undefined &&
    bv?.value !== undefined
  ) {
    valueChanged =
      av.value !== bv.value
        ? true
        : av.truncated || bv.truncated
          ? undefined
          : false;
  }
  return {
    slot: location.slot.toString(),
    before: a,
    after: b,
    rawChanged:
      a.word !== undefined && b.word !== undefined
        ? a.word.toLowerCase() !== b.word.toLowerCase()
        : undefined,
    valueChanged,
    notes,
  };
}
