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

export const htmlToString = (html: string, fast?: boolean): string | null => {
  try {
    if (fast) return html.replace(/(<([^>]+)>)/gi, "");

    // Scripting off, as in a DOM that does not run scripts: <noscript> content is markup.
    const document = parse(String(html ?? ""), { scriptingEnabled: false });
    const body = findBody(document);
    return body ? textContent(body) : null;
  } catch (err) {
    return null;
  }
};

export const htmlToText = (str: string | null | undefined): string => {
  let out = String(str ?? "").replace(/<br>/g, "BBBRRR<br>");
  out = out.replace(/<br\/>/g, "BBBRRR<br/>");
  out = out.replace(/<\/p>/g, "PPPPPP</p>");
  out = htmlToString(out) ?? "";
  out = out.replace(/BBBRRR/g, "\n");
  return out.replace(/PPPPPP/g, "\n\n").trim();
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

export const htmlToTrimmedString = (
  val: any,
  length: number,
  fast?: boolean
) => {
  if (typeof val !== "string" || val === "") return "";

  let str = htmlToString(val, fast) ?? "";

  if (str.length > length)
    return str.replace(new RegExp("^(.{" + length + "}[^\\s]*).*"), "$1");

  return str;
};
