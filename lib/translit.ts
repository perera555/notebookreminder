// Phonetic typing: Singlish → සිංහල and Tanglish → தமிழ்.

export type TypingLang = "en" | "si" | "ta";

type Scheme = {
  consonants: Record<string, string>;
  vowels: Record<string, [independent: string, sign: string]>;
  hal: string;
  specials: Record<string, string>;
  /** Sinhala: write rakaransaya / yansaya (consonant + ් + ZWJ + ර/ය). */
  joinRY?: boolean;
};

const SI: Scheme = {
  hal: "්",
  joinRY: true,
  consonants: {
    nndh: "ඳ", nnd: "ඬ", nng: "ඟ", mmb: "ඹ",
    kh: "ඛ", gh: "ඝ", chh: "ඡ", ch: "ච", jh: "ඣ", ny: "ඤ", kn: "ඥ",
    th: "ත", Th: "ථ", dh: "ද", Dh: "ධ", sh: "ශ", Sh: "ෂ", ng: "ං",
    k: "ක", K: "ඛ", g: "ග", G: "ඝ", c: "ච", C: "ඡ", j: "ජ", J: "ඣ",
    t: "ට", T: "ඨ", d: "ද", D: "ඩ", n: "න", N: "ණ",
    p: "ප", P: "ඵ", f: "ෆ", b: "බ", B: "භ", m: "ම",
    y: "ය", r: "ර", l: "ල", L: "ළ", v: "ව", w: "ව",
    s: "ස", S: "ශ", h: "හ", z: "ඤ",
  },
  vowels: {
    aae: ["ඈ", "ෑ"], Aa: ["ඈ", "ෑ"], aa: ["ආ", "ා"], ae: ["ඇ", "ැ"], A: ["ඇ", "ැ"], a: ["අ", ""],
    ii: ["ඊ", "ී"], ie: ["ඊ", "ී"], I: ["ඊ", "ී"], i: ["ඉ", "ි"],
    uu: ["ඌ", "ූ"], U: ["ඌ", "ූ"], u: ["උ", "ු"],
    ee: ["ඒ", "ේ"], E: ["ඒ", "ේ"], e: ["එ", "ෙ"],
    ai: ["ඓ", "ෛ"], au: ["ඖ", "ෞ"],
    oo: ["ඕ", "ෝ"], O: ["ඕ", "ෝ"], o: ["ඔ", "ො"],
    ru: ["ඍ", "ෘ"],
  },
  specials: { x: "ං", H: "ඃ" },
};

const TA: Scheme = {
  hal: "்",
  consonants: {
    ksh: "க்ஷ", ndr: "ன்ற", ng: "ங", nj: "ஞ", ny: "ஞ", ch: "ச", th: "த", dh: "த", zh: "ழ", sh: "ஷ", Sh: "ஷ",
    k: "க", g: "க", c: "ச", s: "ச", S: "ஸ", j: "ஜ", t: "ட", T: "ட", d: "ட", D: "ட",
    N: "ண", n: "ன", w: "ந", p: "ப", b: "ப", f: "ஃப", m: "ம", y: "ய", r: "ர", R: "ற",
    l: "ல", L: "ள", v: "வ", h: "ஹ", x: "க்ஸ",
  },
  vowels: {
    aa: ["ஆ", "ா"], A: ["ஆ", "ா"], ai: ["ஐ", "ை"], au: ["ஔ", "ௌ"], a: ["அ", ""],
    ii: ["ஈ", "ீ"], ee: ["ஈ", "ீ"], I: ["ஈ", "ீ"], i: ["இ", "ி"],
    uu: ["ஊ", "ூ"], oo: ["ஊ", "ூ"], U: ["ஊ", "ூ"], u: ["உ", "ு"],
    ae: ["ஏ", "ே"], E: ["ஏ", "ே"], e: ["எ", "ெ"],
    oa: ["ஓ", "ோ"], O: ["ஓ", "ோ"], o: ["ஒ", "ொ"],
  },
  specials: { q: "ஃ" },
};

function longest(table: Record<string, unknown>, text: string, i: number): string | null {
  for (let len = 4; len >= 1; len--) {
    const piece = text.slice(i, i + len);
    if (piece.length === len && piece in table) return piece;
  }
  return null;
}

