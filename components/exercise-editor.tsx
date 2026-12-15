"use client";

import { useId, useState, useTransition } from "react";
import {
  addLibraryExerciseAction,
  addSessionExerciseAction,
  deleteLibraryExerciseAction,
  deleteSessionExerciseAction,
  moveLibraryExerciseAction,
  moveSessionExerciseAction,
  resetSessionExercisesAction,
  saveLibraryExerciseAction,
  saveSessionExerciseAction,
  toggleSessionExerciseDoneAction,
  type ActionResult,
  type ExerciseValues,
} from "@/app/(app)/kalender/exercise-actions";
import { DEFAULT_SECTION, formatPrescription, groupBySection, type ExerciseView } from "@/lib/plan/exercises";

/** Wo die Übungen liegen: in einer Einheit (mit Gewicht und Haken) oder in der Vorlage. */
export type EditorScope =
  | { kind: "session"; sessionId: string }
  | { kind: "library"; workoutKey: string; phaseId: string | null };

interface Props {
  scope: EditorScope;
  rows: ExerciseView[];
  /** nur Einheit: true = eigene Übungen der Einheit, false = noch aus der Vorlage */
  customized?: boolean;
}

/** Eingaben des Formulars → Werte für die Server Action (oder Fehlertext). */
function readForm(fd: FormData, withWeight: boolean): ExerciseValues | string {
  const text = (k: string) => String(fd.get(k) ?? "").trim();
  const num = (k: string, label: string): number | null | string => {
    const raw = text(k).replace(",", ".");
    if (raw === "") return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : `${label}: bitte eine Zahl eingeben.`;
  };
  const sets = num("sets", "Sätze");
  const weight = withWeight ? num("weight_kg", "Gewicht") : null;
  if (typeof sets === "string") return sets;
  if (typeof weight === "string") return weight;
  return { name: text("name"), section: text("section"), sets, reps: text("reps"), weight_kg: weight, note: text("note") };
}

