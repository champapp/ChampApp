-- ============================================================
-- CHAMP APP — esquema inicial (Supabase / Postgres)
-- Pegar y ejecutar completo en: Supabase Dashboard -> SQL Editor -> New query
-- Es seguro re-ejecutar (usa IF NOT EXISTS / OR REPLACE / ON CONFLICT donde aplica).
-- ============================================================

create extension if not exists pgcrypto;

-- ============================================================
-- TABLAS
-- ============================================================

-- Plantel. auth_user_id enlaza con la cuenta de Supabase Auth del jugador
-- (login por username+PIN -> email sintetico <username>@champapp.local).
create table if not exists public.players (
  id              bigint generated always as identity primary key,
  nombre          text not null,
  apellido        text not null,
  name            text generated always as (nombre || ' ' || apellido) stored,
  cat             text not null,                 -- PS, M19, M17, M15, M13, M11, M9, M7
  sub             text,                          -- año de nacimiento (categorias menores)
  division        text,                          -- solo cat='PS': 'Primera' | 'Intermedia' | 'Pre-Intermedia'
  birth_year      int,
  birth_date      date,
  peso            numeric,
  talla           numeric,
  imc             numeric,
  pos             text,
  pos_short       text,
  pos_type        text,                          -- 'Forward' | 'Back'
  dorsal          int,
  username        text not null unique,
  phone           text,
  emergency_contact text,
  emergency_medical text,
  photo_url       text,
  objetivo        text,
  auth_user_id    uuid unique references auth.users(id) on delete set null,
  deleted_at      timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists players_cat_sub_idx on public.players (cat, sub);

-- migracion: division dentro de Plantel Superior (Primera/Intermedia/Pre-Intermedia)
alter table public.players add column if not exists division text;

-- Registro fotografico (frente/espalda/perfil), solo lectura para el jugador
create table if not exists public.player_photos (
  id          bigint generated always as identity primary key,
  player_id   bigint not null references public.players(id) on delete cascade,
  date        date not null,
  label       text,
  image_url   text not null,
  created_at  timestamptz not null default now()
);
create index if not exists player_photos_player_idx on public.player_photos (player_id);

-- Mediciones de fuerza / gimnasio
create table if not exists public.gym_marks (
  id          bigint generated always as identity primary key,
  player_id   bigint not null references public.players(id) on delete cascade,
  exercise    text not null,
  value       numeric not null,
  unit        text,
  date        date not null
);
create index if not exists gym_marks_player_idx on public.gym_marks (player_id);

-- Lesiones. closed_at = NULL -> lesion activa; closed_at seteado -> archivada
-- training_type: que tipo de entrenamiento puede hacer el jugador mientras
-- dura la recuperacion (ver TRAINING_TYPES en src/lib/domain.js).
create table if not exists public.injuries (
  id                bigint generated always as identity primary key,
  player_id         bigint not null references public.players(id) on delete cascade,
  reason            text,
  since             date,
  return_date       date,
  training_type     text,
  closed_at         timestamptz,
  -- ultima vez que el admin abrio "Tratamiento" y vio el feedback del
  -- jugador; el feedback mas nuevo que esta fecha muestra la campana en Sanidad
  feedback_seen_at  timestamptz,
  created_at        timestamptz not null default now()
);
create index if not exists injuries_player_idx on public.injuries (player_id);

-- migracion: agrega feedback_seen_at si la tabla ya existia sin esa columna
alter table public.injuries add column if not exists feedback_seen_at timestamptz;

-- Protocolos de recuperacion cargados por fisioterapia
create table if not exists public.injury_protocols (
  id          bigint generated always as identity primary key,
  injury_id   bigint not null references public.injuries(id) on delete cascade,
  text        text not null,
  date        date not null default current_date,
  by          text
);
create index if not exists injury_protocols_injury_idx on public.injury_protocols (injury_id);

-- Feedback corto del jugador sobre como se viene sintiendo durante el
-- tratamiento de una lesion activa (texto libre, max 60 caracteres en el
-- formulario). Lo ve el equipo de sanidad en el tratamiento de esa lesion.
create table if not exists public.injury_feedback (
  id          bigint generated always as identity primary key,
  injury_id   bigint not null references public.injuries(id) on delete cascade,
  player_id   bigint not null references public.players(id) on delete cascade,
  text        text not null,
  created_at  timestamptz not null default now()
);
create index if not exists injury_feedback_injury_idx on public.injury_feedback (injury_id);

-- Documentacion administrativa obligatoria por jugador (con vencimiento)
create table if not exists public.admin_docs (
  id          bigint generated always as identity primary key,
  player_id   bigint not null references public.players(id) on delete cascade,
  type        text not null check (type in ('Ficha médica','Curso Conmoción','Rugby Ready','Antidoping')),
  expiry      date,
  unique (player_id, type)
);
create index if not exists admin_docs_player_idx on public.admin_docs (player_id);

-- Practicas de entrenamiento (una fila por categoria/sub/fecha)
create table if not exists public.practices (
  id          bigint generated always as identity primary key,
  cat         text not null,
  sub         text,
  date        date not null
);
create unique index if not exists practices_unique_idx on public.practices (cat, coalesce(sub, ''), date);
create index if not exists practices_date_idx on public.practices (date);

-- Asistencia a practicas. status: 'P' presente | 'A' ausente
create table if not exists public.attendance (
  practice_id bigint not null references public.practices(id) on delete cascade,
  player_id   bigint not null references public.players(id) on delete cascade,
  status      text not null check (status in ('P','A')),
  updated_at  timestamptz not null default now(),
  primary key (practice_id, player_id)
);
create index if not exists attendance_player_idx on public.attendance (player_id);

-- Partidos
create table if not exists public.matches (
  id          bigint generated always as identity primary key,
  cat         text not null,
  rival       text,
  home        boolean default true,
  place       text,
  date        date not null,
  time        text,                              -- categorias no-PS: horario de kick off
  time_primera       text,                       -- PS: horario de Primera, si juega
  time_intermedia    text,                       -- PS: horario de Intermedia, si juega
  time_preintermedia text,                       -- PS: horario de Pre-Intermedia, si juega
  comp        text,
  cite        text,                              -- categorias no-PS: horario de citacion
  cite_primera       text,                       -- PS: horario de citacion de Primera
  cite_intermedia    text,                       -- PS: horario de citacion de Intermedia
  cite_preintermedia text,                       -- PS: horario de citacion de Pre-Intermedia
  time_m17    text,                              -- M17: horario de M17, si juega
  cite_m17    text,                              -- M17: horario de citacion de M17
  time_m16    text,                              -- M17: horario de M16, si juega
  cite_m16    text,                              -- M17: horario de citacion de M16
  maps_url    text,                              -- link de Google Maps para partidos de visitante
  score_us         int,                          -- resultado general (o de Primera/M17 si el partido tiene divisiones)
  score_them       int,
  score_us_intermedia    int,                    -- PS: resultado de Intermedia
  score_them_intermedia  int,
  score_us_preintermedia int,                    -- PS: resultado de Pre-Intermedia
  score_them_preintermedia int,
  score_us_m16     int,                          -- M17: resultado de M16
  score_them_m16   int,
  created_at  timestamptz not null default now()
);
create index if not exists matches_cat_date_idx on public.matches (cat, date);

-- migracion: partidos de PS pasan de un campo `div` (una division por partido)
-- a horarios de kick off y citacion separados por division dentro del mismo partido
alter table public.matches drop column if exists div;
alter table public.matches add column if not exists time_primera text;
alter table public.matches add column if not exists time_intermedia text;
alter table public.matches add column if not exists time_preintermedia text;
alter table public.matches add column if not exists cite_primera text;
alter table public.matches add column if not exists cite_intermedia text;
alter table public.matches add column if not exists cite_preintermedia text;
-- confirmacion de asistencia abierta antes del lunes de la semana del partido
-- (el admin lo activa al crear/editar el partido)
alter table public.matches add column if not exists rsvp_open boolean not null default false;

-- Tabla de posiciones (datos, no imagen): una fila por division/pool de
-- una categoria (ej. PS puede tener "Top 12", "Intermedia" y
-- "Pre-Intermedia" a la vez). `rows` es el orden actual de posiciones,
-- `prev_rows` el snapshot anterior (para calcular las flechas de
-- movimiento al mostrarla) — se pisa cada vez que el admin guarda una
-- actualizacion nueva. Formato de cada fila en el jsonb:
-- {team, pj, pg, pe, pp, bo, bd, pts}
create table if not exists public.standings_tables (
  id          bigint generated always as identity primary key,
  cat         text not null,
  label       text not null,
  sort_order  int not null default 0,
  rows        jsonb not null default '[]'::jsonb,
  prev_rows   jsonb,
  updated_at  timestamptz not null default now()
);
create index if not exists standings_tables_cat_idx on public.standings_tables (cat);

-- Encuesta de disponibilidad (RSVP) por partido y jugador
create table if not exists public.rsvp (
  match_id    bigint not null references public.matches(id) on delete cascade,
  player_id   bigint not null references public.players(id) on delete cascade,
  answer      text check (answer in ('yes','no','doubt')),
  updated_at  timestamptz not null default now(),
  primary key (match_id, player_id)
);
create index if not exists rsvp_player_idx on public.rsvp (player_id);

-- Alineaciones (hasta 23 jugadores). positions = jsonb {"1": playerId, ...}
create table if not exists public.lineups (
  id          bigint generated always as identity primary key,
  match_id    bigint not null references public.matches(id) on delete cascade,
  cat         text,
  name        text,
  positions   jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists lineups_match_idx on public.lineups (match_id);

-- Comunicados del club. cats = jsonb con la audiencia (type/cat/sub/cats/playerId)
create table if not exists public.messages (
  id          bigint generated always as identity primary key,
  title       text not null,
  body        text,
  cats        jsonb,
  start_date  date,
  end_date    date,
  created_at  timestamptz not null default now()
);

-- Champa Shop: catalogo
create table if not exists public.shop_items (
  id          bigint generated always as identity primary key,
  name        text not null,
  descr       text,
  price       numeric,
  category    text,
  photos      jsonb not null default '[]'::jsonb,
  sizes       jsonb not null default '[]'::jsonb,  -- [{size, stock}]
  sold        int not null default 0,
  sort        int not null default 0
);

-- Champa Shop: ventas
-- item_id es "on delete set null": borrar un producto viejo del catalogo NO
-- debe borrar el historial de ventas/exportes, solo desvincularlo.
create table if not exists public.shop_sales (
  id          bigint generated always as identity primary key,
  item_id     bigint references public.shop_items(id) on delete set null,
  size        text,
  qty         int not null default 1,
  date        date not null default current_date
);
create index if not exists shop_sales_item_idx on public.shop_sales (item_id);

-- migracion: la constraint original era "not null ... on delete cascade"
alter table public.shop_sales alter column item_id drop not null;
alter table public.shop_sales drop constraint if exists shop_sales_item_id_fkey;
alter table public.shop_sales add constraint shop_sales_item_id_fkey
  foreign key (item_id) references public.shop_items(id) on delete set null;

-- Champa Shop: reservas de un jugador sobre un producto/talle. El stock se
-- descuenta/repone con las funciones reserve_shop_item / cancel_shop_reservation
-- (mas abajo), nunca escribiendo `shop_items.sizes` directo desde el cliente.
-- item_id es "on delete set null" por el mismo motivo que shop_sales: borrar
-- un producto no debe borrar el historial de pedidos de los jugadores.
create table if not exists public.reservations (
  id              bigint generated always as identity primary key,
  item_id         bigint references public.shop_items(id) on delete set null,
  player_id       bigint not null references public.players(id) on delete cascade,
  size            text not null,
  quantity        int not null default 1,
  contact_name    text,
  contact_phone   text,
  payment_method  text,
  notes           text,
  status          text not null default 'pendiente' check (status in ('pendiente','pagado','entregado','cancelado')),
  created_at      timestamptz not null default now()
);

-- migracion: la constraint original era "not null ... on delete cascade"
alter table public.reservations alter column item_id drop not null;
alter table public.reservations drop constraint if exists reservations_item_id_fkey;
alter table public.reservations add constraint reservations_item_id_fkey
  foreign key (item_id) references public.shop_items(id) on delete set null;
create index if not exists reservations_item_idx on public.reservations (item_id);
create index if not exists reservations_player_idx on public.reservations (player_id);

-- Champa Shop: datos de pago/retiro que ve el jugador al reservar (fila unica, id=1)
create table if not exists public.shop_config (
  id            int primary key default 1,
  payment_info  text,
  pickup_info   text,
  check (id = 1)
);

-- migracion: esta tabla se creo a mano desde el panel de Supabase y quedo con
-- una politica vieja tipo "Enable read access for all users" (rol "public",
-- incluye anonimos) que convivia con la del loop admin_write_tables de mas
-- abajo -en RLS alcanza con que una politica lo permita- dejando el payment
-- info legible sin login. Se borran todas las politicas existentes antes de
-- que el loop cree las correctas.
do $$
declare
  pol record;
begin
  for pol in select policyname from pg_policies where schemaname = 'public' and tablename = 'shop_config' loop
    execute format('drop policy %I on public.shop_config', pol.policyname);
  end loop;
end $$;

-- Reserva un talle de un producto para el jugador autenticado: valida stock,
-- lo descuenta y crea la reserva, todo en una sola transaccion (evita que dos
-- jugadores se lleven la ultima unidad a la vez). `sizes` puede tener mas de
-- una fila con el mismo talle (carga manual del admin) - se descuenta en
-- orden hasta cubrir la cantidad pedida.
create or replace function public.reserve_shop_item(
  p_item_id bigint,
  p_size text,
  p_quantity int,
  p_contact_name text,
  p_contact_phone text,
  p_payment_method text,
  p_notes text default null
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_player_id bigint;
  v_sizes jsonb;
  v_available int;
  v_remaining int;
  v_new_sizes jsonb := '[]'::jsonb;
  v_elem jsonb;
  v_elem_stock int;
  v_take int;
  v_reservation_id bigint;
  i int;
begin
  v_player_id := public.current_player_id();
  if v_player_id is null then
    raise exception 'No autenticado como jugador';
  end if;
  if p_quantity is null or p_quantity < 1 then
    raise exception 'Cantidad invalida';
  end if;

  select sizes into v_sizes from public.shop_items where id = p_item_id for update;
  if v_sizes is null then
    raise exception 'Producto no encontrado';
  end if;

  select coalesce(sum((elem->>'stock')::int), 0) into v_available
  from jsonb_array_elements(v_sizes) elem
  where elem->>'size' = p_size;

  if v_available < p_quantity then
    raise exception 'Sin stock suficiente';
  end if;

  v_remaining := p_quantity;
  for i in 0 .. jsonb_array_length(v_sizes) - 1 loop
    v_elem := v_sizes -> i;
    if v_remaining > 0 and (v_elem->>'size') = p_size then
      v_elem_stock := coalesce((v_elem->>'stock')::int, 0);
      v_take := least(v_elem_stock, v_remaining);
      v_elem := jsonb_set(v_elem, '{stock}', to_jsonb(v_elem_stock - v_take));
      v_remaining := v_remaining - v_take;
    end if;
    v_new_sizes := v_new_sizes || jsonb_build_array(v_elem);
  end loop;

  update public.shop_items set sizes = v_new_sizes where id = p_item_id;

  insert into public.reservations
    (item_id, player_id, size, quantity, contact_name, contact_phone, payment_method, notes, status)
  values
    (p_item_id, v_player_id, p_size, p_quantity, p_contact_name, p_contact_phone, p_payment_method, p_notes, 'pendiente')
  returning id into v_reservation_id;

  return v_reservation_id;
end;
$$;
grant execute on function public.reserve_shop_item(bigint, text, int, text, text, text, text) to authenticated;

-- Cancela una reserva y repone el stock descontado al reservar, todo en una
-- sola transaccion. El jugador solo puede cancelar su propia reserva
-- mientras siga "pendiente" (si ya pago, que hable con el admin para el
-- reembolso); el admin puede cancelar pendientes o pagadas.
create or replace function public.cancel_shop_reservation(p_reservation_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_player_id bigint;
  v_res record;
  v_sizes jsonb;
  v_new_sizes jsonb := '[]'::jsonb;
  v_elem jsonb;
  v_done boolean := false;
  i int;
begin
  v_player_id := public.current_player_id();

  select * into v_res from public.reservations where id = p_reservation_id for update;
  if v_res is null then
    raise exception 'Reserva no encontrada';
  end if;

  if v_res.player_id = v_player_id then
    if v_res.status <> 'pendiente' then
      raise exception 'Solo se puede cancelar una reserva pendiente';
    end if;
  elsif public.is_admin() then
    if v_res.status not in ('pendiente', 'pagado') then
      raise exception 'Esta reserva no se puede cancelar';
    end if;
  else
    raise exception 'No autorizado';
  end if;

  select sizes into v_sizes from public.shop_items where id = v_res.item_id for update;
  if v_sizes is not null then
    for i in 0 .. jsonb_array_length(v_sizes) - 1 loop
      v_elem := v_sizes -> i;
      if not v_done and (v_elem->>'size') = v_res.size then
        v_elem := jsonb_set(v_elem, '{stock}', to_jsonb(coalesce((v_elem->>'stock')::int, 0) + v_res.quantity));
        v_done := true;
      end if;
      v_new_sizes := v_new_sizes || jsonb_build_array(v_elem);
    end loop;
    update public.shop_items set sizes = v_new_sizes where id = v_res.item_id;
  end if;

  update public.reservations set status = 'cancelado' where id = p_reservation_id;
end;
$$;
grant execute on function public.cancel_shop_reservation(bigint) to authenticated;

-- Rutinas de gimnasio. blocks = [{title, exercises:[{section,name,aprox,detail,rest}]}]
-- week_start: lunes de la semana a la que corresponde la rutina, usado para
-- que las estadisticas de asistencia al gym cuenten cada rutina en su mes
-- correcto (independiente de si esta archivada). archived: oculta la rutina
-- de los listados de "vigentes" sin borrarla ni afectar el historico.
create table if not exists public.routines (
  id          bigint generated always as identity primary key,
  title       text not null,
  cats        jsonb not null default '[]'::jsonb,
  note        text,
  blocks      jsonb not null default '[]'::jsonb,
  week_start  date,
  archived    boolean not null default false,
  created_at  timestamptz not null default now()
);

-- Job de pg_cron 'archive-past-routines': cada lunes 00:30 hora Montevideo
-- (03:30 UTC) archiva automaticamente toda rutina cuya semana ya paso.
-- Registrado manualmente via SQL Editor (no versionado en migraciones):
--   select cron.schedule('archive-past-routines', '30 3 * * 1', $$
--     update public.routines set archived = true
--     where archived = false and week_start is not null
--       and week_start < (date_trunc('week', (now() at time zone 'America/Montevideo'))::date)
--   $$);

-- Check de rutina del jugador (= asistencia al gimnasio). Maximo 1 por dia.
-- routine_id es "on delete set null": borrar una rutina vieja NO debe borrar
-- la asistencia historica que se marco con ella, solo desvincularla.
create table if not exists public.gym_checks (
  id          bigint generated always as identity primary key,
  player_id   bigint not null references public.players(id) on delete cascade,
  routine_id  bigint references public.routines(id) on delete set null,
  block       int,
  date        date not null default current_date,
  created_at  timestamptz not null default now()
);
create unique index if not exists gym_checks_unique_idx on public.gym_checks (player_id, date);
create index if not exists gym_checks_player_idx on public.gym_checks (player_id);

-- migracion: la constraint original era "on delete cascade" (borrar una
-- rutina borraba en cascada la asistencia de TODOS los jugadores que la
-- tenian marcada). Se cambia a "on delete set null".
alter table public.gym_checks drop constraint if exists gym_checks_routine_id_fkey;
alter table public.gym_checks add constraint gym_checks_routine_id_fkey
  foreign key (routine_id) references public.routines(id) on delete set null;

-- Agenda de fisioterapia (lunes y miercoles)
create table if not exists public.fisio_bookings (
  id          bigint generated always as identity primary key,
  player_id   bigint references public.players(id) on delete set null,
  guest_name  text, -- turno cargado por el admin para alguien sin cuenta en la app (player_id null)
  date        date not null,
  time        text,
  reason      text,
  wait        boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists fisio_player_idx on public.fisio_bookings (player_id);
create index if not exists fisio_date_idx on public.fisio_bookings (date);

-- migracion: columna agregada para permitir reservas de admin a nombre de
-- alguien sin cuenta en la app
alter table public.fisio_bookings add column if not exists guest_name text;

-- Roles de usuario: vincula auth.users con su rol y (si es jugador) su fila en players
create table if not exists public.user_roles (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  role        text not null check (role in ('admin','player')),
  player_id   bigint references public.players(id) on delete cascade,
  created_at  timestamptz not null default now()
);

-- ============================================================
-- FUNCIONES HELPER
-- ============================================================

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role = 'admin'
  );
$$;
grant execute on function public.is_admin() to authenticated;

create or replace function public.current_player_id()
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select player_id from public.user_roles where user_id = auth.uid();
$$;
grant execute on function public.current_player_id() to authenticated;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists rsvp_set_updated_at on public.rsvp;
create trigger rsvp_set_updated_at before update on public.rsvp
  for each row execute function public.set_updated_at();

drop trigger if exists attendance_set_updated_at on public.attendance;
create trigger attendance_set_updated_at before update on public.attendance
  for each row execute function public.set_updated_at();

-- Un jugador (no admin) solo puede modificar columnas "editables" de su propia
-- fila en players; cualquier otro cambio se revierte silenciosamente.
-- Los scripts que usan la service_role key (seed, alta de admin) quedan
-- exentos: auth.uid() es NULL en ese contexto y no deben verse afectados.
create or replace function public.players_restrict_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  allowed text[] := array['nombre','apellido','cat','sub','division','birth_year','birth_date','pos','pos_short','pos_type','dorsal','phone','emergency_contact','emergency_medical','peso','talla','imc','photo_url'];
  merged jsonb;
begin
  if public.is_admin() or auth.uid() is null then
    return new;
  end if;

  select jsonb_object_agg(
    key,
    case when key = any(allowed) then value else (to_jsonb(old) -> key) end
  )
  into merged
  from jsonb_each(to_jsonb(new));

  return jsonb_populate_record(old, merged);
end;
$$;

drop trigger if exists players_restrict_update_trigger on public.players;
create trigger players_restrict_update_trigger
  before update on public.players
  for each row execute function public.players_restrict_update();

-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================

-- ---- players ----
alter table public.players enable row level security;

drop policy if exists players_select on public.players;
create policy players_select on public.players
  for select to authenticated using (true);

drop policy if exists players_insert_admin on public.players;
create policy players_insert_admin on public.players
  for insert to authenticated with check (public.is_admin());

drop policy if exists players_update_own_or_admin on public.players;
create policy players_update_own_or_admin on public.players
  for update to authenticated
  using (auth_user_id = auth.uid() or public.is_admin())
  with check (auth_user_id = auth.uid() or public.is_admin());

drop policy if exists players_delete_admin on public.players;
create policy players_delete_admin on public.players
  for delete to authenticated using (public.is_admin());

-- ---- player_pins: PIN de acceso, visible solo para el propio jugador o el admin ----
-- Se guarda separado de `players` (que tiene lectura amplia para todo el plantel)
-- para que un jugador no pueda ver el PIN de sus compañeros.
create table if not exists public.player_pins (
  player_id  bigint primary key references public.players(id) on delete cascade,
  pin        text not null,
  updated_at timestamptz not null default now()
);

alter table public.player_pins enable row level security;

drop policy if exists player_pins_select on public.player_pins;
create policy player_pins_select on public.player_pins
  for select to authenticated using (public.is_admin() or player_id = public.current_player_id());

drop policy if exists player_pins_insert_own_or_admin on public.player_pins;
create policy player_pins_insert_own_or_admin on public.player_pins
  for insert to authenticated with check (public.is_admin() or player_id = public.current_player_id());

drop policy if exists player_pins_update_own_or_admin on public.player_pins;
create policy player_pins_update_own_or_admin on public.player_pins
  for update to authenticated
  using (public.is_admin() or player_id = public.current_player_id())
  with check (public.is_admin() or player_id = public.current_player_id());

-- PIN inicial (2026) para jugadores que todavia no tengan fila propia.
-- No pisa los PIN ya cambiados por un jugador.
insert into public.player_pins (player_id, pin)
select id, '2026' from public.players
on conflict (player_id) do nothing;

-- ---- user_roles ----
alter table public.user_roles enable row level security;

drop policy if exists user_roles_select on public.user_roles;
create policy user_roles_select on public.user_roles
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

-- (insert/update/delete de user_roles se hacen con service_role desde scripts/admin)

-- ---- tablas de lectura amplia / escritura solo-admin ----
do $$
declare
  t text;
  admin_write_tables text[] := array[
    'player_photos', 'injuries', 'injury_protocols',
    'practices', 'attendance', 'matches', 'lineups', 'messages',
    'routines', 'shop_items', 'shop_sales', 'standings_tables', 'shop_config'
  ];
begin
  foreach t in array admin_write_tables loop
    execute format('alter table public.%I enable row level security', t);

    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (true)',
      t || '_select', t
    );

    execute format('drop policy if exists %I on public.%I', t || '_admin_insert', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (public.is_admin())',
      t || '_admin_insert', t
    );

    execute format('drop policy if exists %I on public.%I', t || '_admin_update', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (public.is_admin()) with check (public.is_admin())',
      t || '_admin_update', t
    );

    execute format('drop policy if exists %I on public.%I', t || '_admin_delete', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (public.is_admin())',
      t || '_admin_delete', t
    );
  end loop;
end $$;

-- ---- rsvp: el jugador escribe solo su propia fila ----
alter table public.rsvp enable row level security;

drop policy if exists rsvp_select on public.rsvp;
create policy rsvp_select on public.rsvp
  for select to authenticated using (true);

drop policy if exists rsvp_insert_own_or_admin on public.rsvp;
create policy rsvp_insert_own_or_admin on public.rsvp
  for insert to authenticated with check (player_id = public.current_player_id() or public.is_admin());

drop policy if exists rsvp_update_own_or_admin on public.rsvp;
create policy rsvp_update_own_or_admin on public.rsvp
  for update to authenticated
  using (player_id = public.current_player_id() or public.is_admin())
  with check (player_id = public.current_player_id() or public.is_admin());

drop policy if exists rsvp_delete_admin on public.rsvp;
create policy rsvp_delete_admin on public.rsvp
  for delete to authenticated using (public.is_admin());

-- ---- injury_feedback: el jugador escribe solo en su propia lesion ----
alter table public.injury_feedback enable row level security;

drop policy if exists injury_feedback_select on public.injury_feedback;
create policy injury_feedback_select on public.injury_feedback
  for select to authenticated using (player_id = public.current_player_id() or public.is_admin());

drop policy if exists injury_feedback_insert_own on public.injury_feedback;
create policy injury_feedback_insert_own on public.injury_feedback
  for insert to authenticated with check (
    player_id = public.current_player_id()
    and exists (select 1 from public.injuries i where i.id = injury_id and i.player_id = public.current_player_id())
  );

drop policy if exists injury_feedback_delete on public.injury_feedback;
create policy injury_feedback_delete on public.injury_feedback
  for delete to authenticated using (player_id = public.current_player_id() or public.is_admin());

-- ---- gym_marks: el jugador (M17, M19 y PS) suma marcas propias, sin poder
-- editar ni borrar las anteriores (asi el historial muestra el progreso);
-- editar/borrar es solo del admin ----
-- La base tenia politicas viejas (creadas a mano) que dejaban a cualquier
-- jugador modificar y borrar sus marcas: se borran todas y se recrean.
do $$
declare
  pol record;
begin
  for pol in select policyname from pg_policies where schemaname = 'public' and tablename = 'gym_marks' loop
    execute format('drop policy %I on public.gym_marks', pol.policyname);
  end loop;
end $$;

alter table public.gym_marks enable row level security;

create policy gym_marks_select on public.gym_marks
  for select to authenticated using (true);

create policy gym_marks_insert_own_or_admin on public.gym_marks
  for insert to authenticated
  with check (
    public.is_admin()
    or (
      player_id = public.current_player_id()
      and exists (select 1 from public.players p where p.id = player_id and p.cat in ('M17', 'M19', 'PS'))
    )
  );

create policy gym_marks_update_admin on public.gym_marks
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy gym_marks_delete_admin on public.gym_marks
  for delete to authenticated using (public.is_admin());

-- ---- gym_checks: el jugador marca su propia asistencia al gym ----
alter table public.gym_checks enable row level security;

drop policy if exists gym_checks_select on public.gym_checks;
create policy gym_checks_select on public.gym_checks
  for select to authenticated using (true);

drop policy if exists gym_checks_insert_own_or_admin on public.gym_checks;
create policy gym_checks_insert_own_or_admin on public.gym_checks
  for insert to authenticated with check (player_id = public.current_player_id() or public.is_admin());

drop policy if exists gym_checks_update_own_or_admin on public.gym_checks;
create policy gym_checks_update_own_or_admin on public.gym_checks
  for update to authenticated
  using (player_id = public.current_player_id() or public.is_admin())
  with check (player_id = public.current_player_id() or public.is_admin());

drop policy if exists gym_checks_delete_own_or_admin on public.gym_checks;
create policy gym_checks_delete_own_or_admin on public.gym_checks
  for delete to authenticated using (player_id = public.current_player_id() or public.is_admin());

-- ---- fisio_bookings: el jugador reserva/cancela su propio turno ----
alter table public.fisio_bookings enable row level security;

drop policy if exists fisio_select on public.fisio_bookings;
create policy fisio_select on public.fisio_bookings
  for select to authenticated using (true);

drop policy if exists fisio_insert_own_or_admin on public.fisio_bookings;
create policy fisio_insert_own_or_admin on public.fisio_bookings
  for insert to authenticated with check (player_id = public.current_player_id() or public.is_admin());

drop policy if exists fisio_update_admin on public.fisio_bookings;
create policy fisio_update_admin on public.fisio_bookings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists fisio_delete_own_or_admin on public.fisio_bookings;
create policy fisio_delete_own_or_admin on public.fisio_bookings
  for delete to authenticated using (player_id = public.current_player_id() or public.is_admin());

-- ---- admin_docs: el jugador edita su propia documentacion ----
alter table public.admin_docs enable row level security;

drop policy if exists admin_docs_select on public.admin_docs;
create policy admin_docs_select on public.admin_docs
  for select to authenticated using (true);

drop policy if exists admin_docs_insert_own_or_admin on public.admin_docs;
create policy admin_docs_insert_own_or_admin on public.admin_docs
  for insert to authenticated with check (player_id = public.current_player_id() or public.is_admin());

drop policy if exists admin_docs_update_own_or_admin on public.admin_docs;
create policy admin_docs_update_own_or_admin on public.admin_docs
  for update to authenticated
  using (player_id = public.current_player_id() or public.is_admin())
  with check (player_id = public.current_player_id() or public.is_admin());

drop policy if exists admin_docs_delete_admin on public.admin_docs;
create policy admin_docs_delete_admin on public.admin_docs
  for delete to authenticated using (public.is_admin());

-- ---- push_subscriptions: suscripciones a notificaciones push del navegador ----
-- Una fila por dispositivo/navegador suscrito. player_id queda NULL para
-- cuentas admin que no tienen fila en players.
create table if not exists public.push_subscriptions (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  player_id   bigint references public.players(id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  created_at  timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists push_subscriptions_select on public.push_subscriptions;
create policy push_subscriptions_select on public.push_subscriptions
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

drop policy if exists push_subscriptions_insert_own_or_admin on public.push_subscriptions;
create policy push_subscriptions_insert_own_or_admin on public.push_subscriptions
  for insert to authenticated with check (user_id = auth.uid() or public.is_admin());

drop policy if exists push_subscriptions_update_own_or_admin on public.push_subscriptions;
create policy push_subscriptions_update_own_or_admin on public.push_subscriptions
  for update to authenticated
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

drop policy if exists push_subscriptions_delete_own_or_admin on public.push_subscriptions;
create policy push_subscriptions_delete_own_or_admin on public.push_subscriptions
  for delete to authenticated using (user_id = auth.uid() or public.is_admin());

-- ============================================================
-- STORAGE: bucket de fotos de jugadores
-- ============================================================

insert into storage.buckets (id, name, public)
values ('player-photos', 'player-photos', true)
on conflict (id) do nothing;

drop policy if exists player_photos_public_read on storage.objects;
create policy player_photos_public_read on storage.objects
  for select using (bucket_id = 'player-photos');

drop policy if exists player_photos_admin_insert on storage.objects;
create policy player_photos_admin_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'player-photos' and public.is_admin());

drop policy if exists player_photos_admin_update on storage.objects;
create policy player_photos_admin_update on storage.objects
  for update to authenticated
  using (bucket_id = 'player-photos' and public.is_admin())
  with check (bucket_id = 'player-photos' and public.is_admin());

drop policy if exists player_photos_admin_delete on storage.objects;
create policy player_photos_admin_delete on storage.objects
  for delete to authenticated using (bucket_id = 'player-photos' and public.is_admin());

-- Un jugador tambien puede subir/cambiar/borrar su propia foto de perfil,
-- siempre que la guarde dentro de una carpeta "<player_id>/..." en el bucket.
drop policy if exists player_photos_self_insert on storage.objects;
create policy player_photos_self_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'player-photos' and (storage.foldername(name))[1] = public.current_player_id()::text
  );

drop policy if exists player_photos_self_update on storage.objects;
create policy player_photos_self_update on storage.objects
  for update to authenticated
  using (bucket_id = 'player-photos' and (storage.foldername(name))[1] = public.current_player_id()::text)
  with check (bucket_id = 'player-photos' and (storage.foldername(name))[1] = public.current_player_id()::text);

drop policy if exists player_photos_self_delete on storage.objects;
create policy player_photos_self_delete on storage.objects
  for delete to authenticated using (
    bucket_id = 'player-photos' and (storage.foldername(name))[1] = public.current_player_id()::text
  );

-- ============================================================
-- STORAGE: bucket de fotos de productos de la Champa Shop
-- ============================================================

insert into storage.buckets (id, name, public)
values ('shop-photos', 'shop-photos', true)
on conflict (id) do nothing;

drop policy if exists shop_photos_public_read on storage.objects;
create policy shop_photos_public_read on storage.objects
  for select using (bucket_id = 'shop-photos');

drop policy if exists shop_photos_admin_insert on storage.objects;
create policy shop_photos_admin_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'shop-photos' and public.is_admin());

drop policy if exists shop_photos_admin_update on storage.objects;
create policy shop_photos_admin_update on storage.objects
  for update to authenticated
  using (bucket_id = 'shop-photos' and public.is_admin())
  with check (bucket_id = 'shop-photos' and public.is_admin());

drop policy if exists shop_photos_admin_delete on storage.objects;
create policy shop_photos_admin_delete on storage.objects
  for delete to authenticated using (bucket_id = 'shop-photos' and public.is_admin());

-- ============================================================
-- STORAGE: bucket de adjuntos de comunicados (PDF o imagen)
-- ============================================================

insert into storage.buckets (id, name, public)
values ('message-files', 'message-files', true)
on conflict (id) do nothing;

drop policy if exists message_files_public_read on storage.objects;
create policy message_files_public_read on storage.objects
  for select using (bucket_id = 'message-files');

drop policy if exists message_files_admin_insert on storage.objects;
create policy message_files_admin_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'message-files' and public.is_admin());

drop policy if exists message_files_admin_update on storage.objects;
create policy message_files_admin_update on storage.objects
  for update to authenticated
  using (bucket_id = 'message-files' and public.is_admin())
  with check (bucket_id = 'message-files' and public.is_admin());

drop policy if exists message_files_admin_delete on storage.objects;
create policy message_files_admin_delete on storage.objects
  for delete to authenticated using (bucket_id = 'message-files' and public.is_admin());

-- ============================================================
-- REALTIME: publica cambios en vivo de las tablas mas "compartidas"
-- (asistencia, RSVP, comunicados, alineaciones, turnos de fisio y
-- partidos), para que todos los usuarios conectados vean los cambios
-- de otros sin recargar la app.
-- ============================================================

do $$
declare
  t text;
begin
  foreach t in array array['attendance','rsvp','messages','lineups','fisio_bookings','matches'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ============================================================
-- ALARMAS DIARIAS: pg_cron llama todos los dias a las 11:00 UTC
-- (08:00 Montevideo) a la Edge Function `daily-alerts`, que revisa
-- documentacion por vencer (30 dias) y da de alta automaticamente toda
-- lesion cuya fecha de retorno ya llego (hoy o antes).
--
-- La funcion valida un secreto compartido (CRON_SECRET) en el header
-- Authorization -- no usa tu service_role key.
--
-- ACCION TUYA, una sola vez (no commitear el valor real):
-- ejecuta SOLO esta linea con el secreto que te paso aparte:
--
--   select vault.create_secret('<CRON_SECRET>', 'cron_secret');
--
-- Despues, ejecuta el resto de este archivo (incluido este bloque) con
-- normalidad: es seguro re-ejecutarlo.
-- ============================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'daily-alerts',
  '0 11 * * *',
  $$
  select net.http_post(
    url := 'https://wgmurykchdgktqvsdnxo.supabase.co/functions/v1/daily-alerts',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (
        select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'
      )
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ============================================================
-- TEMPORADA 2027: modo mantenimiento + historico por temporada
-- ============================================================
-- 1) Modo mantenimiento: una sola fila. La puede leer cualquiera (la pantalla
--    de ingreso necesita saberlo antes del login); solo el admin la modifica.
create table if not exists public.app_settings (
  id                  int primary key default 1 check (id = 1),
  maintenance         boolean not null default false,
  maintenance_message text,
  updated_at          timestamptz not null default now()
);
insert into public.app_settings (id, maintenance) values (1, false) on conflict (id) do nothing;

alter table public.app_settings enable row level security;
drop policy if exists app_settings_select on public.app_settings;
create policy app_settings_select on public.app_settings
  for select to anon, authenticated using (true);
drop policy if exists app_settings_admin_update on public.app_settings;
create policy app_settings_admin_update on public.app_settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- 2) Resumen historico de cada temporada por jugador (asistencia a practicas y
--    gimnasio). El jugador ve el suyo; el admin ve y carga todos.
create table if not exists public.player_season_stats (
  id                bigint generated always as identity primary key,
  player_id         bigint not null references public.players(id) on delete cascade,
  season            int not null,
  cat               text,
  sub               text,
  practice_present  int not null default 0,
  practice_total    int not null default 0,
  gym_present       int not null default 0,
  gym_total         int not null default 0,
  created_at        timestamptz not null default now(),
  unique (player_id, season)
);
create index if not exists player_season_stats_player_idx on public.player_season_stats (player_id);

alter table public.player_season_stats enable row level security;
drop policy if exists pss_select on public.player_season_stats;
create policy pss_select on public.player_season_stats
  for select to authenticated using (public.is_admin() or player_id = public.current_player_id());
drop policy if exists pss_admin_insert on public.player_season_stats;
create policy pss_admin_insert on public.player_season_stats
  for insert to authenticated with check (public.is_admin());
drop policy if exists pss_admin_update on public.player_season_stats;
create policy pss_admin_update on public.player_season_stats
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists pss_admin_delete on public.player_season_stats;
create policy pss_admin_delete on public.player_season_stats
  for delete to authenticated using (public.is_admin());
