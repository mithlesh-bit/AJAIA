import { connectDb } from "./db";
import { forbidden } from "./errors";
import { User } from "./models";
import { isDemoEmail } from "./seed";

/**
 * Sets a user's display name. Demo accounts are shared by every reviewer, so their names are
 * fixed (otherwise one visitor could rename "Alice" to impersonate someone in invitations).
 */
export async function updateDisplayName(user: { id: string; email: string }, name: string): Promise<void> {
  if (isDemoEmail(user.email)) throw forbidden("Demo accounts can't be renamed");
  await connectDb();
  await User.updateOne({ _id: user.id }, { $set: { name } });
}
