const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const test = require("node:test");

const stylesheetPath = path.join(__dirname, "..", "public", "editor.css");
const editorScriptPath = path.join(__dirname, "..", "public", "editor.js");

test("places the full-document editor in the main workspace column", async () => {
  const stylesheet = await fs.readFile(stylesheetPath, "utf8");

  assert.match(stylesheet, /\.all\s*\{[^}]*grid-column:\s*3\s*;/s);
});

test("lets the full-document textarea use the available height", async () => {
  const stylesheet = await fs.readFile(stylesheetPath, "utf8");

  assert.match(stylesheet, /\.all #a\s*\{[^}]*height:\s*100%\s*;/s);
});

test("keeps main editor columns inside the viewport", async () => {
  const stylesheet = await fs.readFile(stylesheetPath, "utf8");

  assert.match(stylesheet, /\.editor-stage\s*>\s*\*\s*\{[^}]*min-width:\s*0\s*;/s);
  assert.match(stylesheet, /\.media\s*\{[^}]*overflow-wrap:\s*anywhere\s*;/s);
});

test("prevents grid tracks from growing past the workspace", async () => {
  const stylesheet = await fs.readFile(stylesheetPath, "utf8");

  assert.match(stylesheet, /#workspace\s*\{[^}]*min-width:\s*0\s*;/s);
  assert.match(
    stylesheet,
    /\.editor-stage\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1\.6fr\)\s+minmax\(280px,\s*0\.8fr\)\s*;/s,
  );
});

test("keeps lower editor panels within their available height", async () => {
  const stylesheet = await fs.readFile(stylesheetPath, "utf8");

  assert.match(
    stylesheet,
    /\.editor-stage\s*>\s*\*\s*\{[^}]*min-height:\s*0\s*;[^}]*overflow:\s*auto\s*;/s,
  );
});

test("keeps the code editor from shrinking inside the editor column", async () => {
  const stylesheet = await fs.readFile(stylesheetPath, "utf8");

  assert.match(stylesheet, /\.editor-column #code\s*\{[^}]*flex:\s*0 0 7\.5em\s*;/s);
  assert.match(stylesheet, /\.editor-column #code\s*\{[^}]*min-height:\s*7\.5em\s*;/s);
  assert.match(stylesheet, /\.editor-column #code\s*\{[^}]*tab-size:\s*2\s*;/s);
});

test("prevents the preview flex item from widening the editor", async () => {
  const stylesheet = await fs.readFile(stylesheetPath, "utf8");

  assert.match(stylesheet, /#preview\s*\{[^}]*min-width:\s*0\s*;/s);
  assert.match(stylesheet, /\.slide-frame\s*\{[^}]*min-width:\s*0\s*;/s);
});

test("preserves sidebar scroll position when switching slides", async () => {
  const script = await fs.readFile(editorScriptPath, "utf8");

  assert.match(
    script,
    /sidebarScrollTop=document\.querySelector\('aside\.panel'\)\?\.scrollTop\|\|0;/,
  );
  assert.match(
    script,
    /let nextSidebar=document\.querySelector\('aside\.panel'\);if\(nextSidebar\)nextSidebar\.scrollTop=sidebarScrollTop/,
  );
});

test("places visual templates in an adjacent vertical sidebar", async () => {
  const [script, stylesheet] = await Promise.all([
    fs.readFile(editorScriptPath, "utf8"),
    fs.readFile(stylesheetPath, "utf8"),
  ]);

  assert.match(script, /<aside id="template-panel" class="panel template-panel">/);
  assert.match(script, /template-panel-content/);
  assert.match(script, /class="\$\{i===ri\?' selected':''\}" data-r=/);
  assert.match(script, /class="\$\{i===si\?' selected':''\}" draggable="true" data-s=/);
  assert.match(script, /draggable="true" data-s="\$\{i\}"/);
  assert.match(script, /data-slide-drop=/);
  assert.match(script, /function bindSlideSorting\(/);
  assert.match(script, /if\(draggedSlideIndex===null\)return/);
  assert.match(script, /if\(!round\|\|from===to\)return false/);
  assert.match(script, /if\(next===round\)\{si=to;draw\(\);return true\}/);
  assert.match(script, /put\(q\.index\+q\[0\]\.indexOf\(q\[3\]\),q\[3\]\.length,markup\);s\.textContent='Несохраненные изменения'/);
  assert.match(stylesheet, /#workspace\s*\{[^}]*grid-template-columns:\s*310px\s+190px\s+minmax\(0,\s*1fr\)\s*;/s);
  assert.match(stylesheet, /\.template-panel\s*\{[^}]*overflow:\s*hidden\s*;/s);
  assert.match(stylesheet, /\.panel\s*>\s*button\.selected\s*\{/);
});

test("places slide settings beside the preview and media below", async () => {
  const [script, stylesheet] = await Promise.all([
    fs.readFile(editorScriptPath, "utf8"),
    fs.readFile(stylesheetPath, "utf8"),
  ]);

  assert.match(script, /<div class="editor-stage"><div class="preview-pane">[^]*<div id="preview"><\/div><\/div><div class="editor-column">/);
  assert.match(stylesheet, /\.editor-stage\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1\.6fr\)\s+minmax\(280px,\s*0\.8fr\)\s*;/s);
  assert.match(stylesheet, /\.media-list\s*\{[^}]*grid-column:\s*1\s*\/\s*-1\s*;/s);
});

test("keeps visual slide metadata inside the settings column", async () => {
  const script = await fs.readFile(editorScriptPath, "utf8");

  assert.match(script, /<div id="visual-toolbar" class="visual-toolbar"><\/div><div class="editor-toolbar">/);
  assert.match(script, /<div class="editor-toolbar"><button id="code-toggle"/);
  assert.match(script, /document\.querySelector\('#visual-toolbar'\)/);
  assert.doesNotMatch(script, /stage\.before\(toolbar\)/);
});

test("keeps the preview in the main editor row", async () => {
  const [script, stylesheet] = await Promise.all([
    fs.readFile(editorScriptPath, "utf8"),
    fs.readFile(stylesheetPath, "utf8"),
  ]);

  assert.match(
    stylesheet,
    /#workspace\s*>\s*section\.panel\.editor\s*\{[^}]*grid-template-rows:\s*minmax\(360px,\s*1fr\)\s+minmax\(170px,\s*28vh\)\s*;/s,
  );
  assert.match(script, /id="preview-aspect"/);
  assert.match(script, /16:9/);
  assert.match(script, /3:4/);
  assert.match(stylesheet, /--preview-ratio/);
  assert.doesNotMatch(stylesheet, /media-collapsed/);
});
