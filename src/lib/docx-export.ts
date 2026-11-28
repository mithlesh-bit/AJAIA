/**
 * "Download as Word": converts the editor's structured content (TipTap JSON) into a real
 * .docx with the docx library, in the browser. Headings, bold/italic/underline/strike,
 * highlight, links, alignment, bulleted + numbered (nested) lists, quotes, code and rules
 * carry over as native Word formatting. The library loads only when used.
 */
import type { JSONContent } from "@tiptap/core";

type Docx = typeof import("docx");
type Block = InstanceType<Docx["Paragraph"]>;
type Inline = InstanceType<Docx["TextRun"]> | InstanceType<Docx["ExternalHyperlink"]>;
type Align = "left" | "center" | "right" | "justify";

export function docxFileName(title: string): string {
  const safe = title.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
  return `${safe || "document"}.docx`;
}

export async function buildDocx(opts: { title: string; owner: string; json: JSONContent }): Promise<Blob> {
  const d: Docx = await import("docx");

  const ALIGN: Record<Align, (typeof d.AlignmentType)[keyof typeof d.AlignmentType]> = {
    left: d.AlignmentType.LEFT,
    center: d.AlignmentType.CENTER,
    right: d.AlignmentType.RIGHT,
    justify: d.AlignmentType.JUSTIFIED,
  };
  const HEADING = { 1: d.HeadingLevel.HEADING_1, 2: d.HeadingLevel.HEADING_2, 3: d.HeadingLevel.HEADING_3 } as const;
  let listInstance = 0; // every numbered list restarts at 1

  function inlines(nodes: JSONContent[] = [], extra: { italics?: boolean } = {}): Inline[] {
    const out: Inline[] = [];
    for (const n of nodes) {
      if (n.type === "hardBreak") {
        out.push(new d.TextRun({ text: "", break: 1 }));
        continue;
      }
      if (n.type !== "text" || !n.text) continue;
      const marks = Object.fromEntries((n.marks ?? []).map((m) => [m.type, m.attrs ?? {}]));
      const run = {
        text: n.text,
        bold: "bold" in marks,
        italics: "italic" in marks || extra.italics,
        strike: "strike" in marks,
        underline: "underline" in marks ? {} : undefined,
        highlight: "highlight" in marks ? ("yellow" as const) : undefined,
        font: "code" in marks ? "Consolas" : undefined,
      };
      const href = (marks.link as { href?: string } | undefined)?.href;
      out.push(
        href
          ? new d.ExternalHyperlink({ link: href, children: [new d.TextRun({ ...run, style: "Hyperlink" })] })
          : new d.TextRun(run),
      );
    }
    return out;
  }

  const align = (n: JSONContent) => ALIGN[(n.attrs?.textAlign as Align) ?? "left"];

  function blocks(nodes: JSONContent[] = [], ctx: { list?: { kind: "bullets" | "numbers"; level: number; instance: number }; quote?: boolean } = {}): Block[] {
    const out: Block[] = [];
    for (const n of nodes) {
      switch (n.type) {
        case "paragraph":
          out.push(
            new d.Paragraph({
              children: inlines(n.content, { italics: ctx.quote }),
              alignment: align(n),
              ...(ctx.list
                ? ctx.list.kind === "bullets"
                  ? { bullet: { level: ctx.list.level } }
                  : { numbering: { reference: "numbers", level: ctx.list.level, instance: ctx.list.instance } }
                : {}),
              ...(ctx.quote
                ? { indent: { left: 567 }, border: { left: { style: d.BorderStyle.SINGLE, size: 12, color: "C9C3F7", space: 8 } } }
                : {}),
              spacing: { after: ctx.list ? 60 : 160 },
            }),
          );
          break;
        case "heading": {
          const level = Math.min(3, Math.max(1, Number(n.attrs?.level ?? 1))) as 1 | 2 | 3;
          out.push(new d.Paragraph({ heading: HEADING[level], alignment: align(n), children: inlines(n.content) }));
          break;
        }
        case "bulletList":
        case "orderedList": {
          const kind = n.type === "bulletList" ? "bullets" : "numbers";
          const level = ctx.list ? ctx.list.level + 1 : 0;
          const instance = kind === "numbers" ? ++listInstance : 0;
          for (const item of n.content ?? []) {
            // A list item holds its paragraph(s) plus any nested list.
            out.push(...blocks(item.content, { ...ctx, list: { kind, level: Math.min(level, 8), instance } }));
          }
          break;
        }
        case "blockquote":
          out.push(...blocks(n.content, { ...ctx, quote: true }));
          break;
        case "codeBlock":
          out.push(
            new d.Paragraph({
              children: [new d.TextRun({ text: (n.content ?? []).map((c) => c.text ?? "").join(""), font: "Consolas", size: 20 })],
              shading: { type: d.ShadingType.CLEAR, fill: "F1EFF6", color: "auto" },
            }),
          );
          break;
        case "horizontalRule":
          out.push(new d.Paragraph({ border: { bottom: { style: d.BorderStyle.SINGLE, size: 6, color: "D9D5E2", space: 1 } } }));
          break;
        default:
          if (n.content) out.push(...blocks(n.content, ctx));
      }
    }
    return out;
  }

  const body = blocks(opts.json.content);
  const doc = new d.Document({
    creator: opts.owner,
    title: opts.title,
    description: "Exported from Ajaia Docs",
    styles: {
      default: { document: { run: { font: "Calibri", size: 22 } } },
    },
    numbering: {
      config: [
        {
          reference: "numbers",
          levels: Array.from({ length: 9 }, (_, level) => ({
            level,
            format: [d.LevelFormat.DECIMAL, d.LevelFormat.LOWER_LETTER, d.LevelFormat.LOWER_ROMAN][level % 3],
            text: `%${level + 1}.`,
            alignment: d.AlignmentType.START,
            style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
          })),
        },
      ],
    },
    sections: [
      {
        properties: { page: { size: { width: 11906, height: 16838 } } }, // A4
        children: [
          new d.Paragraph({ heading: d.HeadingLevel.TITLE, children: [new d.TextRun(opts.title)] }),
          ...(body.length ? body : [new d.Paragraph("")]),
        ],
      },
    ],
  });
  return d.Packer.toBlob(doc);
}

export async function downloadDocumentDocx(opts: { title: string; owner: string; json: JSONContent }) {
  const blob = await buildDocx(opts);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = docxFileName(opts.title);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
