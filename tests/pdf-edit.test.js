const test = require("node:test");
const assert = require("node:assert/strict");
const { PDFDocument } = require("pdf-lib");

function normalizeRotation(angle) {
  return (angle + 360) % 360;
}

test("normalizes right rotation", () => {
  assert.equal(normalizeRotation(270 + 90), 0);
});

test("normalizes left rotation", () => {
  assert.equal(normalizeRotation(0 - 90), 270);
});

test("moves a selected page without losing entries", () => {
  const pages = [0, 1, 2];
  const selected = 1;
  const target = 0;
  [pages[selected], pages[target]] = [pages[target], pages[selected]];
  assert.deepEqual(pages, [1, 0, 2]);
});

test("loads a valid PDF and reports its page count", async () => {
  const document = await PDFDocument.create();
  document.addPage([595, 842]);
  const bytes = await document.save();
  const loaded = await PDFDocument.load(bytes);
  assert.equal(loaded.getPageCount(), 1);
});
