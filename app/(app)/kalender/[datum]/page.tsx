import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  addDays, diffDays, formatDate, formatLong, formatMinutes, formatRange, formatShort, formatTime, isISODate, isoWeekNumber,
  isWithin, todayISO, type ISODate,
} from "@/lib/dates";
import { getActivities, getDeloads, getExercisesFor, getOverrides, getPhases, getRaces, getSessions, requireUser } from "@/lib/data";
import { phaseForDate, phaseWeek } from "@/lib/plan/generate";
import { formatPrescription, groupBySection, type SessionExercises } from "@/lib/plan/exercises";
import { sessionStatus } from "@/lib/plan/status";
import { TYPE_COLORS } from "@/lib/plan/style";
import {
  PHASE_KIND_LABELS, plannedTypeOf, SESSION_TYPE_LABELS, type ActivitySummary, type PlannedSession,
} from "@/lib/plan/types";
import { ActivityLine, sportLabel, ZONE_COLORS, ZONE_TEXT } from "@/components/activity-line";
import { IconChevronLeft, IconChevronRight } from "@/components/icons";
import { SessionCard } from "@/components/session-card";

export const metadata: Metadata = { title: "Tag" };

const nf = (v: number, d = 0) => v.toLocaleString("de-DE", { maximumFractionDigits: d });
const ZONE_NAMES = ["Z1", "Z2", "Z3", "Z4", "Z5"];

