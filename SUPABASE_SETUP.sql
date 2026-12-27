-- Run once in Supabase SQL Editor. Create the operator under Auth > Users
-- and disable public email signups; guests do not need an account.

create table if not exists public.homebooth_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 48),
  slot_count integer not null check (slot_count between 1 and 12),
  photo_slots jsonb not null,
  frame_path text not null,
  size text not null default '4R' check (size = '4R'),
  accent text not null default 'lilac' check (accent in ('coral', 'mint', 'lilac')),
  is_active boolean not null default true,
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint homebooth_template_slots_are_array
    check (jsonb_typeof(photo_slots) = 'array'
      and jsonb_array_length(photo_slots) between 1 and 12
      and jsonb_array_length(photo_slots) = slot_count)
);

alter table public.homebooth_templates enable row level security;
grant select on public.homebooth_templates to anon, authenticated;
grant insert, update, delete on public.homebooth_templates to authenticated;

drop policy if exists "Anyone can read active Homebooth templates" on public.homebooth_templates;
create policy "Anyone can read active Homebooth templates"
  on public.homebooth_templates for select
  to anon, authenticated
  using (is_active);

drop policy if exists "Operators can read their Homebooth templates" on public.homebooth_templates;
create policy "Operators can read their Homebooth templates"
  on public.homebooth_templates for select
  to authenticated
  using (auth.uid() = created_by);

drop policy if exists "Operators can create Homebooth templates" on public.homebooth_templates;
create policy "Operators can create Homebooth templates"
  on public.homebooth_templates for insert
  to authenticated
  with check (auth.uid() = created_by);

drop policy if exists "Operators can update their Homebooth templates" on public.homebooth_templates;
create policy "Operators can update their Homebooth templates"
  on public.homebooth_templates for update
  to authenticated
  using (auth.uid() = created_by)
  with check (auth.uid() = created_by);

drop policy if exists "Operators can delete their Homebooth templates" on public.homebooth_templates;
create policy "Operators can delete their Homebooth templates"
  on public.homebooth_templates for delete
  to authenticated
  using (auth.uid() = created_by);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('homebooth-frames', 'homebooth-frames', true, 10485760, array['image/png'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Anyone can read public Homebooth frames" on storage.objects;
create policy "Anyone can read public Homebooth frames"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'homebooth-frames');

drop policy if exists "Operators can upload their Homebooth frames" on storage.objects;
create policy "Operators can upload their Homebooth frames"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'homebooth-frames'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Operators can update their Homebooth frames" on storage.objects;
create policy "Operators can update their Homebooth frames"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'homebooth-frames'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'homebooth-frames'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Operators can delete their Homebooth frames" on storage.objects;
create policy "Operators can delete their Homebooth frames"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'homebooth-frames'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
