import "server-only";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { isMissingSchema } from "@/lib/db-errors";
import type { ISODate } from "@/lib/dates";
import type { ActivitySummary, DeloadWeek, Phase, PlanOverride, PlannedSession, Race, TemplateSession } from "@/lib/plan/types";
import { resolveExercises, type LibraryExercise, type SessionExerciseRow, type SessionExercises } from "@/lib/plan/exercises";

export interface Settings {
  id: number;
  ftp_w: number;
  weight_kg: number;
  hr_z2: number;
  hr_z3: number;
  hr_z4: number;
  hr_z5: number;
  timezone: string;
  ics_token: string;
  strava_webhook_id: number | null;
  strava_webhook_url: string | null;
}

/** Prüft die Sitzung und liefert einen Supabase-Client des Nutzers. */
export async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login");
  return { supabase, email: (data.claims.email as string | undefined) ?? null };
}

function unwrap<T>(res: { data: T | null; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data as T;
}

const num = (v: unknown) => (v == null ? v : Number(v));
const time = (v: string | null) => (v ? v.slice(0, 5) : v);

export async function getSettings(sb: SupabaseClient): Promise<Settings> {
  const s = unwrap(await sb.from("settings").select("*").eq("id", 1).single(), "Einstellungen") as Settings;
  return { ...s, weight_kg: Number(s.weight_kg) };
}

export async function getPhases(sb: SupabaseClient): Promise<Phase[]> {
  return unwrap(await sb.from("phases").select("*").order("start_date"), "Phasen") as Phase[];
}

export async function getRaces(sb: SupabaseClient): Promise<Race[]> {
  return unwrap(await sb.from("races").select("*").order("start_date"), "Rennen") as Race[];
}

export async function getDeloads(sb: SupabaseClient): Promise<DeloadWeek[]> {
  const rows = unwrap(await sb.from("deload_weeks").select("*").order("start_date"), "Entlastungswochen") as DeloadWeek[];
  return rows.map((r) => ({ ...r, volume_factor: Number(r.volume_factor) }));
}

export async function getTemplate(sb: SupabaseClient): Promise<TemplateSession[]> {
  const rows = unwrap(
    await sb.from("week_template").select("*").order("weekday").order("start_time"),
    "Standardwoche",
  ) as TemplateSession[];
  return rows.map((r) => ({
    ...r,
    start_time: time(r.start_time)!,
    valid_from: r.valid_from ?? null,
    valid_until: r.valid_until ?? null,
    workout_key: r.workout_key ?? null,
  }));
}

export async function getOverrides(sb: SupabaseClient): Promise<PlanOverride[]> {
  const rows = unwrap(await sb.from("plan_overrides").select("*"), "Planänderungen") as PlanOverride[];
  return rows.map((r) => ({ ...r, new_time: time(r.new_time) }));
}

function normalizeSession(r: PlannedSession): PlannedSession {
  return {
    ...r,
    start_time: time(r.start_time),
    volume_factor: Number(r.volume_factor),
    activity_id: num(r.activity_id) as number | null,
    workout_key: r.workout_key ?? null,
  };
}

export async function getSessions(sb: SupabaseClient, from: ISODate, to: ISODate): Promise<PlannedSession[]> {
  const rows = unwrap(
    await sb
      .from("planned_sessions")
      .select("*")
      .gte("date", from)
      .lte("date", to)
      .order("date")
      .order("start_time", { nullsFirst: true }),
    "Einheiten",
  ) as PlannedSession[];
  const sessions = rows.map(normalizeSession);
  const ids = sessions.map((x) => x.activity_id).filter((x): x is number => x != null);
  if (ids.length === 0) return sessions;
  const acts = new Map((await getActivitiesByIds(sb, ids)).map((a) => [a.id, a]));
  return sessions.map((x) => {
    const a = x.activity_id != null ? acts.get(x.activity_id) ?? null : null;
    return { ...x, activity: a, activity_date: a?.local_date ?? null };
  });
}

export const ACTIVITY_SUMMARY_COLUMNS =
  "id, name, sport_type, local_date, start_date_local, moving_time_s, distance_m, elevation_gain_m, avg_hr, max_hr, avg_watts, weighted_avg_watts, zone_seconds, trimp";

function normalizeActivity(a: ActivitySummary): ActivitySummary {
  const n = (v: unknown) => (v == null ? null : Number(v));
  return {
    ...a,
    id: Number(a.id),
    distance_m: Number(a.distance_m),
    elevation_gain_m: Number(a.elevation_gain_m),
    avg_hr: n(a.avg_hr),
    max_hr: n(a.max_hr),
    avg_watts: n(a.avg_watts),
    weighted_avg_watts: n(a.weighted_avg_watts),
    trimp: n(a.trimp),
  };
}

async function getActivitiesByIds(sb: SupabaseClient, ids: number[]): Promise<ActivitySummary[]> {
  const res = await sb.from("activities").select(ACTIVITY_SUMMARY_COLUMNS).in("id", ids);
  if (isMissingSchema(res.error)) return [];
  const rows = unwrap(res, "Aktivitäten") as ActivitySummary[];
  return rows.map(normalizeActivity);
}

/** Aktivitäten (nicht gelöscht) in einem Zeitraum. */
export async function getActivities(sb: SupabaseClient, from: ISODate, to: ISODate): Promise<ActivitySummary[]> {
  const res = await sb
    .from("activities")
    .select(ACTIVITY_SUMMARY_COLUMNS)
    .is("deleted_at", null)
    .gte("local_date", from)
    .lte("local_date", to)
    .order("start_date_local")
    .range(0, 4999);
  if (isMissingSchema(res.error)) return []; // Migration 0002 noch nicht ausgeführt
  const rows = unwrap(res, "Aktivitäten") as ActivitySummary[];
  return rows.map(normalizeActivity);
}

export async function countSessions(sb: SupabaseClient): Promise<number> {
  const { count, error } = await sb.from("planned_sessions").select("id", { count: "exact", head: true });
  if (error) throw new Error(`Einheiten: ${error.message}`);
  return count ?? 0;
}

/** Übungs-Vorlagen (leer, solange Migration 0007 fehlt). */
export async function getLibrary(sb: SupabaseClient): Promise<LibraryExercise[]> {
  const res = await sb.from("workout_exercises").select("*").order("position");
  if (isMissingSchema(res.error)) return [];
  return unwrap(res, "Übungs-Vorlagen") as LibraryExercise[];
}

/**
 * Übungen für mehrere Einheiten: eigene (gespeicherte) Übungen der Einheit,
 * sonst die aus der Vorlage abgeleiteten. Einheiten ohne Übungen fehlen im Ergebnis.
 */
export async function getExercisesFor(
  sb: SupabaseClient,
  sessions: PlannedSession[],
  phases: Phase[],
): Promise<Record<string, SessionExercises>> {
  const relevant = sessions.filter((s) => s.session_type !== "race");
  if (relevant.length === 0) return {};
  const library = await getLibrary(sb);

  const stored = new Map<string, SessionExerciseRow[]>();
  const ids = relevant.map((s) => s.id);
  for (let i = 0; i < ids.length; i += 100) {
    const res = await sb.from("session_exercises").select("*").in("session_id", ids.slice(i, i + 100));
    if (isMissingSchema(res.error)) break;
    for (const r of unwrap(res, "Übungen") as SessionExerciseRow[]) {
      const list = stored.get(r.session_id) ?? [];
      list.push({ ...r, weight_kg: r.weight_kg == null ? null : Number(r.weight_kg) });
      stored.set(r.session_id, list);
    }
  }

  const phaseById = new Map(phases.map((p) => [p.id, p]));
  const out: Record<string, SessionExercises> = {};
  for (const s of relevant) {
    const ex = resolveExercises(stored.get(s.id) ?? [], library, s, s.phase_id ? phaseById.get(s.phase_id) : undefined);
    if (ex.rows.length > 0 || s.workout_key) out[s.id] = ex;
  }
  return out;
}