export default async function TagPage({ params }: PageProps<"/kalender/[datum]">) {
  const { datum } = await params;
  if (!isISODate(datum)) notFound();
  const date: ISODate = datum;
  const today = todayISO();

  const { supabase } = await requireUser();
  const [phases, races, deloads, overrides, sessions, activities] = await Promise.all([
    getPhases(supabase),
    getRaces(supabase),
    getDeloads(supabase),
    getOverrides(supabase),
    getSessions(supabase, date, date),
    getActivities(supabase, date, date),
  ]);
  const exercises = await getExercisesFor(supabase, sessions, phases);
  const overrideKeys = new Set(overrides.map((o) => o.slot_key));
  const overrideByKey = new Map(overrides.map((o) => [o.slot_key, o]));
  const matchedIds = new Set(sessions.map((s) => s.activity_id).filter((x) => x != null));
  const extras = activities.filter((a) => !matchedIds.has(a.id));

  const phase = phaseForDate(phases, date);
  const race = races.find((r) => isWithin(date, r.start_date, r.end_date));
  const deload = deloads.find((w) => isWithin(date, w.start_date, w.end_date));
  const nextRace = races.filter((r) => r.start_date > date).sort((a, b) => a.start_date.localeCompare(b.start_date))[0];
  const empty = sessions.length === 0 && extras.length === 0;
  const dayLink = (d: ISODate) => `/kalender/${d}`;

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-2">
        <Link href={dayLink(addDays(date, -1))} className="btn-ghost p-2" aria-label="Vorheriger Tag">
          <IconChevronLeft />
        </Link>
        <div className="text-center">
          <h1 className="num text-3xl text-loam-50">{formatLong(date)}</h1>
          <div className="mt-1 text-xs text-loam-400">
            KW {isoWeekNumber(date)}
            {date === today && " · heute"}
            {date !== today && ` · ${diffDays(today, date) > 0 ? `in ${diffDays(today, date)} Tagen` : `vor ${-diffDays(today, date)} Tagen`}`}
          </div>
        </div>
        <Link href={dayLink(addDays(date, 1))} className="btn-ghost p-2" aria-label="Nächster Tag">
          <IconChevronRight />
        </Link>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={`/kalender?ansicht=woche&datum=${date}`} className="btn-secondary min-h-9 px-3 py-1.5 text-sm">
          Woche
        </Link>
        <Link href={`/kalender?ansicht=monat&datum=${date}`} className="btn-secondary min-h-9 px-3 py-1.5 text-sm">
          Monat
        </Link>
        {date !== today && (
          <Link href={dayLink(today)} className="btn-secondary min-h-9 px-3 py-1.5 text-sm">
            Heute
          </Link>
        )}
      </div>

      <section className="card mb-4 space-y-2 text-sm" aria-label="Phase und Umfeld">
        {phase ? (
          <div>
            <div className="flex items-center gap-2 font-semibold">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: phase.color }} aria-hidden />
              {phase.name}
            </div>
            <div className="mt-0.5 text-loam-400">
              {PHASE_KIND_LABELS[phase.kind]} · Woche {phaseWeek(phase, date).week} von {phaseWeek(phase, date).total} ·{" "}
              {formatDate(phase.start_date)} – {formatDate(phase.end_date)}
            </div>
            {phase.focus && <div className="mt-1 text-loam-200">Fokus: {phase.focus}</div>}
          </div>
        ) : (
          <div className="text-loam-400">Keine Phase geplant.</div>
        )}
        {deload && (
          <div className="rounded-lg bg-sky-950/50 px-3 py-1.5 text-sky-200 ring-1 ring-sky-900">
            Entlastungswoche · Umfang {Math.round(deload.volume_factor * 100)} %
          </div>
        )}
        {race && (
          <div className="rounded-lg bg-yellow-950/60 px-3 py-1.5 text-yellow-300">
            Rennen: {race.name}
            {race.location ? ` · ${race.location}` : ""} · Tag {diffDays(race.start_date, date) + 1} von {diffDays(race.start_date, race.end_date) + 1}
          </div>
        )}
        {!race && nextRace && (
          <div className="text-loam-400">
            Nächstes Rennen: {nextRace.name}
            {nextRace.location ? ` (${nextRace.location})` : ""} am {formatShort(nextRace.start_date)} · noch {diffDays(date, nextRace.start_date)} Tage
          </div>
        )}
      </section>

      {empty ? (
        <div className="card text-sm text-loam-400">{phase?.kind === "pause" ? "Pause – keine Einheit geplant." : "Ruhetag – keine Einheit geplant."}</div>
      ) : (
        <div className="space-y-5">
          {sessions.map((s) => (
            <article key={s.id} className="space-y-2" aria-label={s.title}>
              <SessionCard
                session={s}
                status={sessionStatus(s, today)}
                hasOverride={overrideKeys.has(s.slot_key)}
                override={overrideByKey.get(s.slot_key)}
                exercises={exercises[s.id]}
              />
              <SessionDetails session={s} exercises={exercises[s.id]} />
            </article>
          ))}
          {extras.map((a) => (
            <article key={a.id} className="space-y-2" aria-label={a.name}>
              <div className="rounded-xl border border-dashed border-loam-700 p-3">
                <div className="mb-1 text-xs font-medium text-loam-400">Zusätzliche Aktivität</div>
                <ActivityLine a={a} />
              </div>
              <ActivityDetails a={a} />
            </article>
          ))}
        </div>
      )}
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <dt className="shrink-0 text-loam-400">{label}</dt>
      <dd className="min-w-0 text-right text-loam-100">{children}</dd>
    </div>
  );
}

