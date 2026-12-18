-- Default money currency for new workspaces and documents is EUR (Germany).
-- Existing billing settings that still say USD are switched; document rows keep
-- whatever currency they were created with.

alter table public.workspace_billing_settings alter column currency set default 'EUR';
alter table public.invoices alter column currency set default 'EUR';
alter table public.estimates alter column currency set default 'EUR';

update public.workspace_billing_settings set currency = 'EUR' where currency = 'USD';
