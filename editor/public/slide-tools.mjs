const HEADING_TAG = /^H([1-6])$/i;

function stripAttributes(attributes) {
  return attributes.replace(/\s+(?:class|style)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
}

export function stripSectionPresentation(value) {
  if (typeof value === "string") {
    return value.replace(/(<section\b)([^>]*)(>)/gi, (_, open, attributes, close) => `${open}${stripAttributes(attributes)}${close}`);
  }

  if (!value) return value;
  const sections = [];
  if (value.tagName?.toLowerCase() === "section") sections.push(value);
  sections.push(...(value.querySelectorAll?.("section") || []));
  sections.forEach((section) => {
    section.removeAttribute("class");
    section.removeAttribute("style");
  });
  return value;
}

export function nextHeadingTag(tagName, direction) {
  const match = String(tagName || "").match(HEADING_TAG);
  const step = Number(direction);
  if (!match || !Number.isFinite(step) || step === 0) return null;
  const level = Math.min(6, Math.max(1, Number(match[1]) + Math.sign(step)));
  return `h${level}`;
}
