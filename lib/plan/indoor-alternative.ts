// Studio-Alternative: lockere Ausdauer in Zone 2 + Rumpf und Griff, per Tipp übernehmbar.
// - Enduro und Gravel: Winterregel, bei unter 5 °C oder Dunkelheit keine schweren Radfahrten draußen.
// - Intervalle: wahlweise statt der Intervalle, z. B. wenn die Beine nicht frisch sind.
// Geräte: Indoor-Rad, Laufband, Stepper, Rudergerät oder Crosstrainer.
import type { PlannedSession, SessionType } from "./types";

/** Unter dieser Temperatur (°C) keine schweren Radfahrten im Freien. */
export const INDOOR_BELOW_C = 5;

/** Rad-Einheiten draußen (Winterregel). */
const OUTDOOR_TYPES: SessionType[] = ["enduro", "gravel"];
/** Einheiten, für die es eine Studio-Alternative gibt. */
const ALTERNATIVE_TYPES: SessionType[] = [...OUTDOOR_TYPES, "intervals"];

export const INDOOR_TITLE = "Studio-Alternative";
export const LONGRIDE_INDOOR_TITLE = "Longride auf dem Ergometer";
/** Wann die Alternative gedacht ist (für Anzeige und Notiz). */
export function indoorReason(type: SessionType): string {
  return OUTDOOR_TYPES.includes(type) ? `bei unter ${INDOOR_BELOW_C} °C oder Dunkelheit` : "statt der Intervalle";
}

export interface IndoorWorkout {
  title: string;
  /** Gesamtdauer inkl. Rumpf/Griff und Faszienrolle */
  min: number;
  max: number;
  /** Hauptteil Zone 2 in Minuten */
  cardioMin: number;
  cardioMax: number;
  steps: string[];
}

const round5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);

/** Studio-Alternative für eine Einheit – oder null, wenn es keine gibt. */
export function indoorAlternative(s: Pick<PlannedSession, "session_type" | "target_min" | "target_max" | "volume_factor">): IndoorWorkout | null {
  if (!ALTERNATIVE_TYPES.includes(s.session_type)) return null;

  const f = Number(s.volume_factor) || 1;

  // Longride (Gravel): auf dem Ergometer 90–150 min, überwiegend Zone 2. Kein Rumpf-/Griffteil,
  // die Dauer bleibt die der Ausfahrt.
  if (s.session_type === "gravel") {
    let lMin = round5(90 * f);
    let lMax = round5(150 * f);
    if (s.target_max != null) {
      lMax = Math.min(lMax, s.target_max);
      lMin = Math.min(lMin, lMax);
    }
    return {
      title: LONGRIDE_INDOOR_TITLE,
      min: lMin,
      max: lMax,
      cardioMin: lMin,
      cardioMax: lMax,
      steps: [
        `${lMin === lMax ? lMin : `${lMin}–${lMax}`} min auf dem Ergometer, überwiegend Zone 2 (127–157 bpm)`,
        "Tempo- und Intervallblöcke wie unter „Übungen“ der Einheit einbauen",
        "Keine schweren Beinübungen davor oder danach",
      ],
    };
  }

  // Zone-2-Teil: 75–90 min, bei Entlastung/Tapering/Erholung entsprechend kürzer,
  // aber nie länger als die geplante Ausfahrt.
  let cardioMin = round5(75 * f);
  let cardioMax = round5(90 * f);
  if (s.target_max != null) {
    cardioMax = Math.min(cardioMax, s.target_max);
    cardioMin = Math.min(cardioMin, cardioMax);
  }
  const reduced = f < 1;
  const core = reduced ? 10 : 20;

  const steps = [
    `${cardioMin === cardioMax ? cardioMin : `${cardioMin}–${cardioMax}`} min locker in Zone 2 (127–157 bpm), unterhalten muss noch gehen`,
    "Geräte nach Lust kombinieren, z. B. Indoor-Rad, Laufband mit Steigung, Stepper, Rudergerät, Crosstrainer – Puls bleibt die ganze Zeit in Z2",
    reduced
      ? "Rumpf & Griff kurz (10 min): Dead Hangs 2× max, Farmer's Walk 2×30 m, Plank 2×45 s"
      : "Rumpf & Griff (15–20 min): Dead Hangs 3× max, Farmer's Walk 3×30 m, Plank 3×45 s, Pallof Press 3×10 je Seite",
    "Keine schweren Beinübungen und keine harten Intervalle",
    "Zum Schluss 10 min Faszienrolle: Oberschenkel, Waden, oberer Rücken",
  ];

  return {
    title: INDOOR_TITLE,
    min: cardioMin + core,
    max: cardioMax + core + 10,
    cardioMin,
    cardioMax,
    steps,
  };
}
