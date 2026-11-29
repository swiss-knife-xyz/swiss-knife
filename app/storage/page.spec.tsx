import { afterEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
vi.mock("./StoragePage", () => ({
  default: ({ historyEnabled }: { historyEnabled: boolean }) => (
    <div data-history={String(historyEnabled)}>Inspector</div>
  ),
}));
import Page, { dynamic } from "./page";
afterEach(() => vi.unstubAllEnvs());
it("keeps history inactive on an unconfigured instance", () => {
  vi.stubEnv("STORAGE_HISTORY_DB", "");
  expect(renderToStaticMarkup(<Page />)).toContain('data-history="false"');
});
it("reads the operator capability at request time and never sends the database path to the client", () => {
  vi.stubEnv("STORAGE_HISTORY_DB", "/private/operator/history.sqlite");
  const html = renderToStaticMarkup(<Page />);
  expect(dynamic).toBe("force-dynamic");
  expect(html).toContain('data-history="true"');
  expect(html).not.toContain("/private/operator");
});
