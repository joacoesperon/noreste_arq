-- Google: cuenta del estudio conectada (Google Calendar en el panel + tareas sincronizadas a Google Tasks).
-- La sincronización es en un solo sentido (panel → Google). La hace el servidor con la service role
-- (src/lib/google/tareas.ts) a partir de las marcas que dejan los triggers de esta migración.

-- ---------------------------------------------------------------------------
-- Cuenta conectada (una sola fila). El refresh token no lo lee nadie desde el navegador:
-- RLS sin políticas, solo la service role. El panel ve el estado con google_estado().
-- ---------------------------------------------------------------------------
create table public.google_cuenta (
  id boolean primary key default true check (id),
  email text not null,
  refresh_token text not null,
  lista_tareas_id text,                       -- lista «noreste arq» en Google Tasks
  sincronizando_hasta timestamptz,            -- candado para no correr dos sincronizaciones juntas
  ultima_sincronizacion timestamptz,
  ultimo_error text,
  conectada_por uuid references public.staff (id) on delete set null,
  conectada_at timestamptz not null default now()
);

alter table public.google_cuenta enable row level security;


-- ---------------------------------------------------------------------------
-- Tareas: id de la tarea en Google y marca de «hay que mandar cambios».
-- google_pendiente_desde: null = sincronizada. El servidor la limpia solo si no cambió
-- mientras sincronizaba (compara el valor leído).
-- ---------------------------------------------------------------------------
alter table public.tareas
  add column google_task_id text,
  add column google_pendiente_desde timestamptz default clock_timestamp();

create index tareas_google_pendiente_idx on public.tareas (google_pendiente_desde)
  where google_pendiente_desde is not null;

create or replace function public.tareas_google_pendiente()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT'
     or (new.titulo, new.descripcion, new.fecha, new.estado, new.tipo, new.obra_id, new.responsable_id)
        is distinct from
        (old.titulo, old.descripcion, old.fecha, old.estado, old.tipo, old.obra_id, old.responsable_id) then
    new.google_pendiente_desde := clock_timestamp();
  end if;
  return new;
end;
$$;

create trigger tareas_google_pendiente
  before insert or update on public.tareas
  for each row execute function public.tareas_google_pendiente();

-- El título en Google lleva el nombre de la obra: si cambia, reenviar sus tareas.
create or replace function public.obras_google_pendiente()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.tareas set google_pendiente_desde = clock_timestamp()
  where obra_id = new.id and google_task_id is not null;
  return null;
end;
$$;

create trigger obras_google_pendiente
  after update of titulo on public.obras
  for each row when (new.titulo is distinct from old.titulo)
  execute function public.obras_google_pendiente();

-- Tareas borradas (a mano, por un cronograma o con la obra): cola para borrarlas en Google.
create table public.google_tareas_borradas (
  task_id text primary key,
  created_at timestamptz not null default now()
);

alter table public.google_tareas_borradas enable row level security;

create or replace function public.tareas_google_borrada()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.google_task_id is not null then
    insert into public.google_tareas_borradas (task_id) values (old.google_task_id) on conflict do nothing;
  end if;
  return null;
end;
$$;

create trigger tareas_google_borrada
  after delete on public.tareas
  for each row execute function public.tareas_google_borrada();

-- Estado de la conexión para el panel (sin el token).
create or replace function public.google_estado()
returns table (email text, conectada_at timestamptz, ultima_sincronizacion timestamptz, ultimo_error text, pendientes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select c.email, c.conectada_at, c.ultima_sincronizacion, c.ultimo_error,
         (select count(*) from public.tareas t
           where t.google_pendiente_desde is not null
             and (t.google_task_id is not null or t.estado <> 'completada'))
  from public.google_cuenta c
  where public.is_staff();
$$;

revoke execute on function public.google_estado() from public, anon;
grant execute on function public.google_estado() to authenticated;

select public.aplicar_solo_lectura();
