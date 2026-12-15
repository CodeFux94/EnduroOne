import { describe, expect, it } from "vitest";
import { generatePlan, phaseForDate, phaseWeek } from "@/lib/plan/generate";
import { SEED_DELOADS, SEED_OVERRIDES, SEED_PHASES, SEED_RACES, SEED_TEMPLATE } from "@/lib/plan/seed-data";
import { sessionStatus } from "@/lib/plan/status";
import { isoWeekday } from "@/lib/dates";

const plan = generatePlan({
  phases: SEED_PHASES,
  races: SEED_RACES,
  deloads: SEED_DELOADS,
  template: SEED_TEMPLATE,
  overrides: SEED_OVERRIDES,
});
const byKey = new Map(plan.map((s) => [s.slot_key, s]));
const on = (d: string) => plan.filter((s) => s.date === d);

describe("Plan-Generator", () => {
  it("startet am Montag 16.11.26 mit Ruhetag, erste Einheit Di 17.11. Kraft A", () => {
    expect(isoWeekday("2026-11-16")).toBe(1);
    expect(on("2026-11-16")).toHaveLength(0);
    const s = on("2026-11-17");
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ title: "Kraft A", start_time: "18:00", target_min: 45, target_max: 60 });
  });

  it("legt die Standardwoche korrekt an", () => {
    const week = plan.filter((s) => s.original_date >= "2026-11-30" && s.original_date <= "2026-12-06");
    expect(week.map((s) => [isoWeekday(s.date), s.title, s.start_time])).toEqual([
      [2, "Kraft A", "18:00"],
      [3, "Laufintervalle", "18:00"],
      [4, "Kraft B", "18:00"],
      [5, "Yoga & Mobility", "18:00"],
      [6, "Enduro", "10:00"],
      [7, "Gravel Zone 2", "10:00"],
    ]);
  });

  it("Phase 1 hat 30 Einheiten, davon Gravel am 22.11. abgesagt", () => {
    const p1 = plan.filter((s) => s.phase_id === SEED_PHASES[0].id);
    expect(p1).toHaveLength(30);
    expect(byKey.get("2026-11-22|gravel")?.cancelled).toBe(true);
    expect(p1.filter((s) => s.cancelled)).toHaveLength(1);
  });

  it("plant in der Pause (21.12.–3.1.) nichts", () => {
    expect(plan.filter((s) => s.date >= "2026-12-21" && s.date <= "2027-01-03")).toHaveLength(0);
  });

  it("reduziert Entlastungswochen auf 60 % (auf 5 min gerundet)", () => {
    const kraft = byKey.get("2027-01-26|strength")!;
    expect(kraft.volume_factor).toBe(0.6);
    expect([kraft.target_min, kraft.target_max]).toEqual([35, 35]);
    const enduro = byKey.get("2027-01-30|enduro")!;
    expect([enduro.target_min, enduro.target_max]).toEqual([90, 145]);
    expect(enduro.title).toContain("Entlastung");
    // Woche davor normal
    expect(byKey.get("2027-01-23|enduro")!.volume_factor).toBe(1);
  });

  it("alle sechs Entlastungswochen wirken", () => {
    for (const d of SEED_DELOADS) {
      const inWeek = plan.filter((s) => s.original_date >= d.start_date && s.original_date <= d.end_date);
      expect(inWeek.length).toBeGreaterThan(0);
      expect(inWeek.every((s) => s.volume_factor === 0.6)).toBe(true);
    }
  });

  it("verschiebt Enduro vom Sa 5.6.27 auf So 6.6.27 und streicht Gravel", () => {
    expect(on("2027-06-05")).toHaveLength(0);
    const sunday = on("2027-06-06");
    expect(sunday.map((s) => [s.session_type, s.cancelled])).toEqual(
      expect.arrayContaining([["enduro", false], ["gravel", true]]),
    );
    expect(byKey.get("2027-06-05|enduro")?.date).toBe("2027-06-06");
  });

  it("Tapering: 50 % Umfang, keine Kraft in den letzten 7 Tagen", () => {
    const taper = plan.filter((s) => s.date >= "2027-06-14" && s.date <= "2027-06-24");
    expect(taper.every((s) => s.volume_factor === 0.5)).toBe(true);
    const strength = taper.filter((s) => s.session_type === "strength").map((s) => s.date);
    expect(strength).toEqual(["2027-06-15", "2027-06-17"]);
    expect(byKey.get("2027-06-15|strength")?.title).toBe("Kraft A – Kreuzheben & Druck (Tapering)");
  });

  it("Tapering: Kraft C (Kraftausdauer) entfällt ganz", () => {
    // Roßbach: Freitag 27.8. läge noch außerhalb der 7 Tage vor dem Rennen
    expect(on("2027-08-27").map((s) => s.session_type)).toEqual([]);
    expect(on("2027-08-24").map((s) => s.workout_key)).toEqual(["kraft-a"]);
    expect(on("2027-08-26").map((s) => s.workout_key)).toEqual(["kraft-b"]);
  });

  it("Renntage: nur Renn-Einheiten", () => {
    for (const d of ["2027-06-25", "2027-06-26", "2027-06-27", "2027-06-28"]) {
      const s = on(d);
      expect(s).toHaveLength(1);
      expect(s[0].session_type).toBe("race");
    }
    expect(on("2027-06-25")[0].title).toBe("Enduro One Schulenberg – Tag 1");
    expect(on("2027-09-04")[0].session_type).toBe("race");
    expect(on("2027-09-05")[0].session_type).toBe("race");
  });

  it("Erholung: nur Yoga und lockeres Gravel", () => {
    const rec = plan.filter((s) => s.date >= "2027-06-29" && s.date <= "2027-07-04");
    expect(rec.map((s) => s.title)).toEqual(["Yoga & Mobility", "Gravel locker (Erholung)"]);
  });

  it("hat eindeutige Slot-Keys und keine Einheiten nach dem letzten Rennen", () => {
    expect(new Set(plan.map((s) => s.slot_key)).size).toBe(plan.length);
    expect(plan.every((s) => s.date <= "2027-09-05")).toBe(true);
  });
});

