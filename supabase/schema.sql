-- ============================================================================
-- KredoVault — Esquema SQL para Supabase (PostgreSQL + Row Level Security)
-- Versión: 1.0 (MVP)
-- Moneda base: COP (Pesos Colombianos)
-- ============================================================================

-- Extensión para UUIDs (habilitada por defecto en Supabase)
create extension if not exists "pgcrypto";

-- ============================================================================
-- 1. TABLA: debts (Deudas y compromisos mensuales recurrentes)
-- ============================================================================
create table if not exists public.debts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,                                  -- Nombre / Acreedor (ej. Tarjeta Nu, Crédito Moto)
  total_amount numeric(14, 2) not null check (total_amount >= 0),
  remaining_amount numeric(14, 2) not null check (remaining_amount >= 0),
  monthly_payment numeric(14, 2) not null check (monthly_payment > 0),
  due_day smallint not null check (due_day between 1 and 31),
  total_installments integer not null default 1 check (total_installments >= 1),
  paid_installments integer not null default 0 check (paid_installments >= 0),
  is_recurring boolean not null default false,         -- true si es compromiso fijo sin saldo decreciente
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_debts_user_id on public.debts(user_id);

-- ============================================================================
-- 2. TABLA: savings_goals (Alcancía Hardware / Metas PC)
-- ============================================================================
create table if not exists public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  component_name text not null,                        -- Ej. RTX 4070 Super, Ryzen 7 7800X3D
  category text not null default 'Componente',         -- GPU, CPU, RAM, Almacenamiento, Monitor, Periféricos, Otro
  target_amount numeric(14, 2) not null check (target_amount > 0),
  saved_amount numeric(14, 2) not null default 0 check (saved_amount >= 0),
  priority text not null default 'media' check (priority in ('alta', 'media', 'baja')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_savings_goals_user_id on public.savings_goals(user_id);

-- ============================================================================
-- 3. TABLA: transactions (Movimientos de ingresos y egresos)
-- ============================================================================
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('income', 'expense')),
  category text not null,                              -- Transporte, Comida, Mascota, Hogar, Deudas, Ocio, Ahorro Hardware, Salario, etc.
  amount numeric(14, 2) not null check (amount > 0),
  description text not null default '',
  date date not null default current_date,
  debt_id uuid references public.debts(id) on delete set null,
  goal_id uuid references public.savings_goals(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_transactions_user_date on public.transactions(user_id, date desc);
create index if not exists idx_transactions_user_category on public.transactions(user_id, category);

-- ============================================================================
-- 4. TRIGGER AUTOMÁTICO PARA updated_at
-- ============================================================================
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_debts_updated_at on public.debts;
create trigger trg_debts_updated_at
  before update on public.debts
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_savings_goals_updated_at on public.savings_goals;
create trigger trg_savings_goals_updated_at
  before update on public.savings_goals
  for each row execute function public.handle_updated_at();

-- ============================================================================
-- 5. ROW LEVEL SECURITY (RLS) — Aislamiento estricto por auth.users.id
-- ============================================================================
alter table public.debts enable row level security;
alter table public.savings_goals enable row level security;
alter table public.transactions enable row level security;

-- Políticas para debts
drop policy if exists "debts_select_own" on public.debts;
create policy "debts_select_own" on public.debts
  for select using (auth.uid() = user_id);

drop policy if exists "debts_insert_own" on public.debts;
create policy "debts_insert_own" on public.debts
  for insert with check (auth.uid() = user_id);

drop policy if exists "debts_update_own" on public.debts;
create policy "debts_update_own" on public.debts
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "debts_delete_own" on public.debts;
create policy "debts_delete_own" on public.debts
  for delete using (auth.uid() = user_id);

-- Políticas para savings_goals
drop policy if exists "savings_goals_select_own" on public.savings_goals;
create policy "savings_goals_select_own" on public.savings_goals
  for select using (auth.uid() = user_id);

drop policy if exists "savings_goals_insert_own" on public.savings_goals;
create policy "savings_goals_insert_own" on public.savings_goals
  for insert with check (auth.uid() = user_id);

drop policy if exists "savings_goals_update_own" on public.savings_goals;
create policy "savings_goals_update_own" on public.savings_goals
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "savings_goals_delete_own" on public.savings_goals;
create policy "savings_goals_delete_own" on public.savings_goals
  for delete using (auth.uid() = user_id);

-- Políticas para transactions
drop policy if exists "transactions_select_own" on public.transactions;
create policy "transactions_select_own" on public.transactions
  for select using (auth.uid() = user_id);

drop policy if exists "transactions_insert_own" on public.transactions;
create policy "transactions_insert_own" on public.transactions
  for insert with check (auth.uid() = user_id);

drop policy if exists "transactions_update_own" on public.transactions;
create policy "transactions_update_own" on public.transactions
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "transactions_delete_own" on public.transactions;
create policy "transactions_delete_own" on public.transactions
  for delete using (auth.uid() = user_id);
