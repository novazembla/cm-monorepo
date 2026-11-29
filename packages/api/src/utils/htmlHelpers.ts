import { type DefaultTreeAdapterTypes, html as htmlSpec, parse } from "parse5";

type ParentNode = DefaultTreeAdapterTypes.ParentNode;
type ChildNode = DefaultTreeAdapterTypes.ChildNode;

// Walks the tree without recursion, so deeply nested markup cannot overflow the stack.
// A <template>'s content is held in `content`, not in `childNodes`, so it is skipped.
const descendants = function* (root: ParentNode): Generator<ChildNode> {
  const stack: ChildNode[] = [...root.childNodes].reverse();
  for (let node = stack.pop(); node !== undefined; node = stack.pop()) {
    yield node;
    if ("childNodes" in node)
      for (let i = node.childNodes.length - 1; i >= 0; i--)
        stack.push(node.childNodes[i]);
  }
};

// The first HTML <body> element in document order (none in a <frameset> document).
const findBody = (document: ParentNode): ParentNode | null => {
  for (const node of descendants(document))
    if (
      "tagName" in node &&
      node.tagName === "body" &&
      node.namespaceURI === htmlSpec.NS.HTML
    )
      return node;
  return null;
};

// The DOM's `textContent`: the data of all descendant text nodes in document order.
const textContent = (root: ParentNode): string => {
  let text = "";
  for (const node of descendants(root))
    if (node.nodeName === "#text" && "value" in node) text += node.value;
  return text;
};

// Scripting off, as in a DOM that does not run scripts: <noscript> content is markup.
const parseBody = (html: string): ParentNode | null =>
  findBody(parse(String(html ?? ""), { scriptingEnabled: false }));

// Elements whose start and end break the text: a word never runs on across them.
const BLOCK_ELEMENTS = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "dd",
  "details",
  "div",
  "dl",
  "dt",
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hr",
  "li",
  "main",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "summary",
  "table",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr",
  "ul",
]);

type TextPart = string | { brk: "line" | "paragraph" } | { br: true };

// The text of the body with the breaks between blocks: a paragraph starts and ends with a
// paragraph break, every other block with a line break, and a <br> is a line break of its own.
// Walks without recursion, like `descendants`, and reads the text nodes as `textContent` does.
const textParts = (root: ParentNode): TextPart[] => {
  const parts: TextPart[] = [];
  type Step = { node: ChildNode; leave: boolean };
  const stack: Step[] = [...root.childNodes]
    .reverse()
    .map((node) => ({ node, leave: false }));
  for (let step = stack.pop(); step !== undefined; step = stack.pop()) {
    const { node, leave } = step;
    const tag = "tagName" in node ? node.tagName : null;
    const brk =
      tag === "p"
        ? "paragraph"
        : tag && BLOCK_ELEMENTS.has(tag)
          ? "line"
          : null;
    if (leave) {
      if (brk) parts.push({ brk });
      continue;
    }
    if (node.nodeName === "#text" && "value" in node) parts.push(node.value);
    else if (tag === "br") parts.push({ br: true });
    if (brk) parts.push({ brk });
    if ("childNodes" in node) {
      stack.push({ node, leave: true });
      for (let i = node.childNodes.length - 1; i >= 0; i--)
        stack.push({ node: node.childNodes[i], leave: false });
    }
  }
  return parts;
};

// HTML's whitespace; a no-break space (&nbsp;) is kept as text.
const HTML_WHITESPACE = /[ \t\n\f\r]+/g;

/**
 * The plain text of HTML on one line, for cards, teasers and excerpts: every block start and end
 * (paragraph, list item, heading, table cell, ...) and every <br> becomes one space, runs of
 * whitespace become one space, entities are decoded and the text is trimmed. `null` for a document
 * without a body.
 */
export const htmlToString = (html: string): string | null => {
  try {
    const body = parseBody(html);
    if (!body) return null;
    return textParts(body)
      .map((part) => (typeof part === "string" ? part : " "))
      .join("")
      .replace(HTML_WHITESPACE, " ")
      .trim();
  } catch (err) {
    return null;
  }
};

/** The length of the visible text of HTML (the text nodes, without the tags). */
export const htmlTextLength = (html: string): number | null => {
  try {
    const body = parseBody(html);
    return body ? textContent(body).length : null;
  } catch (err) {
    return null;
  }
};

/**
 * The plain text of HTML with its line breaks, for text that keeps them (exports, the mission
 * statement): a <br> becomes a newline, a paragraph start or end a blank line and the start or
 * end of any other block a newline, so words never run on across blocks. Entities are decoded,
 * the text is trimmed, the whitespace inside a line is kept.
 */
export const htmlToText = (str: string | null | undefined): string => {
  let body: ParentNode | null = null;
  try {
    body = parseBody(String(str ?? ""));
  } catch (err) {
    return "";
  }
  if (!body) return "";

  let out = "";
  let pending: "line" | "paragraph" | null = null;
  const flush = () => {
    if (pending && out !== "") out += pending === "paragraph" ? "\n\n" : "\n";
    pending = null;
  };
  for (const part of textParts(body)) {
    if (typeof part === "string") {
      if (part === "") continue;
      flush();
      out += part;
    } else if ("br" in part) {
      flush();
      out += "\n";
    } else if (pending !== "paragraph") pending = part.brk;
  }
  return out.trim();
};

/** Escapes the five characters that make text markup. */
export const escapeHtml = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/**
 * Turns plain text into HTML paragraphs: the text is escaped, blocks separated by a blank line become
 * paragraphs and a single line break becomes a `<br>`.
 */
export const plainTextToHtml = (text: string) => {
  const normalized = text.replace(/\r\n?/g, "\n").trim();

  return normalized
    .split(/\n(?:[ \t]*\n)+/)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, "<br>")}</p>`)
    .join("");
};

export const convertToHtml = (str: string) => {
  let out = str.replace(/\r\n/g, "\n");
  out = out.replace(/\r/g, "\n");

  return (
    "<p>" + out.replace(/\n{2,}/g, "</p><p>").replace(/\n/g, "<br>") + "</p>"
  );
};

/**
 * The one-line plain text of HTML (`htmlToString`), cut after the word the limit falls in.
 * An empty string for anything that is not a non-empty string.
 */
export const htmlToTrimmedString = (val: unknown, length: number) => {
  if (typeof val !== "string" || val === "") return "";

  const str = htmlToString(val) ?? "";
  if (str.length <= length) return str;

  const wordEnd = str.slice(length).search(/\s/);
  return wordEnd === -1 ? str : str.slice(0, length + wordEnd);
};
