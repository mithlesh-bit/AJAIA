/**
 * Client-side "Download PDF": converts the document's (already sanitized) HTML into a
 * real text PDF with pdfmake. A4 pages, a title block, and "page / total" numbers.
 * The libraries (~2 MB with fonts) load only when the user clicks Download.
 */

const INK = "#17161c";
const MUTED = "#6e6b78";

/** TipTap wraps list-item text in <p>; flatten that so lists don't get paragraph gaps in the PDF. */
function prepareHtml(html: string): string {
  return html
    .replace(/<li([^>]*)>\s*<p[^>]*>([\s\S]*?)<\/p>\s*<\/li>/g, "<li$1>$2</li>")
    .replace(/<p[^>]*>\s*<\/p>/g, "<p>&nbsp;</p>");
}

export function pdfFileName(title: string): string {
  const safe = title.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
  return `${safe || "document"}.pdf`;
}

export async function downloadDocumentPdf(opts: { title: string; html: string; owner: string }) {
  const [pdfMakeModule, vfsModule, htmlToPdfmakeModule] = await Promise.all([
    import("pdfmake/build/pdfmake"),
    import("pdfmake/build/vfs_fonts"),
    import("html-to-pdfmake"),
  ]);
  const pdfMake = (pdfMakeModule.default ?? pdfMakeModule) as PdfMakeBrowser;
  const vfs = (vfsModule as { default?: Record<string, string> }).default ?? (vfsModule as unknown as Record<string, string>);
  pdfMake.addVirtualFileSystem(vfs);
  const htmlToPdfmake = (htmlToPdfmakeModule.default ?? htmlToPdfmakeModule) as HtmlToPdfmake;

  const body = htmlToPdfmake(prepareHtml(opts.html) || "<p>&nbsp;</p>", {
    removeExtraBlanks: true,
    defaultStyles: {
      p: { margin: [0, 0, 0, 8] },
      h1: { fontSize: 22, bold: true, margin: [0, 14, 0, 6] },
      h2: { fontSize: 17, bold: true, margin: [0, 12, 0, 5] },
      h3: { fontSize: 14, bold: true, margin: [0, 10, 0, 4] },
      ul: { margin: [0, 0, 0, 8] },
      ol: { margin: [0, 0, 0, 8] },
      li: { margin: [0, 0, 0, 2] },
      a: { color: "#5b4fe9", decoration: "underline" },
      mark: { background: "#ffe8a3" },
      blockquote: { margin: [14, 2, 0, 8], color: "#44424d", italics: true },
      code: { background: "#f1eff6" },
      pre: { margin: [0, 4, 0, 8], background: "#f1eff6" },
    },
  });

  const docDefinition = {
    pageSize: "A4",
    pageMargins: [56, 60, 56, 64],
    info: { title: opts.title, author: opts.owner, creator: "Ajaia Docs" },
    defaultStyle: { font: "Roboto", fontSize: 11, lineHeight: 1.3, color: INK },
    footer: (current: number, total: number) => ({
      text: `${current} / ${total}`,
      alignment: "center",
      fontSize: 8.5,
      color: MUTED,
      margin: [0, 28, 0, 0],
    }),
    content: [
      { text: opts.title, fontSize: 24, bold: true, margin: [0, 0, 0, 4] },
      { text: `${opts.owner} · Ajaia Docs`, fontSize: 9, color: MUTED, margin: [0, 0, 0, 10] },
      { canvas: [{ type: "line", x1: 0, y1: 0, x2: 483, y2: 0, lineWidth: 0.6, lineColor: "#e2dfe8" }], margin: [0, 0, 0, 16] },
      ...(Array.isArray(body) ? body : [body]),
    ],
  };

  await pdfMake.createPdf(docDefinition).download(pdfFileName(opts.title));
}

/* Minimal shapes for the two libraries' browser builds. */
interface PdfMakeBrowser {
  addVirtualFileSystem(vfs: Record<string, string>): void;
  createPdf(def: unknown): { download(name: string): Promise<void> };
}
type HtmlToPdfmake = (html: string, options?: Record<string, unknown>) => unknown;
