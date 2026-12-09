import { strToU8, zipSync } from "fflate";

const MEDIA_ATTRIBUTE_PATTERN = /\b(src|poster|data-background(?:-[\w-]+)?)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi;

export class QuizExportError extends Error {
  constructor(path, cause) {
    super(`Не удалось включить медиа в экспорт: ${path}`);
    this.name = "QuizExportError";
    this.path = path;
    this.cause = cause;
  }
}

function normalizeMediaReference(value) {
  const raw = decodeHtmlAttribute(String(value || "").trim().replaceAll("\\", "/"));
  if (!raw || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(raw)) return null;
  const withoutQuery = raw.split(/[?#]/, 1)[0].replace(/^\.\//, "");
  if (!withoutQuery.startsWith("media/") || withoutQuery === "media/") return null;
  if (withoutQuery.includes("..")) return null;
  return withoutQuery;
}

function decodeHtmlAttribute(value) {
  return value.replace(/&(?:amp|quot|apos|lt|gt|#39|#x27|#(\d+)|#x([\da-f]+));/gi, (match, decimal, hexadecimal) => {
    if (decimal) return String.fromCodePoint(Number(decimal));
    if (hexadecimal) return String.fromCodePoint(Number.parseInt(hexadecimal, 16));
    return {
      "&amp;": "&",
      "&quot;": '"',
      "&apos;": "'",
      "&lt;": "<",
      "&gt;": ">",
      "&#39;": "'",
      "&#x27;": "'",
    }[match.toLowerCase()] || match;
  });
}

function valuesFromAttribute(attribute, value) {
  return attribute === "data-background-video" ? value.split(",") : [value];
}

export function collectMediaReferences(html) {
  const references = new Set();
  const source = String(html || "").replace(/<!--[\s\S]*?-->/g, "");
  for (const match of source.matchAll(MEDIA_ATTRIBUTE_PATTERN)) {
    const attribute = match[1].toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? "";
    for (const candidate of valuesFromAttribute(attribute, value)) {
      const path = normalizeMediaReference(candidate);
      if (path) references.add(path);
    }
  }
  return [...references].sort((a, b) => a.localeCompare(b));
}

export async function buildQuizZip({ html, readMedia }) {
  const entries = { "index.html": strToU8(String(html || "")) };
  for (const path of collectMediaReferences(html)) {
    try {
      const bytes = await readMedia(path);
      if (!(bytes instanceof Uint8Array)) throw new Error("Media reader must return Uint8Array");
      entries[path] = bytes;
    } catch (error) {
      throw new QuizExportError(path, error);
    }
  }
  return zipSync(entries, { level: 0 });
}
