import assert from "node:assert/strict";
import test from "node:test";

await import("../lib/models.js");

const { normalizeModels, isCheap, formatPrice, formatContext, shortSummary } =
  globalThis.SubtranslateModels;

const payload = {
  object: "list",
  data: [
    {
      id: "expensive-chat",
      object: "model",
      type: "chat",
      name: "Expensive Chat",
      limit: { context: 1000000, output: 100000 },
      cost: { text: { input: { price: 3 }, output: { price: 15 } } },
      capabilities: { reasoning: { supported: true } },
      go: { monthly_usage: { go: 15 }, featured: false }
    },
    {
      id: "cheap-chat",
      object: "model",
      type: "chat",
      name: "Cheap Chat",
      limit: { context: 1000000 },
      cost: { text: { input: { price: 0.07 }, output: { price: 0.281 } } },
      modalities: { input: ["text", "image/png"] },
      capabilities: { reasoning: { supported: true } },
      go: { monthly_usage: { go: 100 }, featured: true }
    },
    {
      id: "free-chat",
      object: "model",
      type: "chat",
      name: "Free Chat",
      limit: { context: 262144 },
      cost: { text: { input: { price: 0 }, output: { price: 0 } } },
      capabilities: {},
      go: { monthly_usage: { go: 0 } }
    },
    {
      id: "free-chat-null-allowance",
      object: "model",
      type: "chat",
      name: "Free Chat Null Allowance",
      limit: { context: 262144 },
      cost: { text: { input: { price: 0 }, output: { price: 0 } } },
      capabilities: {},
      go: { monthly_usage: null, training: true }
    },
    {
      id: "embedding",
      object: "model",
      type: "embedding",
      name: "Embedding",
      limit: { context: 8192 },
      cost: { text: { input: { price: 0.02 }, output: { price: 0 } } },
      go: { monthly_usage: { go: 10 } }
    }
  ]
};

test("filters embeddings and free-only models, sorts cheapest first", () => {
  const models = normalizeModels(payload);
  assert.deepEqual(
    models.map((model) => model.id),
    ["cheap-chat", "expensive-chat"]
  );
  assert.equal(models[0].inputPrice, 0.07);
  assert.equal(models[0].outputPrice, 0.281);
  assert.equal(models[0].goMonthly, 100);
  assert.equal(models[0].featured, true);
  assert.equal(models[0].vision, true);
});

test("cheap threshold and formatting", () => {
  const [cheap] = normalizeModels(payload);
  assert.equal(isCheap(cheap), true);
  assert.equal(formatPrice(0.07), "$0.07");
  assert.equal(formatPrice(0.281), "$0.28");
  assert.equal(formatContext(1000000), "1M ctx");
  assert.equal(shortSummary(cheap), "$0.07 in / $0.28 out · 1M ctx");
});

test("empty or unexpected payloads normalize to an empty list", () => {
  assert.deepEqual(normalizeModels(null), []);
  assert.deepEqual(normalizeModels({ data: [] }), []);
});
