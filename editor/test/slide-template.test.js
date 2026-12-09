const assert = require("node:assert/strict");
const test = require("node:test");

function fakeElement(attributes = {}) {
  const values = new Map(Object.entries(attributes));
  return {
    get attributes() {
      return [...values].map(([name, value]) => ({ name, value }));
    },
    getAttribute(name) {
      return values.has(name) ? values.get(name) : null;
    },
    setAttribute(name, value) {
      values.set(name, String(value));
    },
    removeAttribute(name) {
      values.delete(name);
    },
  };
}

test("preserves existing slide parameters when switching templates", async () => {
  const { preserveSlideSettings } = await import("../public/slide-template.mjs");
  const source = fakeElement({
    "data-autoslide": "55000",
    "data-autoslide-auto": "",
    "data-transition": "fade",
    "q-num": "2",
    "start-audio": "",
    volumehalf: "",
    "data-custom": "keep",
    "data-template": "question-image",
    class: "old-slide",
  });
  const target = fakeElement({
    "data-autoslide": "40000",
    "q-num": "1",
    "data-autoslide-auto": "",
    "stop-audio": "",
    "data-template": "answer",
    class: "new-template",
  });

  preserveSlideSettings(source, target, "answer-video");

  assert.equal(target.getAttribute("data-autoslide"), "55000");
  assert.equal(target.getAttribute("data-autoslide-auto"), "");
  assert.equal(target.getAttribute("data-transition"), "fade");
  assert.equal(target.getAttribute("q-num"), "2");
  assert.equal(target.getAttribute("start-audio"), "");
  assert.equal(target.getAttribute("stop-audio"), null);
  assert.equal(target.getAttribute("volumehalf"), "");
  assert.equal(target.getAttribute("data-custom"), "keep");
  assert.equal(target.getAttribute("data-template"), "answer-video");
  assert.equal(target.getAttribute("class"), "new-template");
});
