-- German public holidays are not copied into workspace_holidays. The calendar loads them from
-- OpenHolidays (src/server/public-holidays.ts) for the region below, including future years.
-- Owners and admins can hide them. Custom holidays stay in workspace_holidays.
-- DE means the nationwide days only. A state code adds that state's days on top.

alter table public.workspaces
  add column public_holidays_enabled boolean not null default true,
  add column public_holiday_region text not null default 'DE'
    check (public_holiday_region in (
      'DE',
      'DE-BW', 'DE-BY', 'DE-BE', 'DE-BB', 'DE-HB', 'DE-HH', 'DE-HE', 'DE-MV',
      'DE-NI', 'DE-NW', 'DE-RP', 'DE-SL', 'DE-SN', 'DE-ST', 'DE-SH', 'DE-TH'
    ));
