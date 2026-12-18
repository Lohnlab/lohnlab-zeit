-- LohnLab sits in Germany. The upstream default was Chicago, so a new workspace
-- showed calendar events seven hours early.

alter table public.workspaces alter column timezone set default 'Europe/Berlin';
