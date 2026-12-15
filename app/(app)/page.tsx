import Link from "next/link";
import {
  addDays, diffDays, endOfWeek, formatDate, formatDayMonth, formatMinutes, formatShort, isoWeekday, isWithin, isoWeekNumber, startOfWeek, todayISO, WEEKDAY_NAMES,
} from "@/lib/dates";
import { getActivities, getDeloads, getExercisesFor, getOverrides, getPhases, getRaces, getSessions, getSettings, requireUser } from "@/lib/data";
import { phaseForDate, phaseWeek } from "@/lib/plan/generate";
import { sessionStatus } from "@/lib/plan/status";
import { PHASE_KIND_LABELS } from "@/lib/plan/types";
import { deltaPct, lastWeeks, previousWeekToDate, type WeekStats } from "@/lib/metrics/weekly";
import { PageHeader } from "@/components/page-header";
import { SessionCard } from "@/components/session-card";
import { ActivityLine } from "@/components/activity-line";
import { StatGrid, StatTile } from "@/components/stat-tile";
import { WeekColumns, type WeekColumn } from "@/components/charts/week-columns";
import { ZoneDistribution } from "@/components/charts/zone-distribution";
import { SeasonTrack } from "@/components/season-track";

const WEEKS = 6;
const nf = (v: number, d = 0) => v.toLocaleString("de-DE", { maximumFractionDigits: d });
const hours = (h: number) => `${nf(h, h < 10 ? 1 : 0)} h`;

