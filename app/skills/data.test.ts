import assert from "node:assert/strict";
import test from "node:test";
import { aiToolTypeOrder, categoryOrder, skillResources } from "./data";

test("StalkChain research listing uses the directory profile and discloses account effects", () => {
  const resource = skillResources.find(
    ({ id }) => id === "stalkchain-data-mcp"
  );
  assert(resource, "StalkChain Data must be listed");
  assert.equal(resource.url, "https://stalkchain.com/mcp");
  assert.equal(resource.install, "https://data.stalkchain.com/mcp/directory");
  assert.deepEqual(resource.toolTypes, ["MCP"]);
  assert.deepEqual(resource.categories, ["Data", "Wallet", "Cross-chain"]);
  assert.match(resource.description, /OAuth/);
  assert.match(resource.description, /metered.*credits/i);
  assert.match(resource.description, /coverage varies by tool/i);
  assert.match(resource.description, /alerts changes account state/i);
  assert.doesNotMatch(
    resource.description,
    /read-only|cannot sign|cannot.*trade/i
  );
});

test("Namera listing describes the SDK skill and its on-chain permission model", () => {
  const resource = skillResources.find(({ id }) => id === "namera-skills");
  assert(resource, "Namera must be listed");
  assert.equal(
    resource.url,
    "https://github.com/thenamespace/namera/tree/main/skills/namera"
  );
  assert.equal(
    resource.install,
    "npx skills add thenamespace/namera --skill namera --yes"
  );
  assert.deepEqual(resource.toolTypes, ["Skill"]);
  assert.deepEqual(resource.categories, ["Wallet", "Developer", "Security"]);
  assert.match(resource.description, /@namera-ai\/sdk/);
  assert.match(resource.description, /session key/);
  assert.match(resource.description, /enforced on chain/);
  assert.match(resource.description, /never holding the owner's key/);
  assert.match(resource.description, /AI-assisted internal audits/);
  assert.doesNotMatch(resource.description, /MCP|CLI|open-beta/);
});

test("web3ctx listing identifies documented retrieval surfaces and setup limits", () => {
  const matches = skillResources.filter(({ id }) => id === "web3ctx");
  assert.equal(matches.length, 1, "web3ctx must be listed exactly once");
  const [resource] = matches;
  assert.equal(resource.url, "https://web3ctx.scarai.xyz");
  assert.equal(resource.provider, "Farseen Shaikh (ScarAI)");
  assert.deepEqual(resource.toolTypes, ["Skill", "MCP", "CLI", "Plugin"]);
  assert.deepEqual(resource.categories, ["Developer", "Data"]);
  assert.equal(resource.install, "https://mcp.scarai.xyz/mcp");
  assert.match(resource.description, /provider documents.*read-only/i);
  assert.match(resource.description, /version-scoped.*commit-pinned/i);
  assert.match(resource.description, /rate.limited.*no key or signup/i);
  assert.match(resource.description, /skill.*separate.*MCP connection/i);
  assert(resource.sourceUrls.includes("https://github.com/FarseenSh/web3ctx"));
  assert(resource.sourceUrls.includes("https://web3ctx.scarai.xyz/operator.html"));
  assert.doesNotMatch(resource.description, /guarantee|never guesses|unlimited|audited/i);
});

test("skill catalog identities, classifications and evidence URLs are valid", () => {
  const ids = new Set<string>();
  for (const resource of skillResources) {
    assert(!ids.has(resource.id), `Duplicate resource: ${resource.id}`);
    ids.add(resource.id);
    assert(resource.name.trim());
    assert(resource.provider.trim());
    assert.equal(new URL(resource.url).protocol, "https:");
    assert(resource.toolTypes.length > 0);
    assert(resource.toolTypes.every((type) => aiToolTypeOrder.includes(type)));
    assert(resource.categories.length > 0);
    assert(
      resource.categories.every((category) => categoryOrder.includes(category))
    );
    assert(resource.tags.length > 0);
    assert.equal(new Set(resource.tags).size, resource.tags.length);
    assert(resource.sourceUrls.length > 0, `Missing evidence: ${resource.id}`);
    for (const url of resource.sourceUrls) {
      assert.equal(new URL(url).protocol, "https:");
    }
  }
});
