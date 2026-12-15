"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getLibrary, getPhases, requireUser } from "@/lib/data";
import { DEFAULT_SECTION, deriveExercises, isTemplateId, TEMPLATE_PREFIX } from "@/lib/plan/exercises";

export interface ActionResult {
  ok?: string;
  error?: string;
}

const MIGRATION_HINT =
  "Datenbank noch nicht aktualisiert: bitte supabase/migrations/0007_exercises.sql und danach supabase/seed.sql im Supabase SQL Editor ausführen.";

function fail(e: unknown): ActionResult {
  const msg = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  if (/does not exist|could not find the (table|function)|workout_exercises|session_exercises/i.test(msg)) return { error: MIGRATION_HINT };
  return { error: msg };
}

function refresh() {
  revalidatePath("/", "layout");
}

const emptyToNull = (v: string | null | undefined) => {
  const t = (v ?? "").trim();
  return t === "" ? null : t;
};

const valuesSchema = z.object({
  name: z.string().trim().min(1, "Der Name der Übung fehlt.").max(80, "Name ist zu lang (max. 80 Zeichen)."),
  section: z
    .string()
    .trim()
    .max(40, "Abschnitt ist zu lang (max. 40 Zeichen).")
    .transform((v) => v || DEFAULT_SECTION),
  sets: z.number().int("Sätze: bitte eine ganze Zahl.").min(1, "Sätze: mindestens 1.").max(20, "Sätze: höchstens 20.").nullable(),
  reps: z.string().max(40, "Wiederholungen: höchstens 40 Zeichen.").nullable().transform(emptyToNull),
  weight_kg: z.number().min(0, "Gewicht darf nicht negativ sein.").max(1000, "Gewicht: höchstens 1000 kg.").nullable(),
  note: z.string().max(300, "Notiz ist zu lang (max. 300 Zeichen).").nullable().transform(emptyToNull),
});

export type ExerciseValues = z.input<typeof valuesSchema>;

const id = z.uuid("Ungültige Anfrage.");
const rowId = z.string().refine((v) => isTemplateId(v) ? z.uuid().safeParse(v.slice(TEMPLATE_PREFIX.length)).success : z.uuid().safeParse(v).success, "Ungültige Anfrage.");
const dir = z.enum(["up", "down"]);

// ---------------------------------------------------------------------------
// Übungen einer Einheit
// ---------------------------------------------------------------------------

/** Kopiert die Übungen der Vorlage in die Einheit (beim ersten Ändern). */
async function materialize(sb: SupabaseClient, sessionId: string): Promise<void> {
  const { count, error: countError } = await sb
    .from("session_exercises")
    .select("id", { count: "exact", head: true })
    .eq("session_id", sessionId);
  if (countError) throw countError;
  if ((count ?? 0) > 0) return;

  const { data: s, error } = await sb
    .from("planned_sessions")
    .select("id, workout_key, phase_id, volume_factor")
    .eq("id", sessionId)
    .maybeSingle();
  if (error) throw error;
  if (!s) throw new Error("Einheit nicht gefunden.");
  const [library, phases] = await Promise.all([getLibrary(sb), getPhases(sb)]);
  const phase = phases.find((p) => p.id === s.phase_id);
  const rows = deriveExercises(library, { workout_key: s.workout_key, phase_id: s.phase_id, volume_factor: Number(s.volume_factor) }, phase);
  if (rows.length === 0) return;
  const { error: insError } = await sb.from("session_exercises").insert(
    rows.map((r, i) => ({
      session_id: sessionId,
      source_id: r.id.slice(TEMPLATE_PREFIX.length),
      position: i + 1,
      section: r.section,
      name: r.name,
      sets: r.sets,
      reps: r.reps,
      weight_kg: null,
      note: r.note,
      done: false,
    })),
  );
  if (insError) throw insError;
}

/** Gespeicherte ID einer Zeile (abgeleitete Zeilen werden über source_id gefunden). */
async function storedId(sb: SupabaseClient, sessionId: string, rid: string): Promise<string> {
  if (!isTemplateId(rid)) return rid;
  const { data, error } = await sb
    .from("session_exercises")
    .select("id")
    .eq("session_id", sessionId)
    .eq("source_id", rid.slice(TEMPLATE_PREFIX.length))
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Übung nicht gefunden. Bitte Seite neu laden.");
  return data.id as string;
}

export async function saveSessionExerciseAction(input: { sessionId: string; id: string; values: ExerciseValues }): Promise<ActionResult> {
  const p = z.object({ sessionId: id, id: rowId, values: valuesSchema }).safeParse(input);
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Ungültige Eingabe." };
  try {
    const { supabase } = await requireUser();
    await materialize(supabase, p.data.sessionId);
    const rid = await storedId(supabase, p.data.sessionId, p.data.id);
    const { error } = await supabase.from("session_exercises").update(p.data.values).eq("id", rid).eq("session_id", p.data.sessionId);
    if (error) throw error;
    refresh();
    return { ok: "Gespeichert." };
  } catch (e) {
    return fail(e);
  }
}

