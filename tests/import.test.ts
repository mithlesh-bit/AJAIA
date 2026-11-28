import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { describe, expect, it } from "vitest";
import { HttpError } from "@/lib/errors";
import { MAX_IMPORT_BYTES, fileToDocument } from "@/lib/import";

const buf = (s: string) => Buffer.from(s, "utf8");

async function expectHttpError(promise: Promise<unknown>, status: number) {
  const err = await promise.catch((e) => e);
  expect(err).toBeInstanceOf(HttpError);
  expect((err as HttpError).status).toBe(status);
}

describe("file import", () => {
  it("turns plain text into paragraphs and escapes HTML", async () => {
    const { title, html } = await fileToDocument("Meeting notes.txt", buf("Line one\nline two\n\n<b>not bold</b>"));
    expect(title).toBe("Meeting notes");
    expect(html).toBe("<p>Line one<br />line two</p><p>&lt;b&gt;not bold&lt;/b&gt;</p>");
  });

  it("keeps markdown structure: headings, emphasis, lists", async () => {
    const { html } = await fileToDocument("plan.md", buf("# Plan\n\nSome **bold** and _italic_.\n\n- one\n- two\n\n1. first"));
    expect(html).toContain("<h1>Plan</h1>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<em>italic</em>");
    expect(html).toMatch(/<ul>\s*<li>one<\/li>/);
    expect(html).toContain("<ol>");
  });

  it("strips scripts and event handlers from imported markdown", async () => {
    const { html } = await fileToDocument(
      "evil.md",
      buf('Hello <script>alert(1)</script><img src=x onerror="alert(1)"> [x](javascript:alert(1))'),
    );
    expect(html).not.toMatch(/script|onerror|<img|javascript:/i);
    expect(html).toContain("Hello");
  });

  it("converts a real .docx, preserving headings and bold", async () => {
    const docx = new Document({
      sections: [
        {
          children: [
            new Paragraph({ text: "Quarterly Review", heading: HeadingLevel.HEADING_1 }),
            new Paragraph({ children: [new TextRun("Revenue was "), new TextRun({ text: "up 12%", bold: true })] }),
          ],
        },
      ],
    });
    const { title, html } = await fileToDocument("Q3 review.docx", await Packer.toBuffer(docx));
    expect(title).toBe("Q3 review");
    expect(html).toContain("<h1>Quarterly Review</h1>");
    expect(html).toContain("<strong>up 12%</strong>");
  });

  it("rejects unsupported, empty, oversized and fake files", async () => {
    await expectHttpError(fileToDocument("photo.png", buf("x")), 415);
    await expectHttpError(fileToDocument("empty.txt", Buffer.alloc(0)), 400);
    await expectHttpError(fileToDocument("big.txt", Buffer.alloc(MAX_IMPORT_BYTES + 1, 97)), 413);
    await expectHttpError(fileToDocument("renamed.docx", buf("just text")), 400);
  });
});
