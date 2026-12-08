import { handle, requireUser } from "@/lib/auth";
import { processDueReminders } from "@/lib/reminders";

// Called every ~30s by the open app. Fires the user's due reminders (push + returned for an in-app alert).
export const POST = handle(async () => {
  const user = await requireUser();
  const fired = await processDueReminders(user.id);
  return Response.json({ fired });
});