export default async function DashboardPage() {
  const { supabase } = await requireUser();
  const today = todayISO();
  const from = addDays(startOfWeek(today), -7 * (WEEKS - 1));
  const to = endOfWeek(today);
  const [phases, races, deloads, overrides, sessions, activities, settings] = await Promise.all([
    getPhases(supabase),
    getRaces(supabase),
    getDeloads(supabase),
    getOverrides(supabase),
    getSessions(supabase, from, to),
    getActivities(supabase, from, to),
    getSettings(supabase),
  ]);
  const overrideKeys = new Set(overrides.map((o) => o.slot_key));

  const weeks = lastWeeks(WEEKS, sessions, activities, today);
  const cur = weeks[WEEKS - 1];
  const prev = previousWeekToDate(sessions, activities, today);
  const phase = phaseForDate(phases, today);
  const nextPhase = phases.find((p) => p.start_date > today);
  const deload = deloads.find((w) => isWithin(today, w.start_date, w.end_date));
  const upcoming = sessions.filter((s) => s.date > today && s.date <= to && !s.cancelled && sessionStatus(s, today) === "planned");

  // Heute: geplante Einheiten des Tages (inkl. erledigter), heute erledigte Einheiten anderer Tage
  // und Strava-Aktivitäten von heute, die keiner Einheit zugeordnet sind.
  const todaySessions = sessions
    .filter((s) => s.date === today || (s.activity?.local_date === today && !s.cancelled))
    .sort((a, b) => (a.start_time ?? "").localeCompare(b.start_time ?? ""));
  const matchedIds = new Set(sessions.map((s) => s.activity_id).filter((x) => x != null));
  const exercises = await getExercisesFor(supabase, [...todaySessions, ...upcoming.slice(0, 3)], phases);
  const todayActivities = activities.filter((a) => a.local_date === today);
  const todayExtras = todayActivities.filter((a) => !matchedIds.has(a.id));
  const todayOpen = todaySessions.filter((s) => !s.cancelled);
  const todayDone = todayOpen.filter((s) => ["done", "shifted"].includes(sessionStatus(s, today))).length;
  const todayMinutes = todayActivities.reduce((sum, a) => sum + a.moving_time_s / 60, 0);
  const sixWeekZones = weeks.reduce<number[]>((acc, w) => acc.map((x, i) => x + w.zoneSeconds[i]), [0, 0, 0, 0, 0]);

  const details = (w: WeekStats): [string, string][] => [
    ["Stunden", hours(w.hours)],
    ["Soll", w.plannedMaxH ? `${nf(w.plannedMinH, 1)}–${nf(w.plannedMaxH, 1)} h` : "–"],
    ["Einheiten", w.planned ? `${w.done}/${w.planned}` : "–"],
    ["Höhenmeter", nf(w.elevation)],
    ["Belastung", nf(w.trimp)],
  ];
  const col = (w: WeekStats, value: number, range: boolean): WeekColumn => ({
    key: w.weekStart,
    label: `KW ${isoWeekNumber(w.weekStart)}`,
    value,
    rangeMin: range && w.plannedMaxH ? w.plannedMinH : undefined,
    rangeMax: range && w.plannedMaxH ? w.plannedMaxH : undefined,
    current: w === cur,
    details: details(w),
  });

  const nextRace = races.find((r) => r.end_date >= today);
  const laterRaces = races.filter((r) => r !== nextRace && r.end_date >= today);
  const nextDays = nextRace ? diffDays(today, nextRace.start_date) : 0;
  const nextRunning = nextRace ? isWithin(today, nextRace.start_date, nextRace.end_date) : false;
  const shortRace = (n: string) => n.replace(/^Enduro One\s+/i, "");
  const nextSession = upcoming[0];

  return (
    <>
      <PageHeader
        title="Heute"
        subtitle={`${WEEKDAY_NAMES[isoWeekday(today) - 1]}, ${formatDayMonth(today)}. · KW ${isoWeekNumber(today)}${
          todayOpen.length > 0 ? ` · ${todayDone} von ${todayOpen.length} erledigt` : ""
        }${todayMinutes > 0 ? ` · ${formatMinutes(todayMinutes)} aktiv` : ""}`}
      />

      {todaySessions.length === 0 && todayExtras.length === 0 ? (
        <div className="rounded-xl bg-loam-900 p-5 ring-1 ring-loam-800">
          <div className="text-xl font-semibold">Ruhetag</div>
          <p className="mt-1 text-sm text-loam-400">
            Heute steht nichts im Plan.
            {nextSession && (
              <>
                {" "}Weiter geht es am <b className="text-loam-100">{formatShort(nextSession.date)}</b> mit „{nextSession.title}“.
              </>
            )}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {todaySessions.map((s) => (
            <div key={s.id}>
              {s.date !== today && <div className="mb-1 text-xs text-loam-500">geplant am {formatShort(s.date)}</div>}
              <SessionCard session={s} status={sessionStatus(s, today)} hasOverride={overrideKeys.has(s.slot_key)} exercises={exercises[s.id]} hero />
            </div>
          ))}
          {todayExtras.map((a) => (
            <div key={a.id} className="rounded-xl border border-dashed border-loam-700 p-3">
              <div className="mb-1 text-xs font-medium text-loam-400">Zusätzliche Aktivität</div>
              <ActivityLine a={a} />
            </div>
          ))}
        </div>
      )}

      {upcoming.length > 0 && (
        <section className="mt-6" aria-labelledby="next-h">
          <h2 id="next-h" className="mb-2 text-sm font-semibold text-loam-300">Als Nächstes</h2>
          <div className="space-y-2">
            {upcoming.slice(0, 3).map((s) => (
              <div key={s.id}>
                <div className="mb-1 text-xs text-loam-500">{formatShort(s.date)}</div>
                <SessionCard session={s} status={sessionStatus(s, today)} hasOverride={overrideKeys.has(s.slot_key)} exercises={exercises[s.id]} compact />
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="card mt-6 p-5" aria-labelledby="season-h">
        <h2 id="season-h" className="sr-only">Saison</h2>
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          {nextRace ? (
            <div>
              <div className="flex items-baseline gap-2">
                <span className="num text-6xl text-yellow-300">{nextRunning ? "Heute" : nextDays}</span>
                {!nextRunning && <span className="text-base text-loam-300">{nextDays === 1 ? "Tag" : "Tage"} bis {shortRace(nextRace.name)}</span>}
                {nextRunning && <span className="text-base text-loam-300">{shortRace(nextRace.name)}</span>}
              </div>
              <div className="mt-1 text-xs text-loam-400">
                {formatDate(nextRace.start_date)} – {formatDate(nextRace.end_date)}
                {nextDays > 6 && ` · noch ${Math.floor(nextDays / 7)} Wochen`}
              </div>
            </div>
          ) : (
            <div className="text-lg font-semibold">Saison abgeschlossen</div>
          )}
          {laterRaces.map((r) => (
            <div key={r.id} className="text-right text-xs text-loam-400">
              danach {shortRace(r.name)}
              <div className="text-loam-200">in {diffDays(today, r.start_date)} Tagen</div>
            </div>
          ))}
        </div>

        <div className="mt-5">
          <SeasonTrack phases={phases} races={races} deloads={deloads} today={today} />
        </div>

        <div className="mt-5 border-t border-loam-800 pt-4">
          {phase ? (
            <>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-sm" style={{ background: phase.color }} />
                <span className="text-lg font-semibold">{phase.name}</span>
                {deload && (
                  <span className="badge bg-sky-950 text-sky-300">
                    Entlastungswoche · {Math.round(deload.volume_factor * 100)} % Umfang
                  </span>
                )}
              </div>
              <div className="mt-1 text-sm text-loam-400">
                {PHASE_KIND_LABELS[phase.kind]} · Woche {phaseWeek(phase, today).week} von {phaseWeek(phase, today).total} · bis{" "}
                {formatDate(phase.end_date)}
              </div>
              {phase.focus && <div className="mt-1 text-sm text-loam-200">Fokus: {phase.focus}</div>}
            </>
          ) : nextPhase ? (
            <div className="text-sm">
              Vorbereitung startet am <b>{formatShort(nextPhase.start_date)}</b> mit „{nextPhase.name}“ (in{" "}
              {diffDays(today, nextPhase.start_date)} Tagen).
            </div>
          ) : (
            <div className="text-sm text-loam-400">Keine aktive Phase.</div>
          )}
        </div>
      </section>

      <div className="mb-2 mt-8 flex items-baseline justify-between">
        <h2 className="text-lg font-semibold">Diese Woche</h2>
        <Link href={`/kalender?ansicht=woche&datum=${today}`} className="text-sm font-medium text-signal-400">
          Woche öffnen
        </Link>
      </div>
      <StatGrid>
        <StatTile
          label="Einheiten Soll/Ist"
          value={`${cur.done}/${cur.planned}`}
          sub={cur.missed ? `${cur.missed} verpasst` : cur.planned ? "nichts verpasst" : "keine geplant"}
        >
          {cur.planned > 0 && (
            <div className="mt-2 h-1.5 rounded-full bg-signal-950" role="meter" aria-valuenow={cur.done} aria-valuemin={0} aria-valuemax={cur.planned} aria-label="Erledigte Einheiten">
              <div className="h-full rounded-full bg-signal-500" style={{ width: `${(cur.done / cur.planned) * 100}%` }} />
            </div>
          )}
        </StatTile>
        <StatTile
          label="Stunden"
          value={nf(cur.hours, 1)}
          unit="h"
          sub={cur.plannedMaxH ? `Soll ${nf(cur.plannedMinH, 1)}–${nf(cur.plannedMaxH, 1)} h` : undefined}
          delta={deltaPct(cur.hours, prev.hours)}
        />
        <StatTile label="Höhenmeter" value={nf(cur.elevation)} unit="hm" delta={deltaPct(cur.elevation, prev.elevation)} />
        <StatTile label="Belastung (TRIMP)" value={nf(cur.trimp)} delta={deltaPct(cur.trimp, prev.trimp)} />
      </StatGrid>
      <p className="mt-1.5 text-[11px] text-loam-500">Veränderung gegenüber der Vorwoche bis zum gleichen Wochentag</p>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <ZoneDistribution title="Zonenverteilung diese Woche" zones={cur.zoneSeconds} bounds={settings} />
        <ZoneDistribution title={`Zonenverteilung letzte ${WEEKS} Wochen`} zones={sixWeekZones} bounds={settings} />
      </div>

      <h2 className="mb-2 mt-8 text-lg font-semibold">Letzte {WEEKS} Wochen</h2>
      <div className="grid gap-3 lg:grid-cols-2">
        <WeekColumns title="Trainingsstunden pro Woche" unit="h" rangeLabel="Soll-Spanne" columns={weeks.map((w) => col(w, w.hours, true))} />
        <WeekColumns title="Belastungstrend (TRIMP pro Woche)" unit="trimp" columns={weeks.map((w) => col(w, w.trimp, false))} />
      </div>
      <p className="mt-2 text-[11px] text-loam-600">
        TRIMP nach Edwards: Minuten je HF-Zone × Faktor 1–5. Ohne Herzfrequenz aus der Dauer geschätzt.
      </p>
    </>
  );
}
