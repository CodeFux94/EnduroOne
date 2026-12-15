-- Enduro One 2027 – Übungen (Sätze, Wiederholungen, Gewicht, Notiz) + neue Standardwoche ab 4.1.2027
-- Ausführen im Supabase Dashboard → SQL Editor (nach 0006_push.sql), danach supabase/seed.sql.
-- Kann gefahrlos mehrfach ausgeführt werden. Vergangene Wochen bleiben unverändert.
--
-- Neu:
--  * workout_key an Standardwoche und Einheiten: verweist auf die Übungs-Vorlage (z. B. kraft-a)
--  * workout_exercises: Übungs-Vorlagen (je Training, optional je Phase)
--  * session_exercises: Übungen einer einzelnen Einheit (bearbeitbar, mit Gewicht und Haken)

alter table public.week_template add column if not exists workout_key text;
alter table public.planned_sessions add column if not exists workout_key text;

-- ---------------------------------------------------------------------------
-- Übungs-Vorlagen
-- phase_id leer = Standard (gilt für alle Phasen ohne eigene Übungen)
-- ---------------------------------------------------------------------------
create table if not exists public.workout_exercises (
  id           uuid primary key default gen_random_uuid(),
  workout_key  text not null,
  phase_id     uuid references public.phases(id) on delete cascade,
  position     integer not null default 0,
  section      text not null default 'Hauptteil',
  name         text not null check (char_length(name) between 1 and 80),
  sets         integer check (sets is null or sets between 1 and 20),
  reps         text check (reps is null or char_length(reps) <= 40),
  note         text check (note is null or char_length(note) <= 300),
  created_at   timestamptz not null default now()
);
create index if not exists workout_exercises_key_idx on public.workout_exercises (workout_key, phase_id, position);

-- ---------------------------------------------------------------------------
-- Übungen einer Einheit (entsteht beim ersten Ändern aus der Vorlage)
-- ---------------------------------------------------------------------------
create table if not exists public.session_exercises (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references public.planned_sessions(id) on delete cascade,
  source_id   uuid,
  position    integer not null default 0,
  section     text not null default 'Hauptteil',
  name        text not null check (char_length(name) between 1 and 80),
  sets        integer check (sets is null or sets between 1 and 20),
  reps        text check (reps is null or char_length(reps) <= 40),
  weight_kg   numeric(6,2) check (weight_kg is null or weight_kg between 0 and 1000),
  note        text check (note is null or char_length(note) <= 300),
  done        boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists session_exercises_session_idx on public.session_exercises (session_id, position);

do $$
declare t text;
begin
  foreach t in array array['workout_exercises','session_exercises']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists owner_all on public.%I', t);
    execute format('create policy owner_all on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Standardwoche: Phase 1 (bis 3.1.2027) bleibt, neue Woche ab 4.1.2027
-- ---------------------------------------------------------------------------

-- Übungs-Vorlagen der bisherigen Krafttage (Phase 1: Technik)
update public.week_template set workout_key = 'technik-a'
where session_type = 'strength' and weekday = 2 and valid_from is null and workout_key is null;
update public.week_template set workout_key = 'technik-b'
where session_type = 'strength' and ((weekday = 4 and valid_until = date '2026-12-06') or (weekday = 3 and valid_from = date '2026-12-07')) and workout_key is null;

-- bisherige Einträge enden am 3.1.2027
update public.week_template set valid_until = date '2027-01-03'
where valid_until is null
  and ((weekday = 2 and session_type = 'strength' and valid_from is null)
    or (weekday = 3 and session_type = 'strength' and valid_from = date '2026-12-07')
    or (weekday = 4 and session_type = 'intervals' and valid_from = date '2026-12-07')
    or (weekday = 5 and session_type = 'mobility' and valid_from is null)
    or (weekday = 7 and session_type = 'gravel' and valid_from is null));

-- neue Woche ab 4.1.2027: Di Kraft A, Mi Yoga, Do Kraft B, Fr Kraft C, So Longride
insert into public.week_template (id, weekday, session_type, title, start_time, duration_min, duration_max, valid_from, workout_key) values
  ('d0000000-0000-4000-8000-000000000009', 2, 'strength', 'Kraft A – Kreuzheben & Druck', '18:00', 60, 60, date '2027-01-04', 'kraft-a'),
  ('d0000000-0000-4000-8000-000000000010', 3, 'mobility', 'Yoga & Mobility', '18:00', 20, 30, date '2027-01-04', null),
  ('d0000000-0000-4000-8000-000000000011', 4, 'strength', 'Kraft B – Kniebeuge & Zug', '18:00', 60, 60, date '2027-01-04', 'kraft-b'),
  ('d0000000-0000-4000-8000-000000000012', 5, 'strength', 'Kraft C – Kraftausdauer & Mobility', '18:00', 60, 60, date '2027-01-04', 'kraft-c'),
  ('d0000000-0000-4000-8000-000000000013', 7, 'gravel', 'Longride (Gravel oder Ergometer)', '10:00', 120, 180, date '2027-01-04', 'longride')
on conflict do nothing;
