-- Avisos push del panel (web app instalada en el celular / navegador).
-- Una fila por dispositivo en el que la persona activó los avisos. Cada uno ve y maneja
-- solo las suyas; el envío lo hace el servidor con la service role (src/lib/push.ts),
-- que además borra las suscripciones que el navegador dio de baja.

create table public.push_suscripciones (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  dispositivo text,                 -- user agent, para reconocerlo
  created_at timestamptz not null default now()
);

create index push_suscripciones_staff_id_idx on public.push_suscripciones (staff_id);

alter table public.push_suscripciones enable row level security;

create policy "push: las propias" on public.push_suscripciones
  for all to authenticated
  using ((select public.is_staff()) and staff_id = (select auth.uid()))
  with check ((select public.is_staff()) and staff_id = (select auth.uid()));

select public.aplicar_solo_lectura();
