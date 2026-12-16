// Hashes are reviewed with the vendored files. Never resolve upstream at runtime.
const assets = {
  "laymark.wasm":
    "01bd68e00dd6524ce94565f434d3e3c2ad8147f8f4e818cc89095389b0f9feaf",
  "names.bin":
    "3212ade7141897e1a1717f2d2d23ecb303dfe0633b6159695794905476e45c71",
};

async function load(name: keyof typeof assets) {
  // Turbopack starts the worker from a blob URL, so relative fetches fail.
  const response = await fetch(location.origin + "/external/laymark/" + name, {
    credentials: "omit",
    redirect: "error",
    mode: "same-origin",
  });
  if (!response.ok) throw new Error("Missing inference asset.");
  const bytes = await response.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  if (
    Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("") !==
    assets[name]
  )
    throw new Error("Inference asset integrity check failed.");
  return bytes;
}

interface Engine extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  lm_alloc(size: number): number;
  lm_out(): number;
  lm_needs_names(p: number, n: number): number;
  lm_set_names(p: number, n: number): number;
  lm_recover(p: number, n: number): number;
}

// One instance per inspection. Terminating the worker releases all allocations.
export async function recoverStorage(code: Uint8Array) {
  const module = await WebAssembly.compile(await load("laymark.wasm"));
  if (WebAssembly.Module.imports(module).length)
    throw new Error("Unexpected inference module imports.");
  const engine = new WebAssembly.Instance(module, {}).exports as Engine;
  function put(bytes: Uint8Array) {
    const p = engine.lm_alloc(bytes.length);
    new Uint8Array(engine.memory.buffer, p, bytes.length).set(bytes);
    return p;
  }
  const p = put(code);
  if (engine.lm_needs_names(p, code.length)) {
    const names = new Uint8Array(await load("names.bin"));
    if (!engine.lm_set_names(put(names), names.length))
      throw new Error("Invalid inference tables.");
  }
  const n = engine.lm_recover(p, code.length);
  if (n <= 0 || n > 4 * 1024 * 1024)
    throw new Error("Invalid inference result size.");
  return new TextDecoder().decode(
    new Uint8Array(engine.memory.buffer, engine.lm_out(), n)
  );
}