describe("Phasen-Helfer", () => {
  it("findet Phase und Woche", () => {
    const p = phaseForDate(SEED_PHASES, "2026-11-25")!;
    expect(p.name).toBe("Phase 1 – Einstieg");
    expect(phaseWeek(p, "2026-11-25")).toEqual({ week: 2, total: 5 });
  });
});

describe("Status", () => {
  const base = { date: "2026-11-17", original_date: "2026-11-17", cancelled: false, activity_id: null };
  it("berechnet Status", () => {
    expect(sessionStatus(base, "2026-11-16")).toBe("planned");
    expect(sessionStatus(base, "2026-11-17")).toBe("planned");
    expect(sessionStatus(base, "2026-11-18")).toBe("missed");
    expect(sessionStatus({ ...base, cancelled: true }, "2026-11-18")).toBe("cancelled");
    expect(sessionStatus({ ...base, activity_id: 1, activity_date: "2026-11-17" }, "2026-11-18")).toBe("done");
    expect(sessionStatus({ ...base, activity_id: 1, activity_date: "2026-11-18" }, "2026-11-18")).toBe("shifted");
  });
});

describe("Winter: Laufintervalle statt Rad", () => {
  it("Phase 1 (vor dem Tausch noch mittwochs): Laufintervall mit Anleitung, 40–50 min", () => {
    const s = byKey.get("2026-11-18|intervals")!;
    expect(s).toMatchObject({ title: "Laufintervalle", target_min: 40, target_max: 50 });
    expect(s.note).toContain("6–8× 1–2 min");
    expect(s.note).toContain("Laufband");
  });

  it("ab 4.1.2027 gibt es keine eigene Intervall-Einheit mehr (Intensität im Longride)", () => {
    expect(plan.filter((x) => x.session_type === "intervals" && x.original_date >= "2027-01-04")).toHaveLength(0);
    expect(plan.filter((x) => x.session_type === "intervals" && x.original_date <= "2026-12-20").length).toBeGreaterThan(0);
  });
});

describe("Einheit ändern (Art, Titel, Dauer, Uhrzeit)", () => {
  const changed = generatePlan({
    phases: SEED_PHASES,
    races: SEED_RACES,
    deloads: SEED_DELOADS,
    template: SEED_TEMPLATE,
    overrides: [
      ...SEED_OVERRIDES,
      // Gravel wegen Regen → Ausdauer im Studio, später am Tag, kürzer
      { slot_key: "2026-11-29|gravel", action: "move", new_date: "2026-11-29", new_time: "16:00", note: "Regen",
        new_session_type: "cardio", new_title: null, new_duration_min: 45, new_duration_max: null },
      // Laufintervalle → Yoga mit eigenem Titel; Laufanleitung entfällt
      { slot_key: "2026-12-02|intervals", action: "move", new_date: "2026-12-02", new_time: null, note: null,
        new_session_type: "mobility", new_title: "Dehnen & Faszienrolle", new_duration_min: null, new_duration_max: null },
    ],
  });
  const k = new Map(changed.map((s) => [s.slot_key, s]));

  it("ersetzt die Art, setzt Standardtitel, Uhrzeit und Dauer", () => {
    expect(k.get("2026-11-29|gravel")).toMatchObject({
      session_type: "cardio", title: "Ausdauer (Studio/Lauf)", start_time: "16:00", target_min: 45, target_max: 45, note: "Regen",
    });
  });

  it("eigener Titel, ursprüngliche Dauer, keine Laufanleitung mehr", () => {
    const s = k.get("2026-12-02|intervals")!;
    expect(s).toMatchObject({ session_type: "mobility", title: "Dehnen & Faszienrolle", target_min: 40, target_max: 50, note: null });
  });

  it("Verschieben ohne Typwechsel behält die Laufanleitung", () => {
    const moved = generatePlan({
      phases: SEED_PHASES, races: SEED_RACES, deloads: SEED_DELOADS, template: SEED_TEMPLATE,
      overrides: [{ slot_key: "2026-12-02|intervals", action: "move", new_date: "2026-12-03", new_time: "07:00", note: "Termin" }],
    });
    const s = moved.find((x) => x.slot_key === "2026-12-02|intervals")!;
    expect(s.session_type).toBe("intervals");
    expect(s.note).toMatch(/^Termin · 10 min einlaufen/);
  });
});

