import { describe, expect, it } from "vitest";
import {
  deriveExercises,
  formatPrescription,
  groupBySection,
  libraryFor,
  resolveExercises,
  scaledSets,
  type LibraryExercise,
  type SessionExerciseRow,
} from "@/lib/plan/exercises";
import { SEED_EXERCISES } from "@/lib/plan/exercise-data";
import { SEED_PHASES, SEED_TEMPLATE } from "@/lib/plan/seed-data";

const library: LibraryExercise[] = SEED_EXERCISES.map((e, i) => ({ ...e, id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}` }));
const phase = (name: string) => SEED_PHASES.find((p) => p.name.startsWith(name))!;
const session = (key: string, p: string, factor = 1) => ({ workout_key: key, phase_id: phase(p).id, volume_factor: factor });

describe("Übungs-Vorlagen (Seed)", () => {
  it("jede Vorlage der Standardwoche hat Standard-Übungen", () => {
    const keys = new Set(SEED_TEMPLATE.map((t) => t.workout_key).filter(Boolean) as string[]);
    for (const k of keys) expect(library.some((e) => e.workout_key === k && e.phase_id == null), k).toBe(true);
  });

  it("Werte passen zu den Grenzen der Datenbank, Positionen laufen von 1 ohne Lücke", () => {
    const groups = new Map<string, number[]>();
    for (const e of library) {
      expect(e.name.length).toBeGreaterThan(0);
      expect(e.name.length).toBeLessThanOrEqual(80);
      expect(e.reps == null || e.reps.length <= 40, e.name).toBe(true);
      expect(e.note == null || e.note.length <= 300, e.name).toBe(true);
      if (e.sets != null) expect(e.sets >= 1 && e.sets <= 20, e.name).toBe(true);
      expect(e.phase_id == null || SEED_PHASES.some((p) => p.id === e.phase_id)).toBe(true);
      const g = `${e.workout_key}|${e.phase_id}`;
      groups.set(g, [...(groups.get(g) ?? []), e.position]);
    }
    for (const [g, pos] of groups) expect(pos, g).toEqual(pos.map((_, i) => i + 1));
  });
});

describe("Übungen einer Einheit", () => {
  it("Kraft A in Phase 2: Kreuzheben 4 × 4–6, Bankdrücken, Rumpf und Griff", () => {
    const rows = deriveExercises(library, session("kraft-a", "Phase 2"), phase("Phase 2"));
    const byName = new Map(rows.map((r) => [r.name, r]));
    expect(formatPrescription(byName.get("Kreuzheben")!)).toBe("4 × 4–6");
    expect(formatPrescription(byName.get("Bankdrücken")!)).toBe("4 × 5–6");
    for (const n of ["Rudern (vorgebeugt oder am Kabel)", "Hip Thrust", "Pallof Press", "Dead Bug", "Farmer's Walk"]) expect(byName.has(n), n).toBe(true);
    expect(rows.map((r) => r.position)).toEqual(rows.map((_, i) => i + 1));
  });

  it("Kraft B hat Kniebeuge, Klimmzüge, Körperspannung und Unterarmkraft", () => {
    const names = deriveExercises(library, session("kraft-b", "Phase 2"), phase("Phase 2")).map((r) => r.name);
    expect(names).toEqual(expect.arrayContaining(["Kniebeuge Langhantel", "Bulgarian Split Squat", "Klimmzüge oder Latzug", "Schulterdrücken", "Hollow Body Hold", "Ab-Wheel", "Dead Hangs", "Reverse Wrist Curls"]));
  });

  it("Kraft C: Zirkel mit 3 Runden, rennspezifisch 2 Runden", () => {
    const std = deriveExercises(library, session("kraft-c", "Phase 2"), phase("Phase 2"));
    expect(std.filter((r) => r.section === "Zirkel").map((r) => r.sets)).toEqual([3, 3, 3, 3, 3, 3]);
    const race = deriveExercises(library, session("kraft-c", "Phase 4"), phase("Phase 4"));
    expect(race.filter((r) => r.section === "Zirkel").every((r) => r.sets === 2)).toBe(true);
  });

  it("Power-Phase ergänzt Box Jumps bzw. Medizinball-Würfe, rennspezifisch 3 × 5–6", () => {
    expect(deriveExercises(library, session("kraft-a", "Phase 3"), phase("Phase 3")).map((r) => r.name)).toContain("Box Jumps");
    expect(deriveExercises(library, session("kraft-b", "Phase 3"), phase("Phase 3")).map((r) => r.name)).toContain("Medizinball-Würfe");
    const squat = deriveExercises(library, session("kraft-b", "Phase 4"), phase("Phase 4")).find((r) => r.name === "Kniebeuge Langhantel")!;
    expect(formatPrescription(squat)).toBe("3 × 5–6");
  });

  it("Phase ohne eigene Übungen nutzt den Standard", () => {
    const rows = libraryFor(library, "kraft-c", phase("Phase 3").id);
    expect(rows.every((r) => r.phase_id == null)).toBe(true);
    expect(rows.length).toBeGreaterThan(0);
  });

  it("Entlastung kürzt die Sätze anteilig (mindestens 1), Tapering wird nicht doppelt gekürzt", () => {
    expect(scaledSets(4, 0.6)).toBe(2);
    expect(scaledSets(3, 0.6)).toBe(2);
    expect(scaledSets(1, 0.6)).toBe(1);
    expect(scaledSets(null, 0.6)).toBeNull();
    const deload = deriveExercises(library, session("kraft-a", "Phase 2", 0.6), phase("Phase 2")).find((r) => r.name === "Kreuzheben")!;
    expect(deload.sets).toBe(2);
    const taper = deriveExercises(library, session("kraft-a", "Tapering Schulenberg", 0.5), phase("Tapering Schulenberg")).find((r) => r.name === "Kreuzheben")!;
    expect(formatPrescription(taper)).toBe("2 × 5");
  });

  it("ohne Übungs-Vorlage keine Übungen", () => {
    expect(deriveExercises(library, { workout_key: null, phase_id: null, volume_factor: 1 }, undefined)).toEqual([]);
  });

  it("eigene Übungen der Einheit gehen vor der Vorlage", () => {
    const stored: SessionExerciseRow[] = [
      { id: "b", session_id: "s", source_id: null, position: 2, section: "Hauptteil", name: "Rudern", sets: 3, reps: "8", weight_kg: 45, note: null, done: true },
      { id: "a", session_id: "s", source_id: null, position: 1, section: "Hauptteil", name: "Kreuzheben", sets: 4, reps: "5", weight_kg: 100, note: null, done: false },
    ];
    const r = resolveExercises(stored, library, session("kraft-a", "Phase 2"), phase("Phase 2"));
    expect(r.customized).toBe(true);
    expect(r.rows.map((x) => x.name)).toEqual(["Kreuzheben", "Rudern"]);
    expect(formatPrescription(r.rows[0])).toBe("4 × 5 · 100 kg");
    expect(resolveExercises([], library, session("kraft-a", "Phase 2"), phase("Phase 2")).customized).toBe(false);
  });
});

describe("Anzeige", () => {
  it("formatiert Vorgabe und Gewicht", () => {
    expect(formatPrescription({ sets: 4, reps: "4–6", weight_kg: null })).toBe("4 × 4–6");
    expect(formatPrescription({ sets: 3, reps: null, weight_kg: 62.5 })).toBe("3 Sätze · 62,5 kg");
    expect(formatPrescription({ sets: 1, reps: null, weight_kg: null })).toBe("1 Satz");
    expect(formatPrescription({ sets: null, reps: "bis kurz vor Versagen", weight_kg: null })).toBe("bis kurz vor Versagen");
    expect(formatPrescription({ sets: null, reps: null, weight_kg: null })).toBe("");
  });

  it("gruppiert aufeinanderfolgende Abschnitte", () => {
    const rows = deriveExercises(library, session("kraft-a", "Phase 2"), phase("Phase 2"));
    expect(groupBySection(rows).map((g) => g.section)).toEqual(["Aufwärmen", "Hauptteil", "Rumpf & Körperspannung", "Griff & Unterarm"]);
  });
});
