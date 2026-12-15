import type { ISODate } from "@/lib/dates";

export const SESSION_TYPES = ["strength", "intervals", "mobility", "enduro", "gravel", "cardio", "race"] as const;
export type SessionType = (typeof SESSION_TYPES)[number];

export const SESSION_TYPE_LABELS: Record<SessionType, string> = {
  strength: "Kraft",
  intervals: "Intervalle",
  mobility: "Yoga & Mobility",
  enduro: "Enduro",
  gravel: "Gravel",
  cardio: "Ausdauer (Studio/Lauf)",
  race: "Rennen",
};

/** Typen, die man einer Einheit beim Ändern geben kann (Rennen nicht). */
export const EDITABLE_SESSION_TYPES = SESSION_TYPES.filter((t) => t !== "race") as Exclude<SessionType, "race">[];

/** Ursprünglich geplanter Typ einer Einheit (steckt im slot_key). */
export function plannedTypeOf(slotKey: string): SessionType {
  return slotKey.split("|")[1] as SessionType;
}

export const PHASE_KINDS = ["training", "pause", "taper", "race", "recovery"] as const;
export type PhaseKind = (typeof PHASE_KINDS)[number];

export const PHASE_KIND_LABELS: Record<PhaseKind, string> = {
  training: "Training",
  pause: "Pause",
  taper: "Tapering",
  race: "Rennen",
  recovery: "Erholung",
};

export interface Phase {
  id: string;
  name: string;
  kind: PhaseKind;
  start_date: ISODate;
  end_date: ISODate;
  color: string;
  focus: string | null;
}

export interface Race {
  id: string;
  name: string;
  location: string | null;
  start_date: ISODate;
  end_date: ISODate;
}

export interface DeloadWeek {
  id: string;
  start_date: ISODate;
  end_date: ISODate;
  volume_factor: number;
}

export interface TemplateSession {
  id: string;
  weekday: number; // 1 = Mo … 7 = So
  session_type: SessionType;
  title: string;
  start_time: string; // "18:00"
  duration_min: number;
  duration_max: number;
  /** Gilt ab diesem Tag (leer = von Anfang an) */
  valid_from?: ISODate | null;
  /** Gilt bis einschließlich diesem Tag (leer = bis zum Ende) */
  valid_until?: ISODate | null;
  /** Übungs-Vorlage (z. B. "kraft-a"), siehe lib/plan/exercises.ts */
  workout_key?: string | null;
}

/** Gilt eine Vorlage-Einheit an diesem Tag? */
export function templateValidOn(t: Pick<TemplateSession, "valid_from" | "valid_until">, d: ISODate): boolean {
  return (!t.valid_from || d >= t.valid_from) && (!t.valid_until || d <= t.valid_until);
}

export interface PlanOverride {
  id?: string;
  slot_key: string;
  action: "cancel" | "move";
  new_date: ISODate | null;
  new_time: string | null;
  note: string | null;
  /** Nur bei "move": Training ersetzen (Art, Titel, Dauer) */
  new_session_type?: SessionType | null;
  new_title?: string | null;
  new_duration_min?: number | null;
  new_duration_max?: number | null;
}

/** Eine vom Generator erzeugte Einheit. */
export interface PlannedSlot {
  slot_key: string; // `${original_date}|${session_type}`
  original_date: ISODate;
  date: ISODate;
  start_time: string | null;
  session_type: SessionType;
  title: string;
  target_min: number | null;
  target_max: number | null;
  phase_id: string | null;
  race_id: string | null;
  volume_factor: number;
  cancelled: boolean;
  note: string | null;
  /** Übungs-Vorlage der Einheit (leer, wenn die Art der Einheit geändert wurde) */
  workout_key: string | null;
}

/** Kurzfassung einer Strava-Aktivität für die Anzeige. */
export interface ActivitySummary {
  id: number;
  name: string;
  sport_type: string;
  local_date: string;
  start_date_local: string;
  moving_time_s: number;
  distance_m: number;
  elevation_gain_m: number;
  avg_hr: number | null;
  max_hr: number | null;
  avg_watts: number | null;
  weighted_avg_watts: number | null;
  zone_seconds: number[] | null;
  trimp: number | null;
}

/** Datensatz aus der Tabelle planned_sessions. */
export interface PlannedSession extends PlannedSlot {
  id: string;
  activity_id: number | null;
  /** zugeordnete Aktivität (wird beim Laden ergänzt) */
  activity?: ActivitySummary | null;
  activity_date?: string | null;
}

export type SessionStatus = "planned" | "done" | "shifted" | "missed" | "cancelled";

export const STATUS_LABELS: Record<SessionStatus, string> = {
  planned: "geplant",
  done: "erledigt",
  shifted: "verschoben",
  missed: "verpasst",
  cancelled: "abgesagt",
};