export function ExerciseEditor({ scope, rows, customized = false }: Props) {
  const isSession = scope.kind === "session";
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const sectionListId = useId();
  const sections = [...new Set(rows.map((r) => r.section))];

  const run = (fn: () => Promise<ActionResult>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      if (r.error) {
        setError(r.error);
        return;
      }
      setError(null);
      after?.();
    });

  const save = (id: string, values: ExerciseValues) =>
    run(
      () =>
        isSession
          ? saveSessionExerciseAction({ sessionId: scope.sessionId, id, values })
          : saveLibraryExerciseAction({ workoutKey: scope.workoutKey, phaseId: scope.phaseId, id, values }),
      () => setEditing(null),
    );
  const add = (values: ExerciseValues) =>
    run(
      () =>
        isSession
          ? addSessionExerciseAction({ sessionId: scope.sessionId, values })
          : addLibraryExerciseAction({ workoutKey: scope.workoutKey, phaseId: scope.phaseId, values }),
      () => setAdding(false),
    );
  const remove = (id: string) =>
    run(
      () =>
        isSession ? deleteSessionExerciseAction({ sessionId: scope.sessionId, id }) : deleteLibraryExerciseAction({ id }),
      () => setEditing(null),
    );
  const move = (id: string, dir: "up" | "down") =>
    run(() =>
      isSession
        ? moveSessionExerciseAction({ sessionId: scope.sessionId, id, dir })
        : moveLibraryExerciseAction({ workoutKey: scope.workoutKey, phaseId: scope.phaseId, id, dir }),
    );
  const toggle = (id: string, done: boolean) => {
    if (isSession) run(() => toggleSessionExerciseDoneAction({ sessionId: scope.sessionId, id, done }));
  };

  const flat = rows.map((r) => r.id);

  return (
    <div className="space-y-4">
      <datalist id={sectionListId}>
        {sections.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>

      {rows.length === 0 && <p className="text-sm text-loam-400">Noch keine Übungen. Füge unten die erste hinzu.</p>}

      {groupBySection(rows).map((g) => (
        <section key={g.section}>
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-loam-500">{g.section}</h3>
          <ul className="space-y-2">
            {g.rows.map((e) => {
              const idx = flat.indexOf(e.id);
              const rx = formatPrescription(e);
              return (
                <li key={e.id} className="rounded-lg bg-loam-950 p-3 ring-1 ring-loam-800">
                  <div className="flex items-start gap-3">
                    {isSession && (
                      <input
                        type="checkbox"
                        checked={e.done}
                        disabled={pending}
                        onChange={(ev) => toggle(e.id, ev.target.checked)}
                        className="mt-0.5 size-5 shrink-0 accent-signal-500"
                        aria-label={`${e.name} erledigt`}
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className={`font-medium leading-snug ${e.done ? "text-loam-500 line-through" : ""}`}>{e.name}</div>
                      {rx && <div className="mt-0.5 text-sm font-semibold text-signal-300">{rx}</div>}
                      {e.note && <div className="mt-0.5 text-xs text-loam-400">{e.note}</div>}
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        className="btn-ghost min-h-9 px-2.5 py-1 text-base"
                        disabled={pending || idx <= 0}
                        onClick={() => move(e.id, "up")}
                        aria-label={`${e.name} nach oben`}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="btn-ghost min-h-9 px-2.5 py-1 text-base"
                        disabled={pending || idx === flat.length - 1}
                        onClick={() => move(e.id, "down")}
                        aria-label={`${e.name} nach unten`}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="btn-ghost min-h-9 px-3 py-1 text-sm"
                        disabled={pending}
                        onClick={() => setEditing(editing === e.id ? null : e.id)}
                        aria-expanded={editing === e.id}
                      >
                        {editing === e.id ? "Zu" : "Ändern"}
                      </button>
                    </div>
                  </div>
                  {editing === e.id && (
                    <ExerciseForm
                      key={e.id}
                      initial={e}
                      withWeight={isSession}
                      sectionListId={sectionListId}
                      pending={pending}
                      submitLabel="Speichern"
                      onSubmit={(v) => save(e.id, v)}
                      onCancel={() => setEditing(null)}
                      onDelete={() => {
                        if (confirm(`„${e.name}“ löschen?`)) remove(e.id);
                      }}
                      onError={setError}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {adding ? (
        <div className="rounded-lg border border-dashed border-loam-700 p-3">
          <div className="mb-2 text-sm font-medium">Neue Übung</div>
          <ExerciseForm
            initial={{ section: rows[rows.length - 1]?.section ?? DEFAULT_SECTION }}
            withWeight={isSession}
            sectionListId={sectionListId}
            pending={pending}
            submitLabel="Hinzufügen"
            onSubmit={add}
            onCancel={() => setAdding(false)}
            onError={setError}
          />
        </div>
      ) : (
        <button type="button" className="btn-secondary w-full" disabled={pending} onClick={() => setAdding(true)}>
          + Übung hinzufügen
        </button>
      )}

      {isSession && (
        <p className="text-xs text-loam-500">
          {customized
            ? "Eigene Übungen dieser Einheit. Änderungen gelten nur hier."
            : "Aus der Vorlage. Sobald du etwas änderst, wird die Einheit angepasst; die Vorlage bleibt unberührt."}
        </p>
      )}
      {isSession && customized && (
        <button
          type="button"
          className="btn-ghost w-full text-sm"
          disabled={pending}
          onClick={() => {
            if (confirm("Alle Änderungen, Gewichte und Haken dieser Einheit verwerfen und die Vorlage wieder anzeigen?"))
              run(() => resetSessionExercisesAction(scope.sessionId));
          }}
        >
          Auf die Vorlage zurücksetzen
        </button>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}

function ExerciseForm({
  initial,
  withWeight,
  sectionListId,
  pending,
  submitLabel,
  onSubmit,
  onCancel,
  onDelete,
  onError,
}: {
  initial: Partial<ExerciseView>;
  withWeight: boolean;
  sectionListId: string;
  pending: boolean;
  submitLabel: string;
  onSubmit: (v: ExerciseValues) => void;
  onCancel: () => void;
  onDelete?: () => void;
  onError: (msg: string | null) => void;
}) {
  return (
    <form
      className="mt-3 grid grid-cols-6 gap-2"
      onSubmit={(ev) => {
        ev.preventDefault();
        const v = readForm(new FormData(ev.currentTarget), withWeight);
        if (typeof v === "string") onError(v);
        else {
          onError(null);
          onSubmit(v);
        }
      }}
    >
      <label className="col-span-6">
        <span className="label">Übung</span>
        <input name="name" defaultValue={initial.name ?? ""} required maxLength={80} className="input" placeholder="z. B. Kreuzheben" />
      </label>
      <label className="col-span-2">
        <span className="label">Sätze</span>
        <input name="sets" type="number" inputMode="numeric" min={1} max={20} defaultValue={initial.sets ?? ""} className="input px-2" />
      </label>
      <label className={withWeight ? "col-span-2" : "col-span-4"}>
        <span className="label">Wiederholungen / Zeit</span>
        <input name="reps" defaultValue={initial.reps ?? ""} maxLength={40} className="input px-2" placeholder="z. B. 4–6 oder 30 s" />
      </label>
      {withWeight && (
        <label className="col-span-2">
          <span className="label">Gewicht (kg)</span>
          <input
            name="weight_kg"
            inputMode="decimal"
            defaultValue={initial.weight_kg != null ? String(initial.weight_kg).replace(".", ",") : ""}
            className="input px-2"
            placeholder="z. B. 60"
          />
        </label>
      )}
      <label className="col-span-6">
        <span className="label">Abschnitt</span>
        <input name="section" list={sectionListId} defaultValue={initial.section ?? DEFAULT_SECTION} maxLength={40} className="input" />
      </label>
      <label className="col-span-6">
        <span className="label">Notiz (optional)</span>
        <input name="note" defaultValue={initial.note ?? ""} maxLength={300} className="input" placeholder="z. B. 1–3 Wiederholungen in Reserve" />
      </label>
      <div className="col-span-6 flex flex-wrap gap-2">
        <button className="btn-primary flex-1" disabled={pending}>
          {pending ? "Speichere …" : submitLabel}
        </button>
        <button type="button" className="btn-ghost" onClick={onCancel} disabled={pending}>
          Abbrechen
        </button>
        {onDelete && (
          <button type="button" className="btn-ghost text-red-400" onClick={onDelete} disabled={pending}>
            Löschen
          </button>
        )}
      </div>
    </form>
  );
}
