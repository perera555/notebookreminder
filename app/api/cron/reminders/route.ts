import { processDueReminders } from "@/lib/reminders";

// Run this every minute from a scheduler (Vercel Cron on Pro, or a free service such as cron-job.org)
// so reminders reach phones and watches even when the app is closed.
// Auth: header "Authorization: Bearer <CRON_SECRET>" or query "?secret=<CRON_SECRET>".
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const url = new URL(req.url);
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? url.searchParams.get("secret");
  if (!secret || given !== secret) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const fired = await processDueReminders();
  return Response.json({ fired: fired.length, at: new Date().toISOString() });
}
