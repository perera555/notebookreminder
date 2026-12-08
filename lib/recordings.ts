// Limits for voice recordings. Uploads must stay under Vercel's 4.5 MB request limit.
export const MAX_RECORDING_BYTES = 4 * 1024 * 1024;
export const MAX_RECORDING_SECONDS = 20 * 60;

/** "audio/webm;codecs=opus" → "audio/webm". Anything that isn't audio becomes audio/webm. */
export function cleanAudioMime(type: string | null | undefined): string {
  const base = String(type ?? "").split(";")[0].trim().toLowerCase();
  return /^audio\/[a-z0-9.+-]+$/.test(base) ? base : "audio/webm";
}
