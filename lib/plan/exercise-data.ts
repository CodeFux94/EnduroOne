// Übungs-Vorlagen "Enduro One 2027" (Standardwoche ab 4.1.2027).
// Quelle für supabase/seed.sql (erzeugt via `npm run seed:sql`) und für die Tests.
// Je Training gibt es einen Standard (phase_id leer = Phase 2, Kraft + Grundlage) und
// eigene Übungen für Phasen mit anderem Schwerpunkt (Power, rennspezifisch, Tapering).
import type { LibraryExercise } from "./exercises";

type Row = Pick<LibraryExercise, "section" | "name" | "sets" | "reps" | "note">;
const row = (section: string, name: string, sets: number | null, reps: string | null, note: string | null = null): Row => ({
  section, name, sets, reps, note,
});

const P = (n: number) => `b0000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
/** Phasen-IDs aus lib/plan/seed-data.ts */
const PH = {
  phase2: P(3), phase3: P(4), phase4: P(5), taper1: P(6), recovery: P(8), phase5: P(9), phase6: P(10), taper2: P(11),
} as const;

type Stage = "max" | "power" | "race" | "taper";

const WARMUP = "Aufwärmen";
const CORE = "Rumpf & Körperspannung";
const GRIP = "Griff & Unterarm";
const MAIN = "Hauptteil";

function kraftA(stage: Stage): Row[] {
  const warm = row(WARMUP, "Mobility-Warm-up (Hüftöffner, BWS-Rotation, Glute Bridge)", 1, "8 min");
  if (stage === "taper") {
    return [
      warm,
      row(MAIN, "Kreuzheben", 2, "5", "leicht, Frische aufbauen"),
      row(MAIN, "Bankdrücken", 2, "5", "leicht, Frische aufbauen"),
      row(CORE, "Pallof Press", 2, "10 pro Seite"),
    ];
  }
  const lifts =
    stage === "max"
      ? [row(MAIN, "Kreuzheben", 4, "4–6", "1–3 Wiederholungen in Reserve"), row(MAIN, "Bankdrücken", 4, "5–6", "1–3 Wiederholungen in Reserve")]
      : stage === "power"
        ? [row(MAIN, "Kreuzheben", 4, "3–5", "schwer, sauber"), row(MAIN, "Bankdrücken", 4, "3–5", "schwer, sauber")]
        : [row(MAIN, "Kreuzheben", 3, "5–6", "nicht bis zur Erschöpfung"), row(MAIN, "Bankdrücken", 3, "5–6", "nicht bis zur Erschöpfung")];
  const power = stage === "power" ? [row(MAIN, "Box Jumps", 3, "5", "explosiv, vollständig erholt; alternativ Kettlebell Swings 3 × 12")] : [];
  return [
    warm,
    ...lifts,
    ...power,
    row(MAIN, "Rudern (vorgebeugt oder am Kabel)", 3, "8"),
    row(MAIN, "Hip Thrust", 3, "8"),
    row(CORE, "Pallof Press", 3, "10 pro Seite"),
    row(CORE, "Dead Bug", 3, "8"),
    row(GRIP, "Farmer's Walk", 3, "30 m"),
  ];
}

function kraftB(stage: Stage): Row[] {
  const warm = row(WARMUP, "Mobility-Warm-up (Hüftöffner, BWS-Rotation, tiefe Hocke)", 1, "8 min");
  if (stage === "taper") {
    return [
      warm,
      row(MAIN, "Kniebeuge Langhantel", 2, "5", "leicht, Frische aufbauen"),
      row(MAIN, "Klimmzüge oder Latzug", 2, "5"),
      row(CORE, "Hollow Body Hold", 2, "20 s"),
    ];
  }
  const squat =
    stage === "max"
      ? row(MAIN, "Kniebeuge Langhantel", 4, "4–6", "1–3 Wiederholungen in Reserve")
      : stage === "power"
        ? row(MAIN, "Kniebeuge Langhantel", 4, "3–5", "schwer, sauber")
        : row(MAIN, "Kniebeuge Langhantel", 3, "5–6", "nicht bis zur Erschöpfung");
  const power = stage === "power" ? [row(MAIN, "Medizinball-Würfe", 3, "6", "explosiv, vollständig erholt")] : [];
  return [
    warm,
    squat,
    ...power,
    row(MAIN, "Bulgarian Split Squat", 3, "6–8 pro Seite", "alternativ Rumänisches Kreuzheben"),
    row(MAIN, "Klimmzüge oder Latzug", 4, "5–8"),
    row(MAIN, "Schulterdrücken", 3, "6–8"),
    row(CORE, "Hollow Body Hold", 3, "20–30 s"),
    row(CORE, "Ab-Wheel", 3, "6–8"),
    row(GRIP, "Dead Hangs", 3, "30–45 s"),
    row(GRIP, "Reverse Wrist Curls", 2, "15"),
  ];
}

function kraftC(rounds: number): Row[] {
  const circuit = (name: string, note: string | null = null) => row("Zirkel", name, rounds, "40 s", note ? `${note} · 20 s Pause` : "20 s Pause");
  const mob = (name: string) => row("Kraft-Mobility (12 min)", name, null, null, "Teil des 12-min-Blocks");
  return [
    row(WARMUP, "Aufwärmen (locker rudern oder Crosstrainer)", 1, "6 min"),
    circuit("Kabelrudern"),
    circuit("Liegestütze"),
    circuit("Face Pulls"),
    circuit("Goblet Squat im Tempo", "leicht, beinschonend wegen Samstag"),
    circuit("Side Plank", "je Seite"),
    circuit("Bird Dog"),
    row(GRIP, "Farmer's Walk (schwer)", 3, "40 m"),
    row(GRIP, "Wrist Roller", null, null),
    row(GRIP, "Dead-Hang-Halten", null, "bis kurz vor Versagen"),
    mob("90/90 Hüfte"),
    mob("Tiefe Hocke halten"),
    mob("Thorakale Rotation"),
    mob("Hüftbeuger-Dehnung"),
    mob("Knöchelmobilität"),
    mob("Wall Slides (Schulter)"),
    row("Kraft-Mobility (12 min)", "Faszienrolle", 1, "danach", "Oberschenkel, Waden, oberer Rücken"),
  ];
}

const FLOW = "Ablauf";
const Z2 = "Zone 2 = 127–157 bpm";

function longride(stage: "base" | "power" | "race" | "easy"): Row[] {
  if (stage === "easy") {
    return [row(FLOW, "Lockere Ausfahrt (Gravel oder Ergometer)", 1, "ca. 1–1,5 h", "locker, Puls unter Zone 3")];
  }
  if (stage === "race") {
    return [row(FLOW, "Zone-2-Fahrt auf dem Gravel", 1, "3–4 h", `${Z2}; ab April etwa jeden 2. Sonntag alternativ Bikepark`)];
  }
  const z2 = row(FLOW, "Zone-2-Fahrt (Gravel oder Ergometer)", 1, "2–3 h", `Ergometer: 90–150 min; ${Z2}`);
  if (stage === "power") return [z2, row(FLOW, "Sehr harte Intervalle (Zone 4–5)", 5, "3 min", "4–5 Wiederholungen, je 3 min locker dazwischen")];
  return [z2, row(FLOW, "Tempo/Schwelle-Blöcke auf dem Ergometer", 2, "15–20 min", "ab Februar; im Januar nur Zone 2")];
}

/** Phase 1 (bis 20.12.2026): Krafttechnik, 3 × 10–12 */
function technik(which: "a" | "b"): Row[] {
  return which === "a"
    ? [
        row(MAIN, "Kniebeuge oder Trap-Bar-Kreuzheben", 3, "10–12", "Technik vor Gewicht"),
        row(MAIN, "Rumänisches Kreuzheben", 3, "10–12"),
        row(MAIN, "Bulgarian Split Squat", 3, "10–12 pro Seite"),
        row(MAIN, "Hip Thrust", 3, "10–12"),
        row(CORE, "Pallof Press", 3, "10–12 pro Seite"),
        row(CORE, "Plank-Varianten", 3, "30–45 s"),
      ]
    : [
        row(MAIN, "Klimmzüge oder Latzug", 3, "10–12", "Technik vor Gewicht"),
        row(MAIN, "Rudern", 3, "10–12"),
        row(MAIN, "Liegestütze oder Bankdrücken", 3, "10–12"),
        row(MAIN, "Schulterdrücken", 3, "10–12"),
        row(CORE, "Kabelzug-Rotation", 3, "10–12 pro Seite"),
        row(GRIP, "Farmer's Walk", 3, "30 m"),
        row(GRIP, "Dead Hangs", 3, "20–30 s"),
      ];
}

export type SeedExercise = Omit<LibraryExercise, "id">;

function add(out: SeedExercise[], key: string, phaseId: string | null, rows: Row[]) {
  rows.forEach((r, i) => out.push({ workout_key: key, phase_id: phaseId, position: i + 1, ...r }));
}

export function buildSeedExercises(): SeedExercise[] {
  const out: SeedExercise[] = [];

  add(out, "technik-a", null, technik("a"));
  add(out, "technik-b", null, technik("b"));

  const stages: [string | null, Stage][] = [
    [null, "max"], // Standard = Phase 2
    [PH.phase3, "power"],
    [PH.phase5, "power"],
    [PH.phase4, "race"],
    [PH.phase6, "race"],
    [PH.taper1, "taper"],
    [PH.taper2, "taper"],
  ];
  for (const [phase, stage] of stages) {
    add(out, "kraft-a", phase, kraftA(stage));
    add(out, "kraft-b", phase, kraftB(stage));
  }

  // Kraft C: 3 Runden (Standard), rennspezifisch 2 Runden. Im Tapering entfällt die Einheit.
  add(out, "kraft-c", null, kraftC(3));
  add(out, "kraft-c", PH.phase4, kraftC(2));
  add(out, "kraft-c", PH.phase6, kraftC(2));

  add(out, "longride", null, longride("base"));
  add(out, "longride", PH.phase3, longride("power"));
  add(out, "longride", PH.phase5, longride("power"));
  add(out, "longride", PH.phase4, longride("race"));
  add(out, "longride", PH.phase6, longride("race"));
  add(out, "longride", PH.taper1, longride("easy"));
  add(out, "longride", PH.taper2, longride("easy"));
  add(out, "longride", PH.recovery, longride("easy"));

  return out;
}

export const SEED_EXERCISES = buildSeedExercises();
