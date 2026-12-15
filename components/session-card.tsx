"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import {
  cancelSessionAction,
  changeSessionAction,
  indoorAlternativeAction,
  resetSessionAction,
  type ActionResult,
} from "@/app/(app)/kalender/actions";
import { indoorAlternative, indoorReason } from "@/lib/plan/indoor-alternative";
import { formatDayMonth, formatRange, formatShort, formatTime } from "@/lib/dates";
import {
  EDITABLE_SESSION_TYPES,
  plannedTypeOf,
  SESSION_TYPE_LABELS,
  STATUS_LABELS,
  type PlanOverride,
  type PlannedSession,
  type SessionStatus,
} from "@/lib/plan/types";
import { STATUS_CLASSES, TYPE_COLORS } from "@/lib/plan/style";
import { ActivityLine } from "./activity-line";
import { ExerciseEditor } from "./exercise-editor";
import { formatPrescription, type SessionExercises } from "@/lib/plan/exercises";

interface Props {
  session: PlannedSession;
  status: SessionStatus;
  hasOverride: boolean;
  /** aktuelle manuelle Änderung (für die Vorbelegung des Formulars) */
  override?: PlanOverride;
  compact?: boolean;
  /** Hervorgehoben: große Darstellung für die heutige Einheit */
  hero?: boolean;
  /** Übungen der Einheit (eigene oder aus der Vorlage) */
  exercises?: SessionExercises;
}

