import type { StorageLayout, StorageType } from "./model";

export interface StorageLookupField {
  kind: "key" | "index";
  type: StorageType;
}

/** Collect consecutive mapping keys; arrays and structs remain explicit steps. */
export function storageLookupPlan(
  layout: StorageLayout,
  typeId: string,
  remaining = 64
) {
  const fields: StorageLookupField[] = [];
  let type = layout.types[typeId];
  if (type?.encoding === "mapping") {
    while (type?.encoding === "mapping" && fields.length < remaining) {
      let key = layout.types[type.key!];
      for (let depth = 0; key?.underlying && depth < 64; depth++)
        key = layout.types[key.underlying];
      if (!key || !type.value) break;
      fields.push({ kind: "key", type: key });
      type = layout.types[type.value];
    }
  } else if (type?.base && remaining > 0) {
    fields.push({
      kind: "index",
      type: { label: "uint256", encoding: "inplace", numberOfBytes: "32" },
    });
    type = layout.types[type.base];
  }
  return {
    fields,
    continues: Boolean(
      type && (type.encoding === "mapping" || type.base || type.members)
    ),
  };
}
