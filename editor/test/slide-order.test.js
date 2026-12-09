const assert = require("node:assert/strict");
const test = require("node:test");

const round =
  '<section data-round="keep"><section data-id="a">A</section><section data-id="b"><p>B</p></section><section data-id="c" data-autoslide="40000">C</section></section>';
const fourSlideRound =
  '<section data-round="keep"><section data-id="a">A</section><section data-id="b">B</section><section data-id="c">C</section><section data-id="d">D</section></section>';
const newSlide = '<section data-id="new" data-custom="keep"><h2>New</h2></section>';

test("inserts a slide after the selected slide", async () => {
  const { insertSlideAt } = await import("../public/slide-order.mjs");

  assert.equal(
    insertSlideAt(round, newSlide, 2),
    '<section data-round="keep"><section data-id="a">A</section><section data-id="b"><p>B</p></section><section data-id="new" data-custom="keep"><h2>New</h2></section><section data-id="c" data-autoslide="40000">C</section></section>',
  );
});

test("inserts a slide at the end of a round", async () => {
  const { insertSlideAt } = await import("../public/slide-order.mjs");

  assert.equal(
    insertSlideAt(round, newSlide, 3),
    '<section data-round="keep"><section data-id="a">A</section><section data-id="b"><p>B</p></section><section data-id="c" data-autoslide="40000">C</section><section data-id="new" data-custom="keep"><h2>New</h2></section></section>',
  );
});

test("moves a slide forward to the requested final index", async () => {
  const { moveSlide } = await import("../public/slide-order.mjs");

  assert.equal(
    moveSlide(fourSlideRound, 0, 2),
    '<section data-round="keep"><section data-id="b">B</section><section data-id="c">C</section><section data-id="a">A</section><section data-id="d">D</section></section>',
  );
});

test("moves a slide backward without changing slide markup", async () => {
  const { moveSlide } = await import("../public/slide-order.mjs");

  assert.equal(
    moveSlide(round, 2, 0),
    '<section data-round="keep"><section data-id="c" data-autoslide="40000">C</section><section data-id="a">A</section><section data-id="b"><p>B</p></section></section>',
  );
});

test("moves a slide to the end of a round", async () => {
  const { moveSlide } = await import("../public/slide-order.mjs");

  assert.equal(
    moveSlide(fourSlideRound, 0, 3),
    '<section data-round="keep"><section data-id="b">B</section><section data-id="c">C</section><section data-id="d">D</section><section data-id="a">A</section></section>',
  );
});

test("keeps markup unchanged when the source and destination are equal", async () => {
  const { moveSlide } = await import("../public/slide-order.mjs");

  assert.equal(moveSlide(round, 1, 1), round);
});

test("ignores section tags inside comments when moving slides", async () => {
  const { moveSlide } = await import("../public/slide-order.mjs");
  const source =
    '<section data-round="keep"><section data-id="a">A</section><!-- disabled <section data-id="b">B</section> --><section data-id="c">C</section></section>';

  assert.equal(
    moveSlide(source, 0, 1),
    '<section data-round="keep"><section data-id="c">C</section><!-- disabled <section data-id="b">B</section> --><section data-id="a">A</section></section>',
  );
});

test("uses the same slide ranges for wrapped and sibling sections", async () => {
  const { insertSlideAt, slideRanges } = await import("../public/slide-order.mjs");
  const siblings =
    '<section data-id="a">A</section><SECTION data-id="b">B</SECTION><section data-id="c">C</section>';

  assert.deepEqual(slideRanges(siblings).map((slide) => slide.t), [
    '<section data-id="a">A</section>',
    '<SECTION data-id="b">B</SECTION>',
    '<section data-id="c">C</section>',
  ]);
  assert.equal(
    insertSlideAt(siblings, newSlide, 3),
    `${siblings}${newSlide}`,
  );
});
