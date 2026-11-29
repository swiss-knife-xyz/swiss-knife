import { getERC7201StorageSlot } from "@/lib/storageSlots";
import { parseStorageLayout } from "./schema";
import { StorageError, type StorageLayout, type StorageScope } from "./model";
import type { StorageCompilerInput, StorageCompilerOutput } from "./compiler";

type Ast = Record<string, unknown>;
export interface NamespaceDeclaration {
  namespace: string;
  sourcePath: string;
  qualifiedType: string;
  harness: string;
  structId: number;
}
/** Only standard source annotations establish discovered namespace roots. */
export function namespaceDeclarations(
  output: StorageCompilerOutput
): NamespaceDeclaration[] {
  const found: NamespaceDeclaration[] = [];
  const names = new Set<string>();
  let visited = 0;
  function walk(value: unknown, sourcePath: string, owner = "", depth = 0) {
    if (++visited > 200000 || depth > 128)
      throw new StorageError(
        "READ_LIMIT",
        "Compiler AST exceeds namespace discovery limits."
      );
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const item of value) walk(item, sourcePath, owner, depth + 1);
      return;
    }
    const node = value as Ast;
    if (node.nodeType === "ContractDefinition" && typeof node.name === "string")
      owner = node.name;
    if (node.nodeType === "StructDefinition") {
      const documentation =
        typeof node.documentation === "string"
          ? node.documentation
          : (node.documentation as Ast | undefined)?.text;
      const annotation =
        typeof documentation === "string"
          ? /@custom:storage-location\s+erc7201:([^\s]+)/.exec(documentation)
          : undefined;
      if (annotation) {
        const namespace = annotation[1];
        if (
          namespace.length > 256 ||
          names.has(namespace) ||
          found.length >= 64 ||
          typeof node.name !== "string" ||
          !Number.isSafeInteger(node.id)
        )
          throw new StorageError(
            "INVALID_LAYOUT",
            "Ambiguous or oversized ERC-7201 namespace declarations."
          );
        names.add(namespace);
        found.push({
          namespace,
          sourcePath,
          qualifiedType: owner ? `${owner}.${node.name}` : node.name,
          harness: `__ETHSHNamespace_${found.length}`,
          structId: Number(node.id),
        });
      }
    }
    for (const [key, child] of Object.entries(node))
      if (key !== "documentation" && typeof child === "object")
        walk(child, sourcePath, owner, depth + 1);
  }
  for (const [sourcePath, file] of Object.entries(output.sources ?? {}))
    walk(file.ast, sourcePath);
  return found;
}
export function namespaceCompilerInput(
  input: StorageCompilerInput,
  declarations: NamespaceDeclaration[]
): StorageCompilerInput {
  const sources = Object.fromEntries(
    Object.entries(input.sources).map(([path, file]) => [path, { ...file }])
  );
  for (const d of declarations) {
    const file = sources[d.sourcePath];
    if (
      !file ||
      !/^[\w$]+(?:\.[\w$]+)?$/.test(d.qualifiedType) ||
      Object.values(input.sources).some((f) => f.content.includes(d.harness))
    )
      throw new StorageError(
        "INVALID_LAYOUT",
        "Namespace harness conflicts with verified source."
      );
    file.content += `\ncontract ${d.harness} { ${d.qualifiedType} private __ethsh_namespace; }\n`;
  }
  return { ...input, sources };
}
/** Generated harness layouts are relative struct structure only, never deployed code evidence. */
export function namespaceScopes(
  declarations: NamespaceDeclaration[],
  output: StorageCompilerOutput
): StorageScope[] {
  if (output.errors?.some((e) => e.severity === "error"))
    throw new StorageError(
      "UNSUPPORTED",
      "The original compiler could not extract annotated namespace structure."
    );
  return declarations.map((d) => {
    const generated = parseStorageLayout(
      output.contracts?.[d.sourcePath]?.[d.harness]?.storageLayout
    );
    const variable = generated.storage.find(
      (v) => v.label === "__ethsh_namespace"
    );
    const type = variable && generated.types[variable.type];
    if (!type?.members || variable!.slot !== "0" || variable!.offset !== 0)
      throw new StorageError(
        "INVALID_LAYOUT",
        "Namespace harness did not produce a root struct."
      );
    return {
      id: `erc7201:${d.namespace}`,
      label: d.namespace,
      root: BigInt(getERC7201StorageSlot(d.namespace)).toString(),
      provenance: "compiler",
      layout: parseStorageLayout({
        storage: type.members,
        types: generated.types,
      }),
    };
  });
}
/** solc retains UDVT identity in layouts; the verified AST supplies its underlying type. */
export function enrichUnderlyingTypes(
  layout: StorageLayout,
  output: StorageCompilerOutput
): StorageLayout {
  const underlying = new Map<number, string>();
  let count = 0;
  function walk(value: unknown, depth = 0) {
    if (++count > 200000 || depth > 128)
      throw new StorageError(
        "READ_LIMIT",
        "Compiler AST exceeds type discovery limits."
      );
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const item of value) walk(item, depth + 1);
      return;
    }
    const node = value as Ast;
    if (
      node.nodeType === "UserDefinedValueTypeDefinition" &&
      Number.isSafeInteger(node.id)
    ) {
      const type = node.underlyingType as Ast | undefined;
      if (typeof type?.name === "string")
        underlying.set(Number(node.id), type.name);
    }
    for (const child of Object.values(node))
      if (typeof child === "object") walk(child, depth + 1);
  }
  for (const file of Object.values(output.sources ?? {})) walk(file.ast);
  const types = { ...layout.types };
  for (const [id, type] of Object.entries(types)) {
    const match = /^t_userDefinedValueType\([^)]*\)(\d+)$/.exec(id);
    const label = match && underlying.get(Number(match[1]));
    if (!label) continue;
    const key = `ethsh:underlying:${label}`;
    types[key] = {
      label,
      encoding: "inplace",
      numberOfBytes: type.numberOfBytes,
    };
    types[id] = { ...type, underlying: key };
  }
  return parseStorageLayout({ storage: layout.storage, types });
}
