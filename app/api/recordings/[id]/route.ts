import { one } from "@/lib/db";
import { handle, HttpError, requireUser } from "@/lib/auth";

// GET → the audio, for the <audio> player. Supports Range requests (Safari / iPhone needs them to play).
export const GET = handle(async (req: Request, ctx: RouteContext<"/api/recordings/[id]">) => {
  const range = req.headers.get("range");
  const user = await requireUser();
  const { id } = await ctx.params;
  const rec = await one<{ audio: Buffer; mime: string }>(
    "SELECT audio, mime FROM note_recordings WHERE id = $1 AND user_id = $2",
    [Number(id), user.id],
  );
  if (!rec) throw new HttpError(404, "Recording not found");
  const audio = new Uint8Array(rec.audio);
  const total = audio.length;
  const headers = { "Content-Type": rec.mime, "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600" };

  const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
  if (m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : Math.max(0, total - Number(m[2]));
    let end = m[1] && m[2] ? Number(m[2]) : total - 1;
    end = Math.min(end, total - 1);
    start = Math.min(start, total);
    if (start > end) {
      return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${total}` } });
    }
    return new Response(audio.slice(start, end + 1), {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${total}`, "Content-Length": String(end - start + 1) },
    });
  }
  return new Response(audio, { headers: { ...headers, "Content-Length": String(total) } });
});

export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/recordings/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await one("DELETE FROM note_recordings WHERE id = $1 AND user_id = $2", [Number(id), user.id]);
  return Response.json({ ok: true });
});
