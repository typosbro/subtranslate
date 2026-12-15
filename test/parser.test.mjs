import assert from "node:assert/strict";
import test from "node:test";

await import("../lib/parser.js");

const { MarkerParser, cleanTranslation } = globalThis.SubtranslateParser;

function finalMap(updates) {
  const map = new Map();
  for (const update of updates) {
    if (update.final) map.set(String(update.blockId), update.text);
  }
  return map;
}

test("single-block plain response is accepted", () => {
  const parser = new MarkerParser([10]);
  parser.push("Hello world");
  const end = parser.end();

  assert.deepEqual(end.missing, []);
  assert.equal(end.updates.at(-1).blockId, 10);
  assert.equal(end.updates.at(-1).text, "Hello world");
  assert.equal(end.updates.at(-1).final, true);
});

test("markers stream into the right blocks", () => {
  const parser = new MarkerParser(["a", "b"]);
  const updates = [];

  updates.push(...parser.push("<<<1>>>Hola"));
  updates.push(...parser.push(" mundo\n<<<2>>>Bon"));
  updates.push(...parser.push("jour"));
  const end = parser.end();
  updates.push(...end.updates);

  const finals = finalMap(updates);
  assert.equal(finals.get("a"), "Hola mundo");
  assert.equal(finals.get("b"), "Bonjour");
  assert.deepEqual(end.missing, []);
});

test("missing segments are reported", () => {
  const parser = new MarkerParser(["a", "b"]);
  parser.push("<<<1>>>Only the first");
  const end = parser.end();

  assert.deepEqual(end.missing, ["b"]);
});

test("preamble before the first marker is ignored", () => {
  const parser = new MarkerParser(["a"]);
  parser.push("Sure, here are the translations:\n<<<1>>>Hola");
  const end = parser.end();

  assert.deepEqual(end.missing, []);
  assert.equal(end.updates.at(-1).text, "Hola");
});

test("code fences and labels are cleaned", () => {
  assert.equal(cleanTranslation("```\nHola\n```"), "Hola");
  assert.equal(cleanTranslation("Translation: Hola"), "Hola");
});

test("unparseable multi-block output is reported as missing", () => {
  const parser = new MarkerParser(["a", "b"]);
  parser.push("Hola\nBonjour");
  const end = parser.end();

  assert.deepEqual(end.missing, ["a", "b"]);
});
