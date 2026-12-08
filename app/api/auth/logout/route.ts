import { clearSessionCookie, handle } from "@/lib/auth";

export const POST = handle(async () => {
  await clearSessionCookie();
  return Response.json({ ok: true });
});