describe("Tausch Mi/Do ab 7.12.2026", () => {
  it("ab 7.12.: Di Kraft A, Mi Kraft B, Do Laufintervalle", () => {
    const week = plan.filter((s) => s.original_date >= "2026-12-07" && s.original_date <= "2026-12-13");
    expect(week.map((s) => [isoWeekday(s.date), s.title])).toEqual([
      [2, "Kraft A"],
      [3, "Kraft B"],
      [4, "Laufintervalle"],
      [5, "Yoga & Mobility"],
      [6, "Enduro"],
      [7, "Gravel Zone 2"],
    ]);
  });

  it("mittwochs nie Intervalle", () => {
    const wedIntervals = plan.filter((s) => s.original_date >= "2026-12-07" && s.session_type === "intervals" && isoWeekday(s.original_date) === 3);
    expect(wedIntervals).toHaveLength(0);
  });
});

describe("Standardwoche ab 4.1.2027 (3× Kraft, Longride, Enduro)", () => {
  it("legt die neue Woche an", () => {
    const week = plan.filter((s) => s.original_date >= "2027-01-04" && s.original_date <= "2027-01-10");
    expect(week.map((s) => [isoWeekday(s.date), s.title, s.start_time, s.workout_key])).toEqual([
      [2, "Kraft A – Kreuzheben & Druck", "18:00", "kraft-a"],
      [3, "Yoga & Mobility", "18:00", null],
      [4, "Kraft B – Kniebeuge & Zug", "18:00", "kraft-b"],
      [5, "Kraft C – Kraftausdauer & Mobility", "18:00", "kraft-c"],
      [6, "Enduro", "10:00", null],
      [7, "Longride (Gravel oder Ergometer)", "10:00", "longride"],
    ]);
  });

  it("Kraft hat 60 min, Longride 2–3 h, Kraft liegt 48 h auseinander (Di/Do) und Kraft C am Freitag", () => {
    const week = plan.filter((s) => s.original_date >= "2027-01-04" && s.original_date <= "2027-01-10");
    const strength = week.filter((s) => s.session_type === "strength");
    expect(strength).toHaveLength(3);
    expect(strength.every((s) => s.target_min === 60 && s.target_max === 60)).toBe(true);
    const longride = week.find((s) => s.workout_key === "longride")!;
    expect([longride.target_min, longride.target_max]).toEqual([120, 180]);
  });

  it("Phase 1 behält die Technik-Vorlagen (Kraft A Di, Kraft B Mi)", () => {
    expect(byKey.get("2026-12-15|strength")?.workout_key).toBe("technik-a");
    expect(byKey.get("2026-12-16|strength")?.workout_key).toBe("technik-b");
  });

  it("Typwechsel entfernt die Übungs-Vorlage der Einheit", () => {
    const changed = generatePlan({
      phases: SEED_PHASES, races: SEED_RACES, deloads: SEED_DELOADS, template: SEED_TEMPLATE,
      overrides: [{ slot_key: "2027-01-05|strength", action: "move", new_date: "2027-01-05", new_time: null, note: null, new_session_type: "cardio" }],
    });
    expect(changed.find((s) => s.slot_key === "2027-01-05|strength")).toMatchObject({ session_type: "cardio", workout_key: null });
  });

  it("jede Einheit der neuen Woche ist bis zum Rennen vorhanden (Samstag Enduro bleibt)", () => {
    expect(byKey.get("2027-05-08|enduro")).toBeDefined();
    expect(byKey.get("2027-05-09|gravel")?.workout_key).toBe("longride");
  });
});
