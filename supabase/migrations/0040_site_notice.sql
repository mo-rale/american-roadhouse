-- The notice shown on the public website (for example during maintenance).
-- Admins turn it on or off and change the words in the staff dashboard under Website > Notice.

create table if not exists public.site_notice (
  id         boolean primary key default true check (id),          -- one row only
  enabled    boolean not null default false,
  title      text not null check (char_length(btrim(title)) between 1 and 80),
  message    text not null check (char_length(btrim(message)) between 1 and 300),
  updated_at timestamptz not null default now()
);

-- starts switched on, with the maintenance wording
insert into public.site_notice (id, enabled, title, message) values
  (true, true, 'System maintenance', 'Our system is under maintenance. This does not affect your use, so you can keep using the website as usual.')
on conflict (id) do nothing;

drop trigger if exists touch_site_notice on public.site_notice;
create trigger touch_site_notice before update on public.site_notice
  for each row execute function public.touch_updated_at();

revoke all on public.site_notice from anon, authenticated;
grant select on public.site_notice to anon, authenticated;
grant update (enabled, title, message) on public.site_notice to authenticated;

alter table public.site_notice enable row level security;
drop policy if exists site_notice_select on public.site_notice;
drop policy if exists site_notice_update on public.site_notice;
create policy site_notice_select on public.site_notice for select using (true);
create policy site_notice_update on public.site_notice for update using (public.is_admin()) with check (public.is_admin());
