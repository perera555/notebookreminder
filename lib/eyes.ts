// Home vision self-checks. These are screening aids, not a diagnosis — every result points to an eye doctor
// when something looks wrong.

/** Visual Acuity Score (AMA Guides): 100 = normal 20/20 (6/6) vision; each line lost = −5. */
export function acuityPercent(logMAR: number) {
  return Math.max(0, Math.round(100 - 50 * logMAR));
}
export function snellen(logMAR: number) {
  const f = Math.pow(10, logMAR);
  return { us: `20/${Math.round(20 * f)}`, metric: `6/${Math.round(6 * f * 10) / 10}` };
}
export function acuityLabel(pct: number): { level: "good" | "ok" | "warn" | "bad"; text: string } {
  if (pct >= 95) return { level: "good", text: "Normal vision" };
  if (pct >= 85) return { level: "ok", text: "Near normal — fine for most tasks" };
  if (pct >= 65) return { level: "warn", text: "Reduced — get an eye test (you may need glasses)" };
  return { level: "bad", text: "Low — see an eye doctor soon" };
}

/** Letter height in mm for a logMAR level at a viewing distance (the letter spans 5 arc-minutes at logMAR 0). */
export function letterMm(logMAR: number, distanceM: number) {
  const arcmin = 5 * Math.pow(10, logMAR);
  return distanceM * 1000 * Math.tan(((arcmin / 60) * Math.PI) / 180);
}

/** logMAR levels tested, from big (20/200) to small (20/12.5). */
export const ACUITY_LEVELS = [1.0, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1, 0.0, -0.1, -0.2];

/** Contrast steps (%) for the contrast test, and how to read the result. */
export const CONTRAST_STEPS = [100, 50, 25, 12.5, 6, 3, 1.5, 0.8];
export function contrastLabel(lowestPct: number | null): { level: "good" | "ok" | "warn" | "bad"; text: string } {
  if (lowestPct === null) return { level: "bad", text: "Very reduced contrast — see an eye doctor" };
  if (lowestPct <= 1.5) return { level: "good", text: "Normal contrast sensitivity" };
  if (lowestPct <= 3) return { level: "ok", text: "Slightly reduced" };
  if (lowestPct <= 12.5) return { level: "warn", text: "Reduced — common with cataract or glaucoma; get checked" };
  return { level: "bad", text: "Much reduced — see an eye doctor" };
}

export type Urgency = "emergency" | "soon" | "routine" | "selfcare";

/** Things you can see in the mirror / camera, or feel. Each maps to advice and conditions a doctor may check. */
export const EYE_SIGNS: { id: string; group: "look" | "feel"; text: string; urgency: Urgency; maybe: string }[] = [
  { id: "sudden_loss", group: "feel", text: "Sudden loss or dimming of vision", urgency: "emergency", maybe: "Retinal artery/vein blockage, stroke, retinal detachment" },
  { id: "curtain", group: "feel", text: "A shadow or ‘curtain’ over part of your vision", urgency: "emergency", maybe: "Retinal detachment" },
  { id: "flashes", group: "feel", text: "New flashes of light or a shower of new floaters", urgency: "emergency", maybe: "Retinal tear or detachment" },
  { id: "pain_halos", group: "feel", text: "Severe eye pain with redness, halos around lights, headache or vomiting", urgency: "emergency", maybe: "Acute angle-closure glaucoma" },
  { id: "injury", group: "feel", text: "Chemical splash or injury to the eye", urgency: "emergency", maybe: "Eye injury — rinse with clean water for 15 min and go to hospital" },
  { id: "double", group: "feel", text: "Sudden double vision", urgency: "emergency", maybe: "Nerve or brain problem — needs urgent check" },
  { id: "droop", group: "look", text: "Eyelid suddenly drooping, or face drooping", urgency: "emergency", maybe: "Stroke or nerve problem" },
  { id: "pupils", group: "look", text: "Pupils clearly different sizes (new)", urgency: "soon", maybe: "Nerve problem, injury, inflammation" },
  { id: "cloudy", group: "look", text: "White or cloudy spot in the black pupil", urgency: "soon", maybe: "Cataract; in a child, needs urgent check" },
  { id: "yellow", group: "look", text: "Yellow colour in the white of the eye", urgency: "soon", maybe: "Jaundice — a liver or blood problem; see a doctor" },
  { id: "red_pain", group: "look", text: "Red eye with pain or light sensitivity", urgency: "soon", maybe: "Uveitis, keratitis, corneal ulcer (especially with contact lenses)" },
  { id: "red_itch", group: "look", text: "Red, itchy or sticky eye with discharge", urgency: "routine", maybe: "Conjunctivitis (pink eye) or allergy" },
  { id: "lump", group: "look", text: "Painful lump on the eyelid", urgency: "selfcare", maybe: "Stye — warm compress 3–4×/day; see a doctor if not better in a week" },
  { id: "growth", group: "look", text: "Fleshy growth on the white of the eye toward the cornea", urgency: "routine", maybe: "Pterygium (common with sun exposure)" },
  { id: "blur_far", group: "feel", text: "Distance (TV, boards, signs) is blurry", urgency: "routine", maybe: "Short sight (myopia) — glasses fix it" },
  { id: "blur_near", group: "feel", text: "Reading / phone is blurry (often after 40)", urgency: "routine", maybe: "Presbyopia or long sight — reading glasses help" },
  { id: "night", group: "feel", text: "Glare or poor vision at night, faded colours", urgency: "routine", maybe: "Cataract, vitamin A deficiency" },
  { id: "wavy", group: "feel", text: "Straight lines look wavy or bent", urgency: "soon", maybe: "Macular degeneration or macular swelling" },
  { id: "dry", group: "feel", text: "Dry, gritty, burning or watery eyes", urgency: "selfcare", maybe: "Dry eye — blink often, 20-20-20 rule, lubricating drops" },
  { id: "strain", group: "feel", text: "Tired eyes or headache after screen use", urgency: "selfcare", maybe: "Digital eye strain — 20-20-20 rule, good light; check glasses" },
  { id: "diabetes", group: "feel", text: "I have diabetes or high blood pressure", urgency: "routine", maybe: "Diabetic / hypertensive retinopathy — have a dilated eye exam every year" },
];

