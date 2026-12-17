-- Multilingual UI for LohnLab Zeit (same pattern as the LohnLab App).
-- German is the source language. Other languages are prepared on demand via the Cockpit.
-- Locales and translations live in this project (Zeit has its own Supabase, unlike the App).

create table public.i18n_locales (
  code text primary key,
  native_name text not null,
  german_name text not null,
  flag_country text not null default '',
  rtl boolean not null default false,
  status text not null default 'pending'
    check (status in ('pending', 'translating', 'ready', 'failed')),
  enabled boolean not null default true,
  sort_order integer not null default 0
);

comment on table public.i18n_locales is
  'Languages offered in the language picker. de is source and always ready; others are prepared via Cockpit.';

create table public.i18n_translations (
  domain text not null default 'zeit_ui',
  scope_id text not null,
  key text not null,
  locale text not null references public.i18n_locales (code) on delete cascade,
  source_hash text not null,
  text text not null,
  updated_at timestamptz not null default now(),
  primary key (domain, scope_id, key, locale)
);

create index i18n_translations_locale_scope
  on public.i18n_translations (locale, scope_id);

create table public.i18n_translation_jobs (
  id uuid primary key default gen_random_uuid(),
  domain text not null default 'zeit_ui',
  locale text not null references public.i18n_locales (code) on delete cascade,
  status text not null default 'running'
    check (status in ('running', 'done', 'failed')),
  cockpit_job_id text,
  scopes text[] not null default '{}',
  done_scopes text[] not null default '{}',
  total_chunks integer not null default 0,
  done_chunks integer not null default 0,
  failed_entries integer not null default 0,
  error text,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.member_prefs
  add column if not exists locale text;

alter table public.i18n_locales enable row level security;
alter table public.i18n_translations enable row level security;
alter table public.i18n_translation_jobs enable row level security;

-- Locales are readable by anyone who can open the app (language list on sign-in too).
create policy i18n_locales_select on public.i18n_locales
  for select to anon, authenticated using (enabled = true);

-- Translations and jobs: service role only (API routes use the service client).
revoke all on public.i18n_locales from anon, authenticated;
grant select on public.i18n_locales to anon, authenticated;
grant all on public.i18n_locales to service_role;

revoke all on public.i18n_translations from anon, authenticated;
grant all on public.i18n_translations to service_role;

revoke all on public.i18n_translation_jobs from anon, authenticated;
grant all on public.i18n_translation_jobs to service_role;

-- Source language (not in the picker list of "other" languages; the UI always offers Deutsch).
insert into public.i18n_locales (code, native_name, german_name, flag_country, rtl, status, enabled, sort_order)
values ('de', 'Deutsch', 'Deutsch', 'DE', false, 'ready', true, 0)
on conflict (code) do nothing;

insert into public.i18n_locales (code, native_name, german_name, flag_country, rtl, sort_order) values
  ('en', 'English', 'Englisch', 'GB', false, 10),
  ('pl', 'Polski', 'Polnisch', 'PL', false, 20),
  ('ro', 'Română', 'Rumänisch', 'RO', false, 30),
  ('tr', 'Türkçe', 'Türkisch', 'TR', false, 40),
  ('hr', 'Hrvatski', 'Kroatisch', 'HR', false, 50),
  ('it', 'Italiano', 'Italienisch', 'IT', false, 60),
  ('es', 'Español', 'Spanisch', 'ES', false, 70),
  ('fr', 'Français', 'Französisch', 'FR', false, 80),
  ('he', 'עברית', 'Hebräisch', 'IL', true, 90),
  ('uk', 'Українська', 'Ukrainisch', 'UA', false, 100),
  ('bg', 'Български', 'Bulgarisch', 'BG', false, 110),
  ('cs', 'Čeština', 'Tschechisch', 'CZ', false, 120),
  ('da', 'Dansk', 'Dänisch', 'DK', false, 130),
  ('el', 'Ελληνικά', 'Griechisch', 'GR', false, 140),
  ('et', 'Eesti', 'Estnisch', 'EE', false, 150),
  ('fi', 'Suomi', 'Finnisch', 'FI', false, 160),
  ('ga', 'Gaeilge', 'Irisch', 'IE', false, 170),
  ('hu', 'Magyar', 'Ungarisch', 'HU', false, 180),
  ('lt', 'Lietuvių', 'Litauisch', 'LT', false, 190),
  ('lv', 'Latviešu', 'Lettisch', 'LV', false, 200),
  ('mt', 'Malti', 'Maltesisch', 'MT', false, 210),
  ('nl', 'Nederlands', 'Niederländisch', 'NL', false, 220),
  ('pt', 'Português', 'Portugiesisch', 'PT', false, 230),
  ('sk', 'Slovenčina', 'Slowakisch', 'SK', false, 240),
  ('sl', 'Slovenščina', 'Slowenisch', 'SI', false, 250),
  ('sv', 'Svenska', 'Schwedisch', 'SE', false, 260)
on conflict (code) do nothing;
