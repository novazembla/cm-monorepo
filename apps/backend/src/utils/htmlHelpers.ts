/**
 * The text of HTML. The markup is parsed into a document that is not part of the page, so nothing in it
 * (an image with an error handler, a script) loads or runs.
 */
export const htmlToString = (html: string): string | null => {
  try {
    if (typeof DOMParser !== "undefined") {
      return (
        new DOMParser().parseFromString(html, "text/html").body.textContent ??
        ""
      );
    } else {
      return html.replace(/(<([^>]+)>)/gi, "");
    }
  } catch (err) {
    return "";
  }
};

/** Escapes the five characters that make text markup. */
export const escapeHtml = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/** @public */
export const htmlToText = (str: string) => {
  let out = str.replace(/<br>/g, "BBBRRR<br>");
  out = out.replace(/<br\/>/g, "BBBRRR<br/>");
  out = out.replace(/<\/p>/g, "PPPPPP</p>");
  out = htmlToString(out) ?? "";
  out = out.replace(/BBBRRR/g, "\n");
  return out.replace(/PPPPPP/g, "\n\n").trim();
};

/** @public */
export const convertToHtml = (str: string) => {
  let out = str.replace(/\r\n/g, "\n");
  out = out.replace(/\r/g, "\n");

  return (
    "<p>" + out.replace(/\n{2,}/g, "</p><p>").replace(/\n/g, "<br>") + "</p>"
  );
};

export const isEmptyHtml = (html: string, fast?: boolean) => {
  if (!html) return true;

  if (typeof html !== "string") return true;

  if (html.length === 0) return true;

  try {
    if (typeof DOMParser !== "undefined" && !fast) {
      const dom = new DOMParser().parseFromString(html ?? "", "text/html");
      return (dom?.body?.textContent ?? "").trim().length === 0;
    } else {
      return (html ?? "").replace(/(<([^>]+)>)/gi, "").trim().length === 0;
    }
  } catch (err) {
    // silence is golden
  }
  return true;
};

/** @public */
export const htmlToTrimmedString = (val: any, length: number) => {
  if (typeof val !== "string") return val;

  const str = htmlToString(val) ?? "";

  if (str.length > length)
    return `${str.replace(new RegExp("^(.{" + length + "}[^\\s]*).*"), "$1")}`;

  return str;
};