export function SessionCard({ session: s, status, hasOverride, override: o, compact, hero, exercises }: Props) {
  const [mode, setMode] = useState<"view" | "change">("view");
  const sheet = useRef<HTMLDialogElement>(null);
  const exerciseSheet = useRef<HTMLDialogElement>(null);
  const [pending, startTransition] = useTransition();
  const [msg, setMsg] = useState<ActionResult>({});
  const [moveState, moveAction, movePending] = useActionState<ActionResult, FormData>(async (prev, fd) => {
    const r = await changeSessionAction(prev, fd);
    if (r.ok) {
      setMode("view");
      sheet.current?.close();
    }
    return r;
  }, {});

  const run = (fn: () => Promise<ActionResult>) => startTransition(async () => setMsg(await fn()));
  // Verschieben/Absagen nur für offene Einheiten; Zurücksetzen immer, wenn manuell geändert
  const editable = s.session_type !== "race" && status !== "done" && status !== "shifted";
  const resettable = s.session_type !== "race" && hasOverride;
  const moved = s.date !== s.original_date;
  const plannedType = plannedTypeOf(s.slot_key);
  const replaced = s.session_type !== "race" && s.session_type !== plannedType;
  // Studio-Alternative für offene Enduro-, Gravel- und Intervall-Einheiten
  const indoor = editable && !s.cancelled ? indoorAlternative(s) : null;

  const hasOptions = !compact && (editable || resettable || indoor);
  const openSheet = () => {
    setMode("view");
    sheet.current?.showModal();
  };
  const closeSheet = () => {
    setMode("view");
    sheet.current?.close();
  };
  // Nach erfolgreicher Aktion schließt sich das Blatt von selbst
  useEffect(() => {
    if (msg.ok) sheet.current?.close();
  }, [msg]);

  // Übungen: für Einheiten mit Übungen, sowie Kraft und Mobility (dort lassen sich eigene anlegen)
  const exerciseRows = exercises?.rows ?? [];
  const showExercises =
    s.session_type !== "race" && !s.cancelled && (exerciseRows.length > 0 || s.session_type === "strength" || s.session_type === "mobility");
  const doneCount = exerciseRows.filter((e) => e.done).length;

  const color = TYPE_COLORS[s.session_type];
  const time = s.start_time ? formatTime(s.start_time) : null;

  return (
    <div className={`relative overflow-hidden rounded-xl bg-loam-900 ring-1 ring-loam-800 ${s.cancelled ? "opacity-60" : ""}`}>
      <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: color }} aria-hidden />
      <div className={`flex items-start gap-3 ${hero ? "p-5 pl-6" : "p-3 pl-5"}`}>
        {time && (
          <div className="shrink-0 text-right">
            <div className={`num text-loam-50 ${hero ? "text-5xl" : "text-2xl"}`}>{time}</div>
            {hero && <div className="mt-1 text-xs text-loam-400">Uhr</div>}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className={`font-semibold leading-tight ${hero ? "text-xl" : ""} ${s.cancelled ? "line-through" : ""}`}>{s.title}</div>
            <span className={`badge shrink-0 ${STATUS_CLASSES[status]}`}>{STATUS_LABELS[status]}</span>
          </div>
          <div className="mt-1 text-sm text-loam-400">
            {!time && "ganztägig"}
            {s.target_min != null && `${time ? "" : " · "}${formatRange(s.target_min, s.target_max)}`}
            {moved && ` · verschoben vom ${formatDayMonth(s.original_date)}`}
          </div>
          {replaced && <div className="mt-0.5 text-xs text-sky-300">statt {SESSION_TYPE_LABELS[plannedType]}</div>}
          {s.note && !compact && <div className="mt-1 text-sm text-loam-500">{s.note}</div>}
          {showExercises && hero && exerciseRows.length > 0 && (
            <ul className="mt-3 space-y-1 text-sm">
              {exerciseRows.slice(0, 6).map((e) => (
                <li key={e.id} className={`flex justify-between gap-3 ${e.done ? "text-loam-500 line-through" : "text-loam-200"}`}>
                  <span className="min-w-0 truncate">{e.name}</span>
                  <span className="shrink-0 text-loam-400">{formatPrescription(e)}</span>
                </li>
              ))}
              {exerciseRows.length > 6 && <li className="text-xs text-loam-500">+ {exerciseRows.length - 6} weitere</li>}
            </ul>
          )}
          {showExercises && (
            <button
              className="btn-secondary mt-3 min-h-9 px-3 py-1.5 text-sm"
              onClick={() => exerciseSheet.current?.showModal()}
            >
              {exerciseRows.length > 0
                ? `Übungen · ${doneCount > 0 ? `${doneCount}/` : ""}${exerciseRows.length}`
                : "Übungen anlegen"}
            </button>
          )}
          {s.activity && (
            <div className="mt-3 rounded-lg bg-loam-950/70 p-2.5">
              {status === "shifted" && (
                <div className="mb-0.5 text-[11px] text-sky-300">erledigt am {formatShort(s.activity.local_date)}</div>
              )}
              <ActivityLine a={s.activity} showName={!compact} />
            </div>
          )}
          {hasOptions && (
            <button className="btn-ghost -ml-3 mt-2 min-h-9 px-3 py-1.5 text-sm" onClick={openSheet} disabled={pending}>
              {indoor && !s.cancelled ? "Optionen" : "Ändern"}
            </button>
          )}
          {msg.error && <p className="mt-2 text-xs text-red-400">{msg.error}</p>}
        </div>
      </div>

      {hasOptions && (
        <dialog
          ref={sheet}
          onClose={() => setMode("view")}
          onClick={(e) => e.target === sheet.current && closeSheet()}
          className="m-0 mt-auto max-h-[88dvh] w-full max-w-none overflow-y-auto rounded-t-2xl bg-loam-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-loam-100 backdrop:bg-black/60 md:m-auto md:max-w-md md:rounded-2xl"
        >
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <div className="text-lg font-semibold leading-tight">{s.title}</div>
              <div className="mt-0.5 text-sm text-loam-400">{formatShort(s.date)}{time && ` · ${time} Uhr`}</div>
            </div>
            <button className="btn-ghost -mr-2 -mt-1 px-3 py-1.5" onClick={closeSheet} aria-label="Schließen">
              Schließen
            </button>
          </div>

          {mode === "view" && (
            <div className="space-y-3">
              {editable && !s.cancelled && (
                <div className="grid grid-cols-2 gap-2">
                  <button className="btn-secondary" onClick={() => setMode("change")} disabled={pending}>
                    Verschieben oder ändern
                  </button>
                  <button
                    className="btn-secondary"
                    disabled={pending}
                    onClick={() => {
                      if (confirm(`„${s.title}“ am ${formatShort(s.date)} absagen?`)) run(() => cancelSessionAction(s.slot_key));
                    }}
                  >
                    Absagen
                  </button>
                </div>
              )}
              {resettable && (
                <button className="btn-ghost w-full" disabled={pending} onClick={() => run(() => resetSessionAction(s.slot_key))}>
                  {s.cancelled ? "Wieder einplanen" : "Auf den Plan zurücksetzen"}
                </button>
              )}
              {indoor && (
                <div className="rounded-xl bg-loam-950 p-3 ring-1 ring-loam-800">
                  <div className="font-medium text-sky-300">Studio-Alternative</div>
                  <div className="mt-1 text-sm text-loam-400">
                    {formatRange(indoor.min, indoor.max)} · {indoorReason(s.session_type)}
                  </div>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-loam-200">
                    {indoor.steps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ul>
                  <button
                    className="btn-primary mt-3 w-full"
                    disabled={pending}
                    onClick={() => run(() => indoorAlternativeAction(s.slot_key))}
                  >
                    Studio-Alternative übernehmen
                  </button>
                </div>
              )}
            </div>
          )}

          {mode === "change" && (
            <form action={moveAction} className="grid grid-cols-2 gap-3">
              <input type="hidden" name="slot_key" value={s.slot_key} />
              <label className="col-span-2">
                <span className="label">Training</span>
                <select name="session_type" defaultValue={s.session_type} className="input">
                  {EDITABLE_SESSION_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {SESSION_TYPE_LABELS[t]}
                      {t === plannedType ? " (geplant)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="col-span-1">
                <span className="label">Datum</span>
                <input type="date" name="new_date" defaultValue={s.date} required className="input" />
              </label>
              <label className="col-span-1">
                <span className="label">Uhrzeit</span>
                <input type="time" name="new_time" defaultValue={formatTime(s.start_time)} className="input" />
              </label>
              <label className="col-span-2">
                <span className="label">Titel (optional)</span>
                <input
                  name="title"
                  defaultValue={o?.new_title ?? ""}
                  maxLength={80}
                  className="input"
                  placeholder="z. B. Laufband 45 min, Dehnen & Faszienrolle"
                />
              </label>
              <label className="col-span-1">
                <span className="label">Dauer von (min)</span>
                <input
                  type="number"
                  name="duration_min"
                  min={5}
                  max={600}
                  inputMode="numeric"
                  defaultValue={o?.new_duration_min ?? ""}
                  placeholder={s.target_min != null ? String(s.target_min) : ""}
                  className="input"
                />
              </label>
              <label className="col-span-1">
                <span className="label">bis (min)</span>
                <input
                  type="number"
                  name="duration_max"
                  min={5}
                  max={600}
                  inputMode="numeric"
                  defaultValue={o?.new_duration_max ?? ""}
                  placeholder={s.target_max != null ? String(s.target_max) : ""}
                  className="input"
                />
              </label>
              <label className="col-span-2">
                <span className="label">Grund oder Notiz (optional)</span>
                <input name="note" defaultValue={o?.note ?? ""} maxLength={300} className="input" placeholder="z. B. Regen, wenig Zeit" />
              </label>
              <div className="col-span-2 flex gap-2">
                <button className="btn-primary flex-1" disabled={movePending}>
                  {movePending ? "Speichere …" : "Speichern"}
                </button>
                <button type="button" className="btn-ghost" onClick={() => setMode("view")}>
                  Zurück
                </button>
              </div>
              {moveState.error && <p className="col-span-2 text-sm text-red-400">{moveState.error}</p>}
            </form>
          )}
          {msg.error && <p className="mt-3 text-sm text-red-400">{msg.error}</p>}
        </dialog>
      )}

      {showExercises && (
        <dialog
          ref={exerciseSheet}
          onClick={(e) => e.target === exerciseSheet.current && exerciseSheet.current?.close()}
          className="m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-2xl bg-loam-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-loam-100 backdrop:bg-black/60 md:m-auto md:max-w-lg md:rounded-2xl"
        >
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <div className="text-lg font-semibold leading-tight">{s.title}</div>
              <div className="mt-0.5 text-sm text-loam-400">
                {formatShort(s.date)}
                {time && ` · ${time} Uhr`} · Übungen
              </div>
            </div>
            <button className="btn-ghost -mr-2 -mt-1 px-3 py-1.5" onClick={() => exerciseSheet.current?.close()} aria-label="Schließen">
              Schließen
            </button>
          </div>
          <ExerciseEditor scope={{ kind: "session", sessionId: s.id }} rows={exerciseRows} customized={exercises?.customized ?? false} />
        </dialog>
      )}
    </div>
  );
}
