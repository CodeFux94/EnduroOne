// Übungen: Vorlagen (workout_exercises) und Übungen einer Einheit (session_exercises).
// Eine Einheit zeigt zuerst ihre eigenen Übungen. Hat sie noch keine, werden sie aus der
// Vorlage abgeleitet (nach Training und Phase). Beim ersten Ändern werden sie kopiert.
import type { Phase } from "./types";

export interface LibraryExercise {
  id: string;
  workout_key: string;
  /** leer = Standard (gilt für Phasen ohne eigene Übungen) */
  phase_id: string | null;
  position: number;
  section: string;
  name: string;
  sets: number | null;
  reps: string | null;
  note: string | null;
}

export interface SessionExerciseRow {
  id: string;
  session_id: string;
  source_id: string | null;
  position: number;
  section: string;
  name: string;
  sets: number | null;
  reps: string | null;
  weight_kg: number | null;
  note: string | null;
  done: boolean;
}

/** Eine Zeile für die Anzeige – gespeichert oder noch aus der Vorlage abgeleitet. */
export interface ExerciseView {
  /** gespeichert: UUID; abgeleitet: "tpl:<Vorlagen-ID>" */
  id: string;
  position: number;
  section: string;
  name: string;
  sets: number | null;
  reps: string | null;
  weight_kg: number | null;
  note: string | null;
  done: boolean;
}

/** Übungen einer Einheit für Anzeige und Bearbeitung. */
export interface SessionExercises {
  rows: ExerciseView[];
  /** true = eigene Übungen der Einheit (nicht mehr aus der Vorlage) */
  customized: boolean;
}

export const TEMPLATE_PREFIX = "tpl:";
export const isTemplateId = (id: string) => id.startsWith(TEMPLATE_PREFIX);

export const DEFAULT_SECTION = "Hauptteil";

/** Bezeichnungen der Übungs-Vorlagen. */
export const WORKOUT_LABELS: Record<string, string> = {
  "kraft-a": "Kraft A – Kreuzheben & Druck",
  "kraft-b": "Kraft B – Kniebeuge & Zug",
  "kraft-c": "Kraft C – Kraftausdauer & Mobility",
  longride: "Longride (Gravel oder Ergometer)",
  "technik-a": "Kraft A (Phase 1, Technik)",
  "technik-b": "Kraft B (Phase 1, Technik)",
};

export const workoutLabel = (key: string) => WORKOUT_LABELS[key] ?? key;

/** Vorlagen-Übungen für Training und Phase: eigene Phasen-Übungen, sonst der Standard. */
export function libraryFor(library: LibraryExercise[], workoutKey: string, phaseId: string | null): LibraryExercise[] {
  const ofKey = library.filter((e) => e.workout_key === workoutKey);
  const specific = phaseId ? ofKey.filter((e) => e.phase_id === phaseId) : [];
  const rows = specific.length > 0 ? specific : ofKey.filter((e) => e.phase_id == null);
  return [...rows].sort((a, b) => a.position - b.position);
}

/** Sätze in Entlastungswochen anteilig kürzen (mindestens 1). Nur in Trainingsphasen. */
export function scaledSets(sets: number | null, factor: number): number | null {
  if (sets == null || factor >= 1) return sets;
  return Math.max(1, Math.round(sets * factor));
}

export interface DerivableSession {
  workout_key: string | null;
  phase_id: string | null;
  volume_factor: number;
}

/** Übungen, die eine Einheit laut Vorlage hat (ohne eigene Änderungen). */
export function deriveExercises(
  library: LibraryExercise[],
  session: DerivableSession,
  phase: Pick<Phase, "kind"> | undefined,
): ExerciseView[] {
  if (!session.workout_key) return [];
  const factor = phase?.kind === "training" ? Number(session.volume_factor) || 1 : 1;
  return libraryFor(library, session.workout_key, session.phase_id).map((e, i) => ({
    id: `${TEMPLATE_PREFIX}${e.id}`,
    position: i + 1,
    section: e.section,
    name: e.name,
    sets: scaledSets(e.sets, factor),
    reps: e.reps,
    weight_kg: null,
    note: e.note,
    done: false,
  }));
}

export function toView(r: SessionExerciseRow): ExerciseView {
  return {
    id: r.id,
    position: r.position,
    section: r.section,
    name: r.name,
    sets: r.sets,
    reps: r.reps,
    weight_kg: r.weight_kg == null ? null : Number(r.weight_kg),
    note: r.note,
    done: r.done,
  };
}

/** Gespeicherte Übungen, sonst die aus der Vorlage abgeleiteten. */
export function resolveExercises(
  stored: SessionExerciseRow[],
  library: LibraryExercise[],
  session: DerivableSession,
  phase: Pick<Phase, "kind"> | undefined,
): SessionExercises {
  if (stored.length > 0) {
    return { rows: [...stored].sort((a, b) => a.position - b.position).map(toView), customized: true };
  }
  return { rows: deriveExercises(library, session, phase), customized: false };
}

const nf = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 });

/** "4 × 4–6 · 60 kg" */
export function formatPrescription(e: Pick<ExerciseView, "sets" | "reps" | "weight_kg">): string {
  const parts: string[] = [];
  if (e.sets != null && e.reps) parts.push(`${e.sets} × ${e.reps}`);
  else if (e.sets != null) parts.push(`${e.sets} ${e.sets === 1 ? "Satz" : "Sätze"}`);
  else if (e.reps) parts.push(e.reps);
  if (e.weight_kg != null) parts.push(`${nf.format(e.weight_kg)} kg`);
  return parts.join(" · ");
}

/** Gruppiert aufeinanderfolgende Übungen mit gleichem Abschnitt. */
export function groupBySection(rows: ExerciseView[]): { section: string; rows: ExerciseView[] }[] {
  const groups: { section: string; rows: ExerciseView[] }[] = [];
  for (const r of rows) {
    const last = groups[groups.length - 1];
    if (last && last.section === r.section) last.rows.push(r);
    else groups.push({ section: r.section, rows: [r] });
  }
  return groups;
}
