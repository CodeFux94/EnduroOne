import type { Metadata } from "next";
import Link from "next/link";
import { getLibrary, getPhases, requireUser } from "@/lib/data";
import { WORKOUT_LABELS, workoutLabel, type ExerciseView } from "@/lib/plan/exercises";
import { PageHeader } from "@/components/page-header";
import { ExerciseEditor } from "@/components/exercise-editor";
import { ActionButton } from "@/components/action-button";
import { clearPhaseExercisesAction, copyStandardToPhaseAction } from "../../kalender/exercise-actions";

export const metadata: Metadata = { title: "Trainings bearbeiten" };

const STANDARD = "standard";

export default async function TrainingsPage({ searchParams }: PageProps<"/einstellungen/trainings">) {
  const sp = await searchParams;
  const { supabase } = await requireUser();
  const [library, phases] = await Promise.all([getLibrary(supabase), getPhases(supabase)]);

  const keys = [...new Set([...Object.keys(WORKOUT_LABELS), ...library.map((e) => e.workout_key)])];
  const w = typeof sp.w === "string" && keys.includes(sp.w) ? sp.w : keys[0];
  const selectable = phases.filter((p) => p.kind !== "race" && p.kind !== "pause");
  const phaseParam = typeof sp.p === "string" ? sp.p : STANDARD;
  const phase = selectable.find((p) => p.id === phaseParam);
  const phaseId = phase?.id ?? null;

  const ofKey = library.filter((e) => e.workout_key === w);
  const hasOwn = (id: string) => ofKey.some((e) => e.phase_id === id);
  const rows: ExerciseView[] = ofKey
    .filter((e) => e.phase_id === phaseId)
    .sort((a, b) => a.position - b.position)
    .map((e) => ({ id: e.id, position: e.position, section: e.section, name: e.name, sets: e.sets, reps: e.reps, weight_kg: null, note: e.note, done: false }));

  const href = (key: string, p: string) => `/einstellungen/trainings?w=${key}&p=${p}`;
  const chip = (active: boolean) =>
    `inline-flex min-h-10 items-center rounded-lg px-3 py-2 text-sm font-medium ring-1 ${
      active ? "bg-signal-500 text-[#0e1310] ring-signal-500" : "bg-loam-900 text-loam-200 ring-loam-800 hover:bg-loam-800"
    }`;

  return (
    <>
      <PageHeader title="Trainings bearbeiten" subtitle={<Link href="/einstellungen" className="text-signal-400">← Einstellungen</Link>} />

      {library.length === 0 ? (
        <div className="card text-sm text-loam-400">
          Noch keine Übungs-Vorlagen vorhanden. Bitte im Supabase SQL Editor <code>supabase/migrations/0007_exercises.sql</code> und danach{" "}
          <code>supabase/seed.sql</code> ausführen.
        </div>
      ) : (
        <>
          <div className="card mb-4 text-sm text-loam-400">
            Hier änderst du die Vorlagen. Sie gelten für alle Einheiten, die du noch nicht selbst angepasst hast. Einzelne Einheiten passt du im
            Kalender oder auf „Heute“ unter „Übungen“ an, dort mit Gewicht und Haken.
          </div>

          <div className="mb-3 flex flex-wrap gap-2" role="tablist" aria-label="Training">
            {keys.map((k) => (
              <Link key={k} href={href(k, STANDARD)} className={chip(k === w)} aria-current={k === w ? "page" : undefined}>
                {workoutLabel(k)}
              </Link>
            ))}
          </div>

          <div className="mb-4 flex flex-wrap gap-2" aria-label="Phase">
            <Link href={href(w, STANDARD)} className={chip(!phase)}>
              Standard
            </Link>
            {selectable.map((p) => (
              <Link key={p.id} href={href(w, p.id)} className={chip(phase?.id === p.id)}>
                {p.name}
                {hasOwn(p.id) && <span className="ml-1.5 text-[10px] opacity-70">eigene</span>}
              </Link>
            ))}
          </div>

          <section className="card">
            <h2 className="font-semibold">
              {workoutLabel(w)} · {phase ? phase.name : "Standard"}
            </h2>
            <p className="mb-3 mt-0.5 text-xs text-loam-500">
              {phase
                ? hasOwn(phase.id)
                  ? "Eigene Übungen für diese Phase."
                  : "Diese Phase nutzt aktuell die Standard-Übungen."
                : "Standard (Phase 2, Kraft + Grundlage). Gilt auch für alle Phasen ohne eigene Übungen."}
            </p>

            {phase && !hasOwn(phase.id) ? (
              <ActionButton
                action={copyStandardToPhaseAction.bind(null, { workoutKey: w, phaseId: phase.id })}
                label="Eigene Übungen für diese Phase anlegen (Kopie vom Standard)"
              />
            ) : (
              <>
                <ExerciseEditor scope={{ kind: "library", workoutKey: w, phaseId }} rows={rows} />
                {phase && (
                  <div className="mt-4">
                    <ActionButton
                      action={clearPhaseExercisesAction.bind(null, { workoutKey: w, phaseId: phase.id })}
                      label="Eigene Übungen dieser Phase löschen"
                      className="btn-ghost text-red-400"
                      confirmText="Eigene Übungen dieser Phase löschen? Die Phase nutzt danach wieder den Standard."
                    />
                  </div>
                )}
              </>
            )}
          </section>
        </>
      )}
    </>
  );
}
