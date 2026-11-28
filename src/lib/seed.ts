import { User } from "./models";

/**
 * Demo accounts for reviewers. Their @ajaia.test inboxes don't exist, so they sign in
 * with a fixed code instead of an emailed one. This applies ONLY to these three addresses.
 */
export const DEMO_OTP = "123456";
export const SEED_USERS = [
  { email: "alice@ajaia.test", name: "Alice Sharma" },
  { email: "bob@ajaia.test", name: "Bob Mehta" },
  { email: "carol@ajaia.test", name: "Carol Iyer" },
] as const;

export const isDemoEmail = (email: string) => SEED_USERS.some((u) => u.email === email);

/** Idempotent: creates any missing demo user, never overwrites existing ones. */
export async function ensureSeedUsers() {
  const now = new Date();
  const emails = SEED_USERS.map((u) => u.email);
  await User.bulkWrite([
    ...SEED_USERS.map((u) => ({
      updateOne: {
        filter: { email: u.email },
        update: { $setOnInsert: { ...u, verifiedAt: now } },
        upsert: true,
      },
    })),
    // Migrate demo rows created by the earlier password-based version.
    {
      updateMany: {
        filter: { email: { $in: emails }, verifiedAt: null },
        update: { $set: { verifiedAt: now }, $unset: { passwordHash: "" } },
      },
    },
  ]);
}
