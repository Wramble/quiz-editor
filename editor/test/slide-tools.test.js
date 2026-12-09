const assert = require("node:assert/strict");
const test = require("node:test");

test("removes class and inline style only from section elements", async () => {
  const { stripSectionPresentation } = await import("../public/slide-tools.mjs");
  const source = '<section class="round" style="color:red"><h2 class="fragment" style="text-align:left">Текст</h2><section class="nested" style="display:block"></section></section>';

  assert.equal(
    stripSectionPresentation(source),
    '<section><h2 class="fragment" style="text-align:left">Текст</h2><section></section></section>',
  );
});

test("moves a heading one level at a time and clamps at h1 and h6", async () => {
  const { nextHeadingTag } = await import("../public/slide-tools.mjs");

  assert.equal(nextHeadingTag("H3", -1), "h2");
  assert.equal(nextHeadingTag("h1", -1), "h1");
  assert.equal(nextHeadingTag("h6", 1), "h6");
  assert.equal(nextHeadingTag("p", -1), null);
});
