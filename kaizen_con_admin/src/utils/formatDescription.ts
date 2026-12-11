/**
 * Utilities for safely formatting schedule descriptions that may contain
 * lightweight HTML tags such as <b>, <strong>, <i>, <em>, <u>, <p>, and <br>.
 */

const decodeCommonEntities = (text: string): string =>
  text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");

/**
 * Escapes arbitrary HTML and re-enables only simple formatting tags
 * (b, strong, i, em, u, p, br). When `inline` is true, line breaks are
 * collapsed into clean separators for single-line previews.
 */
export const toSafeDescriptionHtml = (
  rawText: string,
  options: { inline?: boolean } = {}
): string => {
  const { inline = false } = options;
  if (!rawText || typeof rawText !== "string") return "";

  const normalized = decodeCommonEntities(rawText).trim();
  if (!normalized) return "";

  const escaped = normalized
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

  if (inline) {
    return escaped
      .replace(/&lt;\s*\/?\s*p\s*&gt;/gi, " ")
      .replace(/&lt;\s*br\s*\/?\s*&gt;/gi, " · ")
      .replace(/\r?\n+/g, " · ")
      .replace(/&lt;\s*(\/?)\s*(b|strong|i|em|u)\s*&gt;/gi, "<$1$2>")
      .replace(/(?:\s*·\s*){2,}/g, " · ")
      .replace(/^\s*·\s*|\s*·\s*$/g, "")
      .replace(/\s{2,}/g, " ")
      .trim();
  }

  return escaped
    .replace(/&lt;\s*(\/?)\s*(b|strong|i|em|u|p)\s*&gt;/gi, "<$1$2>")
    .replace(/&lt;\s*br\s*\/?\s*&gt;/gi, "<br />")
    .replace(/\r?\n/g, "<br />");
};

/**
 * Strips HTML tags for plain-text length checks.
 */
export const stripDescriptionHtml = (rawText: string): string => {
  if (!rawText || typeof rawText !== "string") return "";
  return decodeCommonEntities(rawText)
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
};
