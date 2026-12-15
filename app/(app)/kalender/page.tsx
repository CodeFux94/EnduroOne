import type { Metadata } from "next";
import Link from "next/link";
import {
  addDays, addMonths, eachDay, endOfMonth, endOfWeek, formatDayMonth, formatLong, formatMonth, isISODate,
  isWithin, isoWeekNumber, startOfMonth, startOfWeek, todayISO, WEEKDAY_SHORT, type ISODate,
} from "@/lib/dates";
import { countSessions, getActivities, getDeloads, getExercisesFor, getOverrides, getPhases, getRaces, getSessions, getSettings, requireUser } from "@/lib/data";
import { phaseForDate } from "@/lib/plan/generate";
import type { SessionExercises } from "@/lib/plan/exercises";
import { sessionStatus } from "@/lib/plan/status";
import { TYPE_COLORS } from "@/lib/plan/style";
import { SESSION_TYPE_LABELS, SESSION_TYPES, type ActivitySummary, type DeloadWeek, type Phase, type PlannedSession, type PlanOverride, type Race } from "@/lib/plan/types";
import { ActivityLine } from "@/components/activity-line";
import { PageHeader } from "@/components/page-header";
import { SessionCard } from "@/components/session-card";
import { GeneratePlanButton } from "@/components/generate-plan-button";
import { IconChevronLeft, IconChevronRight } from "@/components/icons";
import { IcsHint } from "./ics-hint";

export const metadata: Metadata = { title: "Kalender" };

type View = "monat" | "woche";

export default async function KalenderPage({ searchParams }: PageProps<"/kalender">) {
  const sp = await searchParams;
  const view: View = sp.ansicht === "woche" ? "woche" : "monat";
  const today = todayISO();
  const anchor: ISODate = typeof sp.datum === "string" && isISODate(sp.datum) ? sp.datum : today;

  const { supabase } = await requireUser();
  const [phases, races, deloads, overrides, total, settings] = await Promise.all([
    getPhases(supabase),
    getRaces(supabase),
    getDeloads(supabase),
    getOverrides(supabase),
    countSessions(supabase),
    getSettings(supabase),
  ]);
  const overrideKeys = new Set(overrides.map((o) => o.slot_key));
  const overrideByKey = new Map(overrides.map((o) => [o.slot_key, o]));

  const range =
    view === "monat"
      ? { from: startOfWeek(startOfMonth(anchor)), to: endOfWeek(endOfMonth(anchor)) }
      : { from: startOfWeek(anchor), to: endOfWeek(anchor) };
  const [sessions, activities] = await Promise.all([
    getSessions(supabase, range.from, range.to),
    getActivities(supabase, range.from, range.to),
  ]);
  const exercises = view === "woche" ? await getExercisesFor(supabase, sessions, phases) : {};
  // Aktivitäten, die keiner Einheit zugeordnet sind
  const matchedIds = new Set(sessions.map((s) => s.activity_id).filter((x) => x != null));
  const extras = activities.filter((a) => !matchedIds.has(a.id));

  const href = (v: View, d: ISODate) => `/kalender?ansicht=${v}&datum=${d}`;
  const prev = view === "monat" ? addMonths(anchor, -1) : addDays(anchor, -7);
  const next = view === "monat" ? addMonths(anchor, 1) : addDays(anchor, 7);
  const title = view === "monat" ? formatMonth(anchor) : `KW ${isoWeekNumber(anchor)}`;
  const subtitle =
    view === "woche" ? `${formatDayMonth(range.from)} – ${formatDayMonth(range.to)}` : undefined;

  return (
    <>
      <PageHeader
        title="Kalender"
        action={
          <div className="flex items-center gap-2">
            {anchor !== today && (
              <Link href={href(view, today)} className="btn-secondary min-h-9 px-3 py-1.5 text-sm">
                Heute
              </Link>
            )}
            <div className="flex rounded-lg bg-loam-900 p-0.5 text-sm ring-1 ring-loam-800" role="group" aria-label="Ansicht">
              {(["monat", "woche"] as const).map((v) => (
                <Link
                  key={v}
                  href={href(v, anchor)}
                  aria-current={view === v ? "true" : undefined}
                  className={`rounded-md px-3 py-1.5 ${view === v ? "bg-loam-700 font-semibold text-loam-50" : "text-loam-400"}`}
                >
                  {v === "monat" ? "Monat" : "Woche"}
                </Link>
              ))}
            </div>
          </div>
        }
      />

      {total === 0 && (
        <div className="card mb-4 bg-signal-950/40 ring-signal-600/40">
          <p className="mb-3 text-sm">
            Es sind noch keine Einheiten angelegt. Erzeuge den Plan einmalig aus Phasen und Standardwoche.
          </p>
          <GeneratePlanButton />
        </div>
      )}

      <div className="mb-4 flex items-center justify-between">
        <Link href={href(view, prev)} className="btn-ghost p-2" aria-label="Zurück">
          <IconChevronLeft />
        </Link>
        <div className="text-center">
          <div className="num text-3xl capitalize text-loam-50">{title}</div>
          {subtitle && <div className="mt-1 text-xs text-loam-400">{subtitle}</div>}
        </div>
        <Link href={href(view, next)} className="btn-ghost p-2" aria-label="Weiter">
          <IconChevronRight />
        </Link>
      </div>

      {view === "monat" ? (
        <MonthGrid anchor={anchor} from={range.from} to={range.to} today={today} sessions={sessions} extras={extras} phases={phases} races={races} />
      ) : (
        <WeekList
          exercises={exercises}
          from={range.from}
          today={today}
          sessions={sessions}
          phases={phases}
          races={races}
          deloads={deloads}
          overrideKeys={overrideKeys}
          overrideByKey={overrideByKey}
          extras={extras}
        />
      )}

      <Legend phases={phases.filter((p) => p.end_date >= range.from && p.start_date <= range.to)} />
      <IcsHint token={settings.ics_token} />
    </>
  );
}