function convert(text: string, sc: Scheme, lang: "si" | "ta"): string {
  let out = "";
  let i = 0;
  let prevWasHalConsonant = false;
  while (i < text.length) {
    const ch = text[i];
    const atWordStart = i === 0 || !/[a-zA-Z]/.test(text[i - 1]);

    const ck = longest(sc.consonants, text, i);
    if (ck) {
      let cons = sc.consonants[ck];
      // Tamil: "n" at the start of a word is ந (dental), elsewhere ன.
      if (lang === "ta" && ck === "n" && atWordStart) cons = "ந";
      i += ck.length;
      const vk = longest(sc.vowels, text, i);
      // Sinhala "ng": nangi → නංගි, lang → ලං.
      if (lang === "si" && ck === "ng") {
        out += "ං";
        if (vk) {
          out += "ග" + sc.vowels[vk][1];
          i += vk.length;
        }
        prevWasHalConsonant = false;
        continue;
      }
      // Sinhala "n" before k/g without a vowel is anusvara: lanka → ලංකා.
      if (lang === "si" && ck === "n" && !vk && /[kg]/.test(text[i] ?? "")) {
        out += "ං";
        prevWasHalConsonant = false;
        continue;
      }
      if (sc.joinRY && prevWasHalConsonant && (cons === "ර" || cons === "ය")) out += "‍";
      if (vk) {
        out += cons + sc.vowels[vk][1];
        i += vk.length;
        prevWasHalConsonant = false;
      } else {
        out += cons + sc.hal;
        prevWasHalConsonant = true;
      }
      continue;
    }

    prevWasHalConsonant = false;
    const vk = longest(sc.vowels, text, i);
    if (vk) {
      out += sc.vowels[vk][0];
      i += vk.length;
      continue;
    }
    if (ch in sc.specials) {
      out += sc.specials[ch];
      i++;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

export function transliterate(text: string, lang: TypingLang): string {
  if (lang === "si") return convert(text, SI, "si");
  if (lang === "ta") return convert(text, TA, "ta");
  return text;
}

/** Letters for the on-screen keyboards. */
export const KEYBOARD: Record<"si" | "ta", { label: string; keys: string[] }[]> = {
  si: [
    { label: "ස්වර", keys: ["අ", "ආ", "ඇ", "ඈ", "ඉ", "ඊ", "උ", "ඌ", "එ", "ඒ", "ඔ", "ඕ", "ඓ", "ඖ", "ඍ"] },
    {
      label: "ව්‍යඤ්ජන",
      keys: ["ක", "ඛ", "ග", "ඝ", "ඞ", "ඟ", "ච", "ඡ", "ජ", "ඣ", "ඤ", "ට", "ඨ", "ඩ", "ඪ", "ණ", "ඬ", "ත", "ථ", "ද", "ධ", "න", "ඳ", "ප", "ඵ", "බ", "භ", "ම", "ඹ", "ය", "ර", "ල", "ව", "ශ", "ෂ", "ස", "හ", "ළ", "ෆ"],
    },
    { label: "පිලි", keys: ["්", "ා", "ැ", "ෑ", "ි", "ී", "ු", "ූ", "ෙ", "ේ", "ෛ", "ො", "ෝ", "ෞ", "ෘ", "ං", "ඃ", "්‍ර", "්‍ය"] },
  ],
  ta: [
    { label: "உயிர்", keys: ["அ", "ஆ", "இ", "ஈ", "உ", "ஊ", "எ", "ஏ", "ஐ", "ஒ", "ஓ", "ஔ", "ஃ"] },
    { label: "மெய்", keys: ["க", "ங", "ச", "ஞ", "ட", "ண", "த", "ந", "ப", "ம", "ய", "ர", "ல", "வ", "ழ", "ள", "ற", "ன", "ஜ", "ஷ", "ஸ", "ஹ"] },
    { label: "குறி", keys: ["்", "ா", "ி", "ீ", "ு", "ூ", "ெ", "ே", "ை", "ொ", "ோ", "ௌ"] },
  ],
};