export const URGENCY_INFO: Record<Urgency, { title: string; text: string; tone: "bad" | "warn" | "ok" | "good" }> = {
  emergency: { title: "Go to an eye hospital / emergency today", text: "These signs can mean sight-threatening problems. Don't wait.", tone: "bad" },
  soon: { title: "See an eye doctor within a few days", text: "Book an appointment with an eye specialist (ophthalmologist) soon.", tone: "warn" },
  routine: { title: "Book a routine eye check", text: "An optometrist or eye doctor can check this and prescribe glasses or treatment.", tone: "ok" },
  selfcare: { title: "Self-care is usually enough", text: "If it doesn't improve in a week, or gets worse, see a doctor.", tone: "good" },
};

/** Short guide to common eye diseases. */
export const EYE_GUIDE: { name: string; what: string; signs: string; action: string }[] = [
  { name: "Short / long sight, astigmatism", what: "The eye focuses light slightly wrong.", signs: "Blurry distance or near vision, squinting, headaches.", action: "Eye test → glasses or contact lenses." },
  { name: "Presbyopia", what: "The lens stiffens with age (usually after 40).", signs: "Holding the phone further away to read.", action: "Reading glasses." },
  { name: "Cataract", what: "The lens becomes cloudy.", signs: "Cloudy/dim vision, glare, faded colours, poor night vision.", action: "Simple surgery restores vision when it affects daily life." },
  { name: "Glaucoma", what: "Optic nerve damage, often from high eye pressure. Silent at first.", signs: "Usually none until side vision is lost. Acute type: pain, red eye, halos.", action: "Eye-pressure check every 1–2 years after 40, or if family history. Drops/laser slow it." },
  { name: "Diabetic retinopathy", what: "Diabetes damages retinal blood vessels.", signs: "Often none early; later blurry vision, floaters.", action: "Dilated eye exam every year if you have diabetes; control sugar & BP." },
  { name: "Macular degeneration (AMD)", what: "Damage to the central retina, mostly after 50.", signs: "Wavy lines, blurry or missing centre of vision.", action: "Use the Amsler grid weekly; see a doctor quickly if it changes." },
  { name: "Conjunctivitis (pink eye)", what: "Infection or allergy of the eye surface.", signs: "Red, itchy, watery or sticky eyes.", action: "Clean hands, don't share towels; see a doctor if painful or not better in a few days." },
  { name: "Dry eye / screen strain", what: "Not enough tears; less blinking at screens.", signs: "Burning, gritty, tired eyes.", action: "20-20-20 rule, blink, lubricating drops, good lighting." },
  { name: "Retinal detachment", what: "The retina pulls away from the back of the eye.", signs: "Flashes, many new floaters, a curtain over vision.", action: "Emergency — go to an eye hospital the same day." },
  { name: "Uveitis / keratitis", what: "Inflammation or infection inside or on the eye.", signs: "Painful red eye, light sensitivity, blurred vision.", action: "See an eye doctor soon. Remove contact lenses." },
  { name: "Stye", what: "Blocked, infected eyelid gland.", signs: "Painful red lump on the lid.", action: "Warm compresses; don't squeeze." },
  { name: "Jaundice (eye sign)", what: "Yellow whites of the eyes from bilirubin.", signs: "Yellow eyes/skin, dark urine.", action: "See a doctor — it's a liver/blood problem, not an eye disease." },
];
