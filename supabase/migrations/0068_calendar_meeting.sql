-- What kind of calendar event this is (Teams, Meet, a place, a drive), so the week view
-- can show a mark without storing the join link. Null is a plain block.

alter table public.calendar_events
  add column meeting text
  check (meeting is null or meeting in ('teams', 'meet', 'zoom', 'webex', 'place', 'travel'));
