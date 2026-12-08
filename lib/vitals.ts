// Health readings: what each one is, valid input ranges, and a general-guidance label.
// Labels follow common adult reference ranges. They are information, not a diagnosis.

export type VitalKind =
  | "pulse"
  | "bp"
  | "spo2"
  | "weight"
  | "sugar"
  | "chol_total"
  | "ldl"
  | "hdl"
  | "trig"
  | "temp";

export type Level = "good" | "ok" | "warn" | "bad";

export type VitalDef = {
  kind: VitalKind;
  name: string;
  emoji: string;
  unit: string;
  group: "heart" | "body" | "blood";
  range: [number, number];
  range2?: [number, number]; // second number (diastolic BP)
  step: number;
  placeholder: string;
  hint?: string;
  rate: (v1: number, v2?: number | null) => { level: Level; label: string } | null;
};

const r = (level: Level, label: string) => ({ level, label });

export const VITALS: VitalDef[] = [
  {
    kind: "pulse",
    name: "Pulse / heart rate",
    emoji: "❤️",
    unit: "bpm",
    group: "heart",
    range: [25, 250],
    step: 1,
    placeholder: "72",
    hint: "Resting, after sitting quietly for 5 minutes",
    rate: (v) => (v < 50 ? r("warn", "Low") : v < 60 ? r("ok", "Low-normal") : v <= 100 ? r("good", "Normal") : v <= 120 ? r("warn", "High") : r("bad", "Very high")),
  },
  {
    kind: "bp",
    name: "Blood pressure",
    emoji: "🩺",
    unit: "mmHg",
    group: "heart",
    range: [60, 260],
    range2: [30, 160],
    step: 1,
    placeholder: "120",
    rate: (s, d) => {
      const dia = d ?? 0;
      if (s >= 180 || dia >= 120) return r("bad", "Very high — see a doctor now");
      if (s >= 140 || dia >= 90) return r("bad", "High (stage 2)");
      if (s >= 130 || dia >= 80) return r("warn", "High (stage 1)");
      if (s >= 120) return r("warn", "Elevated");
      if (s < 90 || dia < 60) return r("warn", "Low");
      return r("good", "Normal");
    },
  },
  {
    kind: "spo2",
    name: "Blood oxygen (SpO₂)",
    emoji: "🫁",
    unit: "%",
    group: "heart",
    range: [50, 100],
    step: 1,
    placeholder: "98",
    rate: (v) => (v >= 95 ? r("good", "Normal") : v >= 90 ? r("warn", "A bit low") : r("bad", "Low — get medical advice")),
  },
  {
    kind: "sugar",
    name: "Blood sugar (fasting)",
    emoji: "🩸",
    unit: "mg/dL",
    group: "blood",
    range: [20, 600],
    step: 1,
    placeholder: "95",
    hint: "Before breakfast. mmol/L × 18 = mg/dL",
    rate: (v) => (v < 70 ? r("bad", "Low") : v < 100 ? r("good", "Normal") : v < 126 ? r("warn", "Pre-diabetes range") : r("bad", "High (diabetes range)")),
  },
  {
    kind: "chol_total",
    name: "Total cholesterol",
    emoji: "🧪",
    unit: "mg/dL",
    group: "blood",
    range: [50, 600],
    step: 1,
    placeholder: "180",
    hint: "From your lipid profile report. mmol/L × 38.67 = mg/dL",
    rate: (v) => (v < 200 ? r("good", "Desirable") : v < 240 ? r("warn", "Borderline high") : r("bad", "High")),
  },
  {
    kind: "ldl",
    name: "LDL (“bad”) cholesterol",
    emoji: "🧪",
    unit: "mg/dL",
    group: "blood",
    range: [10, 400],
    step: 1,
    placeholder: "100",
    rate: (v) =>
      v < 100 ? r("good", "Optimal") : v < 130 ? r("ok", "Near optimal") : v < 160 ? r("warn", "Borderline high") : v < 190 ? r("bad", "High") : r("bad", "Very high"),
  },
  {
    kind: "hdl",
    name: "HDL (“good”) cholesterol",
    emoji: "🧪",
    unit: "mg/dL",
    group: "blood",
    range: [5, 200],
    step: 1,
    placeholder: "50",
    rate: (v) => (v < 40 ? r("bad", "Low") : v < 60 ? r("ok", "OK") : r("good", "Good (protective)")),
  },
  {
    kind: "trig",
    name: "Triglycerides",
    emoji: "🧪",
    unit: "mg/dL",
    group: "blood",
    range: [10, 3000],
    step: 1,
    placeholder: "140",
    hint: "mmol/L × 88.57 = mg/dL",
    rate: (v) => (v < 150 ? r("good", "Normal") : v < 200 ? r("warn", "Borderline high") : v < 500 ? r("bad", "High") : r("bad", "Very high")),
  },
  {
    kind: "weight",
    name: "Weight",
    emoji: "⚖️",
    unit: "kg",
    group: "body",
    range: [2, 400],
    step: 0.1,
    placeholder: "65",
    rate: () => null,
  },
  {
    kind: "temp",
    name: "Temperature",
    emoji: "🌡️",
    unit: "°C",
    group: "body",
    range: [30, 45],
    step: 0.1,
    placeholder: "36.8",
    rate: (v) => (v < 35 ? r("bad", "Too low") : v < 36.1 ? r("warn", "Low") : v <= 37.2 ? r("good", "Normal") : v < 38 ? r("warn", "Slightly high") : r("bad", "Fever")),
  },
];

export const VITAL_BY_KIND = Object.fromEntries(VITALS.map((v) => [v.kind, v])) as Record<VitalKind, VitalDef>;
