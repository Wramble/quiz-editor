const BARE_SLIDE_ATTRIBUTES = new Set([
  "q-num",
  "start-audio",
  "stop-audio",
  "volumehalf",
  "volumefull",
]);

function isSlideSettingAttribute(name) {
  const normalized = name.toLowerCase();
  return normalized.startsWith("data-") || BARE_SLIDE_ATTRIBUTES.has(normalized);
}

export function preserveSlideSettings(source, target, template) {
  for (const attribute of target.attributes) {
    const name = attribute.name.toLowerCase();
    if (name !== "data-template" && !name.startsWith("data-editor-") && isSlideSettingAttribute(name))
      target.removeAttribute(attribute.name);
  }
  for (const attribute of source.attributes) {
    const name = attribute.name.toLowerCase();
    if (name === "data-template" || name.startsWith("data-editor-")) continue;
    if (isSlideSettingAttribute(name))
      target.setAttribute(attribute.name, attribute.value);
  }
  target.setAttribute("data-template", template);
  return target;
}
