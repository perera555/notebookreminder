import { one, sql } from "@/lib/db";
import { handle, HttpError, requireUser } from "@/lib/auth";
import { cleanAudioMime, MAX_RECORDING_BYTES, MAX_RECORDING_SECONDS } from "@/lib/recordings";

async function ownNote(userId: number, id: string) {
  const note = await one<{ id: number }>("SELECT id FROM notes WHERE id = $1 AND user_id = $2", [Number(id), userId]);
  if (!note) throw new HttpError(404, "Note not found");
  return note.id;
}

// GET → the note's recordings (without the audio itself; play it from /api/recordings/:id).
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/notes/[id]/recordings">) => {
  const user = await requireUser();
  const noteId = await ownNote(user.id, (await ctx.params).id);
  const recordings = await sql(
    `SELECT id, mime, duration_s, size_bytes, transcript, lang, created_at
     FROM note_recordings WHERE note_id = $1 AND user_id = $2 ORDER BY created_at`,
    [noteId, user.id],
  );
  return Response.json({ recordings });
});

// POST multipart form: audio (file), duration (seconds), transcript, lang.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/notes/[id]/recordings">) => {
  const user = await requireUser();
  const noteId = await ownNote(user.id, (await ctx.params).id);
  const form = await req.formData().catch(() => null);
  const file = form?.get("audio");
  if (!form || !(file instanceof Blob) || file.size === 0) throw new HttpError(400, "No recording received");
  if (file.size > MAX_RECORDING_BYTES) throw new HttpError(413, "Recording is too large (max 4 MB, about 20 minutes)");
  const duration = Math.min(MAX_RECORDING_SECONDS + 60, Math.max(0, Math.round(Number(form.get("duration")) || 0)));
  const bytes = Buffer.from(await file.arrayBuffer());
  const recording = await one(
    `INSERT INTO note_recordings (note_id, user_id, mime, duration_s, size_bytes, audio, transcript, lang)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     RETURNING id, mime, duration_s, size_bytes, transcript, lang, created_at`,
    [
      noteId,
      user.id,
      cleanAudioMime(file.type),
      duration,
      bytes.length,
      bytes,
      String(form.get("transcript") ?? "").slice(0, 50_000),
      String(form.get("lang") ?? "").slice(0, 10),
    ],
  );
  await one("UPDATE notes SET updated_at = now() WHERE id = $1", [noteId]);
  return Response.json({ recording });
});
