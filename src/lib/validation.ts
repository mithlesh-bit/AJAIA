import { z } from "zod";

const email = z
  .string({ message: "Email is required" })
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email({ message: "Enter a valid email address" }));

const title = z
  .string()
  .trim()
  .min(1, "Title can't be empty")
  .max(200, "Title must be 200 characters or fewer");

const shareRole = z.enum(["viewer", "editor"], { message: "Role must be viewer or editor" });

export const MAX_CONTENT_CHARS = 1_000_000;

export const otpRequestSchema = z.object({ email });

export const otpVerifySchema = z.object({
  email,
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code"),
});

export const profileSchema = z.object({
  name: z.string().trim().min(1, "Name can't be empty").max(60, "Name must be 60 characters or fewer"),
});

export const createDocumentSchema = z.object({
  title: title.optional(),
});

export const updateDocumentSchema = z
  .object({
    title: title.optional(),
    content: z.string().max(MAX_CONTENT_CHARS, "Document is too large").optional(),
    // The version the client last saw. A mismatch means someone else saved first.
    version: z.number().int().positive(),
  })
  .refine((v) => v.title !== undefined || v.content !== undefined, {
    message: "Nothing to update",
  });

export const shareSchema = z.object({ email, role: shareRole });

export const linkAccessSchema = z.object({
  enabled: z.boolean(),
  role: shareRole,
});

export type UpdateDocumentInput = z.infer<typeof updateDocumentSchema>;
export type ShareInput = z.infer<typeof shareSchema>;
export type LinkAccessInput = z.infer<typeof linkAccessSchema>;
