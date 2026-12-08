// Turns a spoken English sentence into an app action.

export type VoiceCmd =
  | { type: "note"; text: string }
  | { type: "reminder"; title: string; kind: "interval"; interval_min: number }
  | { type: "reminder"; title: string; kind: "once"; once_at: string }
  | { type: "reminder"; title: string; kind: "daily"; time_of_day: string }
  | { type: "water"; ml: number | null; glasses: number }
  | { type: "open"; path: string }
  | { type: "exercise"; mode: "walk" | "run" }
  | { type: "unknown"; text: string };

const WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, "forty-five": 45, fifty: 50, sixty: 60,
};
const num = (s: string) => (/^\d+(\.\d+)?$/.test(s) ? Number(s) : WORDS[s] ?? NaN);
const NUM = "(\\d+(?:\\.\\d+)?|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|forty-five|fifty|sixty)";

const PAGES: [RegExp, string][] = [
  [/^(notes?|notebook)$/, "/notes"],
  [/^reminders?$/, "/reminders"],
  [/^water$/, "/water"],
  [/^(exercise|walk|walking|run|running|workout)$/, "/exercise"],
  [/^(account|profile|settings|my account)$/, "/profile"],
  [/^admin$/, "/admin"],
  [/^home$/, "/"],
];

export function parseVoice(raw: string, now = new Date()): VoiceCmd {
  const text = raw.trim().replace(/[.!?]+$/, "");
  const t = text.toLowerCase();

  let m = /^(?:open|go to|show)(?: the| my)? (.+)$/.exec(t);
  if (m) {
    for (const [re, path] of PAGES) if (re.test(m[1].trim())) return { type: "open", path };
  }

  m = /^start (?:a )?(walk|walking|run|running)/.exec(t);
  if (m) return { type: "exercise", mode: m[1].startsWith("run") ? "run" : "walk" };

  m = /^(?:add |new |write |take |make |save )?(?:a )?note[:,]?\s+(.+)$/i.exec(text);
  if (m) return { type: "note", text: m[1] };

  if (/\b(drank|drink|had|log|add)\b.*\bwater\b|\bwater\b.*\b(ml|glass)/.test(t) && !/^remind/.test(t)) {
    const ml = /(\d+)\s*(?:ml|milliliters?|millilitres?|m l)\b/.exec(t);
    if (ml) return { type: "water", ml: Number(ml[1]), glasses: 1 };
    const g = new RegExp(`${NUM}\\s+glass(?:es)?`).exec(t);
    return { type: "water", ml: null, glasses: g ? num(g[1]) || 1 : 1 };
  }

  m = /^remind me (?:to |about |that )?(.+)$/i.exec(text);
  if (m) {
    let rest = m[1];
    const lower = () => rest.toLowerCase();
    const cut = (re: RegExp) => {
      rest = rest.replace(re, " ").replace(/\s+/g, " ").trim();
    };
    let interval: number | null = null;

    const half = /\bevery (?:half (?:an )?hour|30 minutes?|thirty minutes?)\b/i;
    const hourHalf = /\bevery (?:hour and (?:a )?half|one and (?:a )?half hours?|1\.5 hours?|90 minutes?)\b/i;
    const everyN = new RegExp(`\\bevery ${NUM} (minutes?|hours?)\\b`, "i");
    const everyHour = /\b(?:every hour|hourly|each hour)\b/i;
    if (hourHalf.test(lower())) {
      interval = 90;
      cut(hourHalf);
    } else if (half.test(lower())) {
      interval = 30;
      cut(half);
    } else if (everyN.test(lower())) {
      const e = everyN.exec(lower())!;
      interval = num(e[1]) * (e[2].startsWith("hour") ? 60 : 1);
      cut(everyN);
    } else if (everyHour.test(lower())) {
      interval = 60;
      cut(everyHour);
    }
    if (interval) return { type: "reminder", title: cap(rest), kind: "interval", interval_min: Math.round(interval) };

    const inN = new RegExp(`\\bin ${NUM} (minutes?|hours?)\\b`, "i");
    const i = inN.exec(lower());
    if (i) {
      cut(inN);
      const mins = num(i[1]) * (i[2].startsWith("hour") ? 60 : 1);
      return { type: "reminder", title: cap(rest), kind: "once", once_at: new Date(now.getTime() + mins * 60_000).toISOString() };
    }

    const at = /\b(every day |daily )?at (\d{1,2})(?:[:. ](\d{2}))? ?(a\.?m\.?|p\.?m\.?)?(?: every day| daily)?\b/i;
    const a = at.exec(lower());
    if (a) {
      const daily = Boolean(a[1]) || /every day|daily/.test(a[0]);
      let h = Number(a[2]) % 24;
      const min = Number(a[3] ?? 0);
      const ap = a[4]?.replace(/\./g, "");
      if (ap === "pm" && h < 12) h += 12;
      if (ap === "am" && h === 12) h = 0;
      cut(at);
      cut(/\b(every day|daily)\b/i);
      if (daily) {
        return { type: "reminder", title: cap(rest), kind: "daily", time_of_day: `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}` };
      }
      const d = new Date(now);
      d.setHours(h, min, 0, 0);
      if (d <= now) d.setDate(d.getDate() + 1);
      return { type: "reminder", title: cap(rest), kind: "once", once_at: d.toISOString() };
    }

    return { type: "reminder", title: cap(rest), kind: "interval", interval_min: 60 };
  }

  return { type: "unknown", text };
}

function cap(s: string) {
  const v = s.trim().replace(/^(to|about)\s+/i, "");
  return v ? v[0].toUpperCase() + v.slice(1) : "Reminder";
}