function SessionDetails({ session: s, exercises }: { session: PlannedSession; exercises?: SessionExercises }) {
  const rows = exercises?.rows ?? [];
  const planned = plannedTypeOf(s.slot_key);
  const moved = s.date !== s.original_date;
  const groups = groupBySection(rows);
  const done = rows.filter((e) => e.done).length;
  return (
    <div className="space-y-2">
      <dl className="card divide-y divide-loam-800 py-1">
        <Row label="Art">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: TYPE_COLORS[s.session_type] }} aria-hidden />
            {SESSION_TYPE_LABELS[s.session_type]}
          </span>
        </Row>
        <Row label="Uhrzeit">{s.start_time ? `${formatTime(s.start_time)} Uhr` : "ganztägig"}</Row>
        {s.target_min != null && <Row label="Dauer (Soll)">{formatRange(s.target_min, s.target_max)}</Row>}
        {s.session_type !== "race" && s.volume_factor !== 1 && <Row label="Umfang">{Math.round(Number(s.volume_factor) * 100)} % der Standardwoche</Row>}
        {moved && <Row label="Ursprünglich geplant">{formatLong(s.original_date)}</Row>}
        {s.session_type !== planned && s.session_type !== "race" && <Row label="Geplant war">{SESSION_TYPE_LABELS[planned]}</Row>}
        {s.cancelled && <Row label="Status">abgesagt</Row>}
        {s.note && <Row label="Notiz">{s.note}</Row>}
      </dl>

      {rows.length > 0 && !s.cancelled && (
        <section className="card" aria-label="Übungen">
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="font-semibold">Übungen</h2>
            <span className="text-xs text-loam-400">{done > 0 ? `${done} von ${rows.length} erledigt` : `${rows.length} Übungen`}</span>
          </div>
          <div className="space-y-3">
            {groups.map((g) => (
              <div key={g.section}>
                <div className="mb-1 text-xs font-medium uppercase tracking-wide text-loam-500">{g.section}</div>
                <ul className="divide-y divide-loam-800">
                  {g.rows.map((e) => (
                    <li key={e.id} className="py-1.5 text-sm">
                      <div className={`flex justify-between gap-3 ${e.done ? "text-loam-500 line-through" : "text-loam-100"}`}>
                        <span className="min-w-0">{e.name}</span>
                        <span className="shrink-0 text-loam-300">{formatPrescription(e)}</span>
                      </div>
                      {e.note && <div className="mt-0.5 text-xs text-loam-500">{e.note}</div>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-loam-500">Bearbeiten und Abhaken über „Übungen“ in der Karte oben.</p>
        </section>
      )}

      {s.activity && <ActivityDetails a={s.activity} />}
    </div>
  );
}

function ActivityDetails({ a }: { a: ActivitySummary }) {
  const zones = a.zone_seconds ?? [];
  const total = zones.reduce((x, y) => x + (y ?? 0), 0);
  return (
    <section className="card" aria-label="Aktivität">
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <h2 className="font-semibold">Aktivität</h2>
        <a href={`https://www.strava.com/activities/${a.id}`} target="_blank" rel="noreferrer" className="text-xs font-medium text-signal-400 hover:underline">
          In Strava öffnen ↗
        </a>
      </div>
      <dl className="divide-y divide-loam-800">
        <Row label="Name">{a.name || sportLabel(a.sport_type)}</Row>
        <Row label="Sportart">{sportLabel(a.sport_type)}</Row>
        <Row label="Start">{formatTime(a.start_date_local.slice(11, 16))} Uhr</Row>
        <Row label="Bewegungszeit">{formatMinutes(a.moving_time_s / 60)}</Row>
        {a.distance_m > 100 && <Row label="Distanz">{nf(a.distance_m / 1000, 1)} km</Row>}
        {a.elevation_gain_m >= 1 && <Row label="Höhenmeter">{nf(a.elevation_gain_m)} hm</Row>}
        {a.avg_hr && <Row label="Herzfrequenz">Ø {nf(a.avg_hr)}{a.max_hr ? ` · max ${nf(a.max_hr)}` : ""} bpm</Row>}
        {a.avg_watts && <Row label="Leistung">Ø {nf(a.avg_watts)} W{a.weighted_avg_watts ? ` · NP ${nf(a.weighted_avg_watts)} W` : ""}</Row>}
        {a.trimp != null && <Row label="Belastung (TRIMP)">{nf(a.trimp)}</Row>}
      </dl>
      {total > 0 && (
        <div className="mt-3">
          <div className="mb-1.5 text-xs font-medium text-loam-400">Zeit in Herzfrequenz-Zonen</div>
          <ul className="space-y-1">
            {zones.map((z, i) => (
              <li key={i} className="flex items-center gap-2 text-xs">
                <span className="w-6 shrink-0 text-loam-400">{ZONE_NAMES[i]}</span>
                <span className="h-4 flex-1 overflow-hidden rounded bg-loam-950">
                  <span className="flex h-full items-center rounded px-1.5 text-[10px] font-semibold" style={{ width: `${Math.max((z / total) * 100, z > 0 ? 6 : 0)}%`, background: ZONE_COLORS[i], color: ZONE_TEXT[i] }}>
                    {z > 0 ? `${Math.round((z / total) * 100)} %` : ""}
                  </span>
                </span>
                <span className="w-14 shrink-0 text-right text-loam-300">{formatMinutes(z / 60)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