export async function addSessionExerciseAction(input: { sessionId: string; values: ExerciseValues }): Promise<ActionResult> {
  const p = z.object({ sessionId: id, values: valuesSchema }).safeParse(input);
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Ungültige Eingabe." };
  try {
    const { supabase } = await requireUser();
    await materialize(supabase, p.data.sessionId);
    const { data: last, error: lastError } = await supabase
      .from("session_exercises")
      .select("position")
      .eq("session_id", p.data.sessionId)
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (lastError) throw lastError;
    const { error } = await supabase
      .from("session_exercises")
      .insert({ ...p.data.values, session_id: p.data.sessionId, position: (last?.position ?? 0) + 1 });
    if (error) throw error;
    refresh();
    return { ok: "Übung hinzugefügt." };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteSessionExerciseAction(input: { sessionId: string; id: string }): Promise<ActionResult> {
  const p = z.object({ sessionId: id, id: rowId }).safeParse(input);
  if (!p.success) return { error: "Ungültige Anfrage." };
  try {
    const { supabase } = await requireUser();
    await materialize(supabase, p.data.sessionId);
    const rid = await storedId(supabase, p.data.sessionId, p.data.id);
    const { error } = await supabase.from("session_exercises").delete().eq("id", rid).eq("session_id", p.data.sessionId);
    if (error) throw error;
    refresh();
    return { ok: "Übung gelöscht." };
  } catch (e) {
    return fail(e);
  }
}

export async function moveSessionExerciseAction(input: { sessionId: string; id: string; dir: "up" | "down" }): Promise<ActionResult> {
  const p = z.object({ sessionId: id, id: rowId, dir }).safeParse(input);
  if (!p.success) return { error: "Ungültige Anfrage." };
  try {
    const { supabase } = await requireUser();
    await materialize(supabase, p.data.sessionId);
    const rid = await storedId(supabase, p.data.sessionId, p.data.id);
    const { data, error } = await supabase
      .from("session_exercises")
      .select("id, position")
      .eq("session_id", p.data.sessionId)
      .order("position")
      .order("created_at");
    if (error) throw error;
    await reorder(supabase, "session_exercises", data ?? [], rid, p.data.dir);
    refresh();
    return { ok: "Verschoben." };
  } catch (e) {
    return fail(e);
  }
}

export async function toggleSessionExerciseDoneAction(input: { sessionId: string; id: string; done: boolean }): Promise<ActionResult> {
  const p = z.object({ sessionId: id, id: rowId, done: z.boolean() }).safeParse(input);
  if (!p.success) return { error: "Ungültige Anfrage." };
  try {
    const { supabase } = await requireUser();
    await materialize(supabase, p.data.sessionId);
    const rid = await storedId(supabase, p.data.sessionId, p.data.id);
    const { error } = await supabase.from("session_exercises").update({ done: p.data.done }).eq("id", rid).eq("session_id", p.data.sessionId);
    if (error) throw error;
    refresh();
    return { ok: undefined };
  } catch (e) {
    return fail(e);
  }
}

/** Verwirft alle eigenen Änderungen: die Einheit zeigt wieder die Vorlage. */
export async function resetSessionExercisesAction(sessionId: string): Promise<ActionResult> {
  const p = id.safeParse(sessionId);
  if (!p.success) return { error: "Ungültige Anfrage." };
  try {
    const { supabase } = await requireUser();
    const { error } = await supabase.from("session_exercises").delete().eq("session_id", p.data);
    if (error) throw error;
    refresh();
    return { ok: "Auf die Vorlage zurückgesetzt." };
  } catch (e) {
    return fail(e);
  }
}

// ---------------------------------------------------------------------------
// Übungs-Vorlagen (gelten für alle künftigen Einheiten ohne eigene Änderungen)
// ---------------------------------------------------------------------------

const keySchema = z.string().trim().min(1).max(40);
const phaseSchema = z.uuid().nullable();
const libValues = valuesSchema.omit({ weight_kg: true });

type Scope = { workoutKey: string; phaseId: string | null };

function scoped(sb: SupabaseClient, s: Scope) {
  const q = sb.from("workout_exercises").select("id, position").eq("workout_key", s.workoutKey);
  return (s.phaseId ? q.eq("phase_id", s.phaseId) : q.is("phase_id", null)).order("position").order("created_at");
}

export async function saveLibraryExerciseAction(input: Scope & { id: string; values: ExerciseValues }): Promise<ActionResult> {
  const p = z.object({ workoutKey: keySchema, phaseId: phaseSchema, id, values: libValues }).safeParse(input);
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Ungültige Eingabe." };
  try {
    const { supabase } = await requireUser();
    const { error } = await supabase.from("workout_exercises").update(p.data.values).eq("id", p.data.id).eq("workout_key", p.data.workoutKey);
    if (error) throw error;
    refresh();
    return { ok: "Gespeichert." };
  } catch (e) {
    return fail(e);
  }
}

export async function addLibraryExerciseAction(input: Scope & { values: ExerciseValues }): Promise<ActionResult> {
  const p = z.object({ workoutKey: keySchema, phaseId: phaseSchema, values: libValues }).safeParse(input);
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Ungültige Eingabe." };
  try {
    const { supabase } = await requireUser();
    const { data, error: listError } = await scoped(supabase, p.data);
    if (listError) throw listError;
    const last = (data ?? []).reduce((m, r) => Math.max(m, Number(r.position)), 0);
    const { error } = await supabase
      .from("workout_exercises")
      .insert({ ...p.data.values, workout_key: p.data.workoutKey, phase_id: p.data.phaseId, position: last + 1 });
    if (error) throw error;
    refresh();
    return { ok: "Übung hinzugefügt." };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteLibraryExerciseAction(input: { id: string }): Promise<ActionResult> {
  const p = z.object({ id }).safeParse(input);
  if (!p.success) return { error: "Ungültige Anfrage." };
  try {
    const { supabase } = await requireUser();
    const { error } = await supabase.from("workout_exercises").delete().eq("id", p.data.id);
    if (error) throw error;
    refresh();
    return { ok: "Übung gelöscht." };
  } catch (e) {
    return fail(e);
  }
}

export async function moveLibraryExerciseAction(input: Scope & { id: string; dir: "up" | "down" }): Promise<ActionResult> {
  const p = z.object({ workoutKey: keySchema, phaseId: phaseSchema, id, dir }).safeParse(input);
  if (!p.success) return { error: "Ungültige Anfrage." };
  try {
    const { supabase } = await requireUser();
    const { data, error } = await scoped(supabase, p.data);
    if (error) throw error;
    await reorder(supabase, "workout_exercises", data ?? [], p.data.id, p.data.dir);
    refresh();
    return { ok: "Verschoben." };
  } catch (e) {
    return fail(e);
  }
}

/** Legt für eine Phase eigene Übungen an: Kopie der Standard-Übungen. */
export async function copyStandardToPhaseAction(input: Scope): Promise<ActionResult> {
  const p = z.object({ workoutKey: keySchema, phaseId: z.uuid() }).safeParse(input);
  if (!p.success) return { error: "Ungültige Anfrage." };
  try {
    const { supabase } = await requireUser();
    const { data: existing, error: existError } = await scoped(supabase, p.data);
    if (existError) throw existError;
    if ((existing ?? []).length > 0) return { error: "Für diese Phase gibt es schon eigene Übungen." };
    const { data: std, error } = await supabase
      .from("workout_exercises")
      .select("section, name, sets, reps, note, position")
      .eq("workout_key", p.data.workoutKey)
      .is("phase_id", null)
      .order("position");
    if (error) throw error;
    if (!std || std.length === 0) return { error: "Es gibt keine Standard-Übungen zum Kopieren." };
    const { error: insError } = await supabase
      .from("workout_exercises")
      .insert(std.map((r) => ({ ...r, workout_key: p.data.workoutKey, phase_id: p.data.phaseId })));
    if (insError) throw insError;
    refresh();
    return { ok: "Standard-Übungen kopiert. Jetzt anpassen." };
  } catch (e) {
    return fail(e);
  }
}

/** Löscht die eigenen Übungen einer Phase: sie nutzt wieder den Standard. */
export async function clearPhaseExercisesAction(input: Scope): Promise<ActionResult> {
  const p = z.object({ workoutKey: keySchema, phaseId: z.uuid() }).safeParse(input);
  if (!p.success) return { error: "Ungültige Anfrage." };
  try {
    const { supabase } = await requireUser();
    const { error } = await supabase.from("workout_exercises").delete().eq("workout_key", p.data.workoutKey).eq("phase_id", p.data.phaseId);
    if (error) throw error;
    refresh();
    return { ok: "Diese Phase nutzt wieder die Standard-Übungen." };
  } catch (e) {
    return fail(e);
  }
}

// ---------------------------------------------------------------------------

/** Verschiebt eine Zeile um eine Stelle und nummeriert lückenlos neu. */
async function reorder(
  sb: SupabaseClient,
  table: "session_exercises" | "workout_exercises",
  rows: { id: string; position: number }[],
  rowIdToMove: string,
  direction: "up" | "down",
) {
  const order = rows.map((r) => r.id);
  const i = order.indexOf(rowIdToMove);
  const j = direction === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= order.length) return;
  [order[i], order[j]] = [order[j], order[i]];
  const byId = new Map(rows.map((r) => [r.id, r.position]));
  for (let k = 0; k < order.length; k++) {
    if (byId.get(order[k]) === k + 1) continue;
    const { error } = await sb.from(table).update({ position: k + 1 }).eq("id", order[k]);
    if (error) throw error;
  }
}
