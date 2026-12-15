import { describe, expect, it } from "vitest";
import { indoorAlternative } from "@/lib/plan/indoor-alternative";

describe("Studio-Alternative (Winterregel unter 5 °C)", () => {
  it("gibt es für Enduro und Gravel, nicht für andere Einheiten", () => {
    const base = { target_min: 90, target_max: 150, volume_factor: 1 };
    expect(indoorAlternative({ ...base, session_type: "enduro" })).not.toBeNull();
    expect(indoorAlternative({ ...base, session_type: "gravel" })).not.toBeNull();
    for (const t of ["strength", "mobility", "cardio", "race"] as const)
      expect(indoorAlternative({ ...base, session_type: t })).toBeNull();
  });

  it("normale Woche: 75–90 min Zone 2 plus Rumpf und Faszienrolle", () => {
    const w = indoorAlternative({ session_type: "enduro", target_min: 120, target_max: 180, volume_factor: 1 })!;
    expect([w.cardioMin, w.cardioMax]).toEqual([75, 90]);
    expect([w.min, w.max]).toEqual([95, 120]);
    expect(w.steps.join(" ")).toMatch(/Dead Hangs 3×/);
  });

  it("Entlastung kürzt und bleibt nie länger als die geplante Fahrt", () => {
    const w = indoorAlternative({ session_type: "enduro", target_min: 55, target_max: 60, volume_factor: 0.6 })!;
    expect([w.cardioMin, w.cardioMax]).toEqual([45, 55]);
    expect(w.steps.join(" ")).toMatch(/Rumpf & Griff kurz/);
    const short = indoorAlternative({ session_type: "enduro", target_min: 30, target_max: 45, volume_factor: 0.5 })!;
    expect(short.cardioMax).toBeLessThanOrEqual(45);
  });
});

describe("Longride auf dem Ergometer", () => {
  it("90–150 min Zone 2, ohne Rumpf-Teil", () => {
    const w = indoorAlternative({ session_type: "gravel", target_min: 120, target_max: 180, volume_factor: 1 })!;
    expect(w.title).toBe("Longride auf dem Ergometer");
    expect([w.min, w.max]).toEqual([90, 150]);
    expect(w.steps.join(" ")).toMatch(/Ergometer/);
  });

  it("Entlastung kürzt, nie länger als geplant", () => {
    const w = indoorAlternative({ session_type: "gravel", target_min: 70, target_max: 110, volume_factor: 0.6 })!;
    expect([w.min, w.max]).toEqual([55, 90]);
    const short = indoorAlternative({ session_type: "gravel", target_min: 55, target_max: 60, volume_factor: 0.5 })!;
    expect(short.max).toBeLessThanOrEqual(60);
  });
});

describe("Studio-Alternative für Intervalle", () => {
  it("gibt es auch statt der Intervalle, nie länger als geplant", () => {
    const w = indoorAlternative({ session_type: "intervals", target_min: 40, target_max: 50, volume_factor: 1 })!;
    expect(w).not.toBeNull();
    expect(w.cardioMax).toBe(50);
  });
});
