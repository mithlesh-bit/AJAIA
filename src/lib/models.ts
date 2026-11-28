import mongoose, { Schema, model, type InferSchemaType, type Model } from "mongoose";

/**
 * users: one row per email. Created on first OTP sign-in, or earlier when someone
 * shares a document with that email (verifiedAt stays null until they sign in).
 */
const UserSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, default: "", trim: true, maxlength: 60 },
    verifiedAt: { type: Date, default: null },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true },
);

/** otps: at most one live code per email. Only an HMAC of the code is stored. */
const OtpSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    // When the current code was emailed (drives the resend cooldown).
    sentAt: { type: Date, required: true },
    // TTL index: MongoDB deletes the row once it expires.
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true },
);

/** rate_limits: fixed-window counters shared by every server instance. */
const RateLimitSchema = new Schema({
  key: { type: String, required: true, unique: true },
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
});

// Shares are embedded in the document: they're always read together with it,
// a doc has a handful of collaborators at most, and an update is one atomic write.
const ShareSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    role: { type: String, enum: ["viewer", "editor"], required: true },
  },
  { _id: false },
);

const DocumentSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    // Sanitized HTML produced by the editor (or by a file import).
    content: { type: String, default: "" },
    owner: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    shares: { type: [ShareSchema], default: [] },
    // "Anyone with the link" access. Signed-in users only.
    linkAccess: {
      enabled: { type: Boolean, default: false },
      role: { type: String, enum: ["viewer", "editor"], default: "viewer" },
    },
    // Users who opened the doc through its link, so it shows in their "Shared with me".
    linkVisitors: { type: [Schema.Types.ObjectId], default: [], index: true },
    // Incremented on every content/title write; used for optimistic concurrency (409 on stale saves).
    version: { type: Number, default: 1 },
    importedFrom: { type: String, default: null },
  },
  { timestamps: true },
);
DocumentSchema.index({ "shares.user": 1 });

type WithId<T> = T & { _id: mongoose.Types.ObjectId };
export type UserRecord = WithId<InferSchemaType<typeof UserSchema>>;
export type OtpRecord = WithId<InferSchemaType<typeof OtpSchema>>;
export type RateLimitRecord = WithId<InferSchemaType<typeof RateLimitSchema>>;
export type DocumentRecord = WithId<InferSchemaType<typeof DocumentSchema>>;

// Reuse compiled models across hot reloads in dev.
export const User: Model<UserRecord> =
  (mongoose.models.User as Model<UserRecord>) ?? model<UserRecord>("User", UserSchema);
export const Otp: Model<OtpRecord> =
  (mongoose.models.Otp as Model<OtpRecord>) ?? model<OtpRecord>("Otp", OtpSchema);
export const RateLimit: Model<RateLimitRecord> =
  (mongoose.models.RateLimit as Model<RateLimitRecord>) ??
  model<RateLimitRecord>("RateLimit", RateLimitSchema, "rate_limits");
export const DocModel: Model<DocumentRecord> =
  (mongoose.models.Document as Model<DocumentRecord>) ??
  model<DocumentRecord>("Document", DocumentSchema);
