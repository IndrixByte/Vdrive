import assert from "node:assert/strict";
import { getFolderStats } from "../src/utils/format.ts";
const item = (id, parentId, sizeBytes, trashed = false) => ({
  id,
  parentId,
  sizeBytes,
  category: sizeBytes === undefined ? "folder" : "document",
  trashed,
});
const items = [
  item("a", null),
  item("b", "a"),
  item("f", "a", 30),
  item("g", "b", 70),
  item("h", "a", 20, true),
];
assert.deepEqual(getFolderStats(items, "a"), { totalBytes: 100, itemCount: 2 });
assert.deepEqual(getFolderStats(items, "b"), { totalBytes: 70, itemCount: 1 });
const next = items.map((i) => (i.id === "b" ? { ...i, trashed: true } : i));
assert.deepEqual(getFolderStats(next, "a"), { totalBytes: 30, itemCount: 1 });
assert.equal(getFolderStats(items, "a").totalBytes, 100);
const deep = Array.from({ length: 10000 }, (_, i) =>
  item(String(i), i ? String(i - 1) : null),
);
deep.push(item("end", "9999", 45));
assert.equal(getFolderStats(deep, "0").totalBytes, 45);
console.log("Folder totals passed");