function MonthGrid(props: {
  anchor: ISODate; from: ISODate; to: ISODate; today: ISODate;
  sessions: PlannedSession[]; extras: ActivitySummary[]; phases: Phase[]; races: Race[];
}) {
  const { anchor, from, to, today, sessions, extras, phases, races } = props;
  const month = anchor.slice(0, 7);
  const days = eachDay(from, to);
  return (
    <div className="card p-2">
      <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-medium text-loam-500">
        {WEEKDAY_SHORT.map((d) => <div key={d}>{d}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {days.map((d) => {
          const phase = phaseForDate(phases, d);
          const race = races.find((r) => isWithin(d, r.start_date, r.end_date));
          const daySessions = sessions.filter((s) => s.date === d);
          const inMonth = d.slice(0, 7) === month;
          return (
            <Link
              key={d}
              href={`/kalender/${d}`}
              className={`relative flex aspect-square min-h-12 flex-col rounded-lg p-1 text-left sm:aspect-[4/3] ${
                inMonth ? "" : "opacity-35"
              } ${race ? "ring-2 ring-yellow-400" : ""}`}
              style={{ background: phase ? `${phase.color}1f` : "transparent" }}
            >
              {phase && <span className="absolute inset-x-1 top-0 h-0.5 rounded" style={{ background: phase.color }} />}
              <span
                className={`text-xs font-semibold ${
                  d === today ? "flex h-5 w-5 items-center justify-center rounded-full bg-signal-500 text-[#0e1310]" : ""
                }`}
              >
                {Number(d.slice(8))}
              </span>
              {race && <span className="truncate text-[10px] font-bold text-yellow-300">Rennen</span>}
              <div className="mt-auto flex flex-wrap gap-0.5">
                {daySessions
                  .filter((s) => s.session_type !== "race")
                  .map((s) => {
                    const st = sessionStatus(s, today);
                    const filled = st === "done" || st === "shifted";
                    const color = TYPE_COLORS[s.session_type];
                    return (
                      <span
                        key={s.id}
                        title={s.title}
                        className={`h-2.5 w-2.5 rounded-full ${st === "cancelled" ? "opacity-30" : ""}`}
                        style={
                          filled
                            ? { background: color }
                            : { boxShadow: `inset 0 0 0 2px ${color}${st === "missed" ? ", 0 0 0 1.5px #ef4444" : ""}` }
                        }
                      >
                        {filled && <span className="sr-only">erledigt</span>}
                      </span>
                    );
                  })}
                {extras
                  .filter((a) => a.local_date === d)
                  .map((a) => (
                    <span key={a.id} title={`Zusätzlich: ${a.name}`} className="h-2.5 w-2.5 rotate-45 bg-loam-400" />
                  ))}
              </div>
            </Link>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap justify-center gap-x-3 gap-y-1 text-[11px] text-loam-400">
        {SESSION_TYPES.filter((t) => t !== "race").map((t) => (
          <span key={t} className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full" style={{ background: TYPE_COLORS[t] }} />
            {SESSION_TYPE_LABELS[t]}
          </span>
        ))}
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-full bg-loam-300" />
          gefüllt = erledigt, hohl = offen
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rotate-45 bg-loam-400" />
          zusätzlich
        </span>
      </div>
    </div>
  );
}

function WeekList(props: {
  from: ISODate; today: ISODate; sessions: PlannedSession[]; phases: Phase[]; races: Race[];
  deloads: DeloadWeek[]; overrideKeys: Set<string>; overrideByKey: Map<string, PlanOverride>; extras: ActivitySummary[];
  exercises: Record<string, SessionExercises>;
}) {
  const { from, today, sessions, phases, races, deloads, overrideKeys, overrideByKey, extras, exercises } = props;
  const deload = deloads.find((w) => isWithin(addDays(from, 3), w.start_date, w.end_date));
  return (
    <div className="space-y-1">
      {deload && (
        <div className="mb-2 rounded-xl bg-sky-950/50 px-3 py-2 text-sm text-sky-200 ring-1 ring-sky-900">
          Entlastungswoche – Umfang {Math.round(deload.volume_factor * 100)} %
        </div>
      )}
      {eachDay(from, addDays(from, 6)).map((d, i) => {
        const phase = phaseForDate(phases, d);
        const race = races.find((r) => isWithin(d, r.start_date, r.end_date));
        const daySessions = sessions.filter((s) => s.date === d);
        const dayExtras = extras.filter((a) => a.local_date === d);
        const isToday = d === today;
        const empty = daySessions.length === 0 && dayExtras.length === 0;
        return (
          <section
            key={d}
            aria-label={formatLong(d)}
            className={`grid grid-cols-[3.25rem_1fr] gap-3 rounded-xl p-2 ${isToday ? "bg-loam-900 ring-1 ring-signal-500/60" : ""}`}
          >
            <Link href={`/kalender/${d}`} className="rounded-lg pt-1 text-center hover:bg-loam-800/60" aria-label={`Tag öffnen: ${formatLong(d)}`}>
              <div className={`text-xs font-medium ${isToday ? "text-signal-400" : "text-loam-400"}`}>{WEEKDAY_SHORT[i]}</div>
              <div className={`num text-4xl ${isToday ? "text-signal-400" : "text-loam-100"}`}>{Number(d.slice(8))}</div>
            </Link>
            <div className="min-w-0 space-y-2 py-1">
              {race && (
                <div className="inline-block rounded-md bg-yellow-950/60 px-2 py-0.5 text-xs font-semibold text-yellow-300">
                  Rennen{phase?.name ? ` · ${phase.name}` : ""}
                </div>
              )}
              {empty ? (
                <p className="pt-1.5 text-sm text-loam-500">{phase?.kind === "pause" ? "Pause" : "Ruhetag"}</p>
              ) : (
                <>
                  {daySessions.map((s) => (
                    <SessionCard key={s.id} session={s} status={sessionStatus(s, today)} hasOverride={overrideKeys.has(s.slot_key)} override={overrideByKey.get(s.slot_key)} exercises={exercises[s.id]} />
                  ))}
                  {dayExtras.map((a) => (
                    <div key={a.id} className="rounded-xl border border-dashed border-loam-700 p-3">
                      <div className="mb-1 text-xs font-medium text-loam-400">Zusätzliche Aktivität</div>
                      <ActivityLine a={a} />
                    </div>
                  ))}
                </>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Legend({ phases }: { phases: Phase[] }) {
  if (phases.length === 0) return null;
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      {phases.map((p) => (
        <span key={p.id} className="badge gap-1.5 text-loam-200" style={{ background: `${p.color}26` }}>
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} aria-hidden />
          {p.name}
        </span>
      ))}
    </div>
  );
}
