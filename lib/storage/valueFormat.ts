import { ethers } from "ethers";

export const storageValueFormats = [
  "hex",
  "address",
  "uint256",
  "bool",
  "int256",
];

export function formatStorageValue(value: string, format: string): string {
  if (format === "hex") return value;
  try {
    return ethers.AbiCoder.defaultAbiCoder()
      .decode([format], value)[0]
      .toString();
  } catch {
    return value;
  }
}

/** Display heuristic shared with storage-slots; the original word is always retained. */
export function detectStorageValueFormat(value: string): string {
  if (!/^0x[\da-fA-F]{64}$/.test(value) || /^0x0{64}$/.test(value))
    return "hex";
  if (BigInt(value) === 1n) return "bool";
  const leadingZeros = value.slice(2).match(/^0*/)?.[0].length ?? 0;
  if (leadingZeros >= 32) return "uint256";
  // Addresses occupy the low 20 bytes of a 32-byte word (24 leading zero hex digits).
  if (value.slice(2, 26) === "0".repeat(24)) return "address";
  return "hex";
}
