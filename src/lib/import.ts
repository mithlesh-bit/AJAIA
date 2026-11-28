import mammoth from "mammoth";
import { marked } from "marked";
import { HttpError, badRequest } from "./errors";
import { sanitizeDocumentHtml } from "./sanitize";

/** Single source of truth for what the importer accepts (also shown in the UI). */
export const SUPPORTED_EXTENSIONS = [".txt", ".md", ".docx"] as const;
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024; // 2 MB
/** A .docx is a zip; refuse archives that would inflate past this (zip-bomb protection). */
export const MAX_DOCX_UNCOMPRESSED_BYTES = 30 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 2000;

/**
 * Sums the uncompressed sizes declared in a zip's central directory without inflating anything.
 * Returns null if the archive structure can't be read.
 */
export function zipUncompressedSize(buf: Buffer): { total: number; entries: number } | null {
  // End of central directory record: signature 0x06054b50, within the last 64 KB + 22 bytes.
  const minEocd = Math.max(0, buf.length - 0xffff - 22);
  let eocd = -1;
  for (let i = buf.length - 22; i >= minEocd; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const entries = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);
  let total = 0;
  for (let n = 0; n < entries; n++) {
    if (offset + 46 > buf.length || buf.readUInt32LE(offset) !== 0x02014b50) return null;
    total += buf.readUInt32LE(offset + 24); // uncompressed size
    offset += 46 + buf.readUInt16LE(offset + 28) + buf.readUInt16LE(offset + 30) + buf.readUInt16LE(offset + 32);
  }
  return { total, entries };
}

type Ext = (typeof SUPPORTED_EXTENSIONS)[number];

function extensionOf(filename: string): Ext | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".markdown")) return ".md";
  return SUPPORTED_EXTENSIONS.find((ext) => lower.endsWith(ext)) ?? null;
}

export function titleFromFilename(filename: string): string {
  const base = filename.replace(/^.*[\\/]/, "").replace(/\.[^.]+$/, "").trim();
  return (base || "Imported document").slice(0, 200);
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Blank lines separate paragraphs; single newlines become line breaks. */
export function plainTextToHtml(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((para) => para.trim())
    .filter(Boolean)
    .map((para) => `<p>${escapeHtml(para).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

export interface ImportedDocument {
  title: string;
  html: string;
}

/**
 * Turns an uploaded file into sanitized editor HTML.
 * Throws HttpError with a user-facing message for anything we can't handle.
 */
export async function fileToDocument(filename: string, data: Buffer): Promise<ImportedDocument> {
  const ext = extensionOf(filename);
  if (!ext) {
    throw new HttpError(
      415,
      `Unsupported file type. Supported types: ${SUPPORTED_EXTENSIONS.join(", ")}`,
    );
  }
  if (data.length === 0) throw badRequest("The file is empty");
  if (data.length > MAX_IMPORT_BYTES) throw new HttpError(413, "File is larger than 2 MB");

  let html: string;
  if (ext === ".docx") {
    // A .docx is a zip archive; reject anything that isn't before handing it to the parser.
    if (data[0] !== 0x50 || data[1] !== 0x4b) throw badRequest("That file is not a valid .docx");
    const zip = zipUncompressedSize(data);
    if (!zip) throw badRequest("That file is not a valid .docx");
    if (zip.total > MAX_DOCX_UNCOMPRESSED_BYTES || zip.entries > MAX_ZIP_ENTRIES) {
      throw new HttpError(413, "That .docx is too large once unpacked");
    }
    try {
      html = (await mammoth.convertToHtml({ buffer: data })).value;
    } catch {
      throw badRequest("Couldn't read that .docx file. Is it corrupted?");
    }
  } else {
    const text = data.toString("utf8").replace(/^\uFEFF/, ""); // strip a UTF-8 byte-order mark
    html = ext === ".md" ? await marked.parse(text, { gfm: true }) : plainTextToHtml(text);
  }

  return { title: titleFromFilename(filename), html: sanitizeDocumentHtml(html) };
}
