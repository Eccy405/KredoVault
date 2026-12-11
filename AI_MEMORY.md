# AI_MEMORY.md — KredoVault (Control de Gastos, Deudas & Meta Hardware COP)

Documento vivo de arquitectura, esquema real en Supabase (`kv_*`), reglas de negocio y registro de avances de **KredoVault**.

---

## 1. Identidad, Visión y Stack Tecnológico

- **Identidad independiente:** `KredoVault` (Control de Gastos, Deudas, Mensualidades & Meta Hardware en COP).
- **Frontend:** React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + Lucide React.
- **Backend / Persistencia:** 100 % directo contra **Supabase** (PostgreSQL + Auth + Row Level Security), sin estado local de respaldo ni dependencias nativas.
- **Variables de entorno:** `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (leídas vía `import.meta.env`, con `.env` ignorado en `.gitignore` y documentado en `.env.example`).
- **Sistema de Diseño (Dark Neon Purple):**
  - Fondo base: `#09090b`
  - Superficies / tarjetas: `#12101c`
  - Acentos púrpura neón: `#9333ea` y `#a855f7`
  - Moneda colombiana: `$ 150.000 COP`

---

## 2. Tablas Reales en Supabase (`public.kv_*`)

El proyecto consume exclusivamente las cuatro tablas ya creadas en `public` con políticas RLS y permisos `GRANT` activos. Cada `INSERT` obtiene el `user_id` desde la sesión activa (`supabase.auth.getUser()`).

1. **`public.kv_transactions`**
   - Columnas: `id`, `user_id`, `type` (`'income' | 'expense'`), `category`, `description`, `amount`, `date` (`YYYY-MM-DD`), `debt_id` (UUID nullable), `created_at`.
2. **`public.kv_debts`** *(Créditos, tarjetas y préstamos con saldo decreciente y cuotas finitas)*
   - Columnas: `id`, `user_id`, `name`, `creditor`, `total_amount`, `remaining_amount`, `monthly_payment`, `total_installments`, `paid_installments`, `due_day` (1–31), `status` (`'active' | 'paid'`), `created_at`.
3. **`public.kv_subscriptions`** *(Mensualidades, suscripciones y servicios recurrentes sin saldo total)*
   - Columnas: `id`, `user_id`, `name`, `category` (`Suscripciones`, `Servicios`, `Telefonía/Internet`, `Membresías`, `Otros`), `monthly_amount`, `billing_day` (1–31), `billing_cycle` (`'monthly' | 'yearly'`), `is_active` (`boolean`), `created_at`.
4. **`public.kv_savings_goals`** *(Alcancía Hardware PC)*
   - Columnas: `id`, `user_id`, `title`, `target_amount`, `current_amount`, `reference_url`, `created_at`.

---

## 3. Arquitectura del Proyecto

```text
KredoVault/
├── AI_MEMORY.md                  # Memoria técnica, esquema kv_* y bitácora
├── README.md                     # Documentación profesional para GitHub
├── .env.example                  # Plantilla VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
├── index.html                    # Punto de entrada mobile-first (KredoVault)
├── src/
│   ├── main.tsx                  # Bootstrap de React
│   ├── App.tsx                   # Shell principal (AuthGate + Sidebar desktop + BottomNav 5 tabs)
│   ├── index.css                 # Tokens oscuros neón + utilidades Tailwind
│   ├── types/
│   │   └── database.ts           # Interfaces exactas: KvTransaction, KvDebt, KvSubscription, KvSavingsGoal
│   ├── lib/
│   │   ├── supabase.ts           # Cliente Supabase con import.meta.env
│   │   ├── format.ts             # Formato COP, cuenta regresiva billing_day y exportación CSV Excel
│   │   └── storage.ts            # Consultas directas CRUD a kv_transactions, kv_debts, kv_subscriptions, kv_savings_goals
│   ├── hooks/
│   │   └── useKredoData.ts       # Estado reactivo, métricas mensuales y acciones de negocio
│   └── components/
│       ├── AuthView.tsx          # Inicio de sesión / registro con Supabase Auth
│       ├── DashboardView.tsx     # Flujo de caja mensual (Deudas vs Mensualidades separadas)
│       ├── DebtsView.tsx         # Créditos/préstamos (kv_debts) + "Registrar Pago de Cuota"
│       ├── SubscriptionsView.tsx # Mensualidades/suscripciones (kv_subscriptions) + "Registrar Pago del Mes"
│       ├── TransactionsView.tsx  # Movimientos rápidos en kv_transactions + CSV Excel
│       └── HardwareVaultView.tsx # Alcancía Hardware en kv_savings_goals
```

---

## 4. Lógica de Negocio

### A. Flujo de Caja Mensual (Dashboard)
Para el mes seleccionado (`YYYY-MM`):
- **Ingresos del Mes:** Suma de `kv_transactions` con `type === 'income'`.
- **Gastos Variables:** Suma de `kv_transactions` con `type === 'expense'` que no corresponden ni a deudas (`category !== 'Deudas'` y `debt_id === null`) ni a mensualidades/suscripciones.
- **Cuotas de Deudas (`kv_debts`):** Pagos de deuda ya registrados este mes + cuotas pendientes de deudas activas (`status === 'active'` y `remaining_amount > 0`) aún no pagadas en el mes.
- **Mensualidades Activas (`kv_subscriptions`):** Pagos de mensualidades ya registrados este mes + `monthly_amount` de mensualidades activas (`is_active === true`) aún no pagadas en el mes.
- **Saldo Real Libre:**
  ```text
  Saldo Real Libre = Ingresos del Mes - Gastos Variables - Cuotas de Deudas (kv_debts) - Mensualidades Activas (kv_subscriptions)
  ```
  > Al registrar el pago de una cuota o mensualidad en el mes, el monto pasa de «Pendiente» a «Pagado» sin descontarse doblemente del Saldo Real Libre.

### B. Pago de Cuota (`kv_debts` → `kv_transactions`)
Al presionar **"Registrar Pago de Cuota"** sobre una deuda activa `d`:
1. `effectiveAmount = Math.min(d.monthly_payment, d.remaining_amount)`
2. Actualiza `public.kv_debts`: `remaining_amount`, `paid_installments + 1`, y `status = 'paid'` si `remaining_amount <= 0`.
3. Inserta automáticamente en `public.kv_transactions` vinculando `debt_id`.

### C. Pago Mensual de Suscripción (`kv_subscriptions` → `kv_transactions`)
Al presionar **"Registrar Pago del Mes"** sobre una mensualidad activa `s`:
1. Inserta automáticamente un egreso en `public.kv_transactions` con `category = s.category`, `amount = s.monthly_amount`, `description = "Mensualidad: <s.name>"`, `date = hoy` y `debt_id = null`.
2. No descuenta ningún saldo total por ser un cobro recurrente.
3. Permite pausar/reactivar (`is_active`) para excluir o incluir temporalmente el cobro del Saldo Real Libre.

### D. Alcancía Hardware (`kv_savings_goals`)
- Registra `title`, `target_amount`, `current_amount` y `reference_url` opcional.
- Acción **"Abonar"**: incrementa `current_amount` y opcionalmente inserta el egreso en `kv_transactions` bajo la categoría `Ahorro Hardware`.

---

## 5. Bitácora de Avances

- **[v1.0 — MVP Base]** Estructura inicial Vite + React + TypeScript + Tailwind CSS, módulos Dashboard, Deudas, Movimientos Rápidos y Alcancía Hardware.
- **[v1.1 — Integración Real `kv_*` e Identidad `KredoVault`]** Persistencia directa contra `public.kv_transactions`, `public.kv_debts` y `public.kv_savings_goals` con `supabase.auth.getUser()` en cada `INSERT`.
- **[v1.2 — Separación de Deudas y Mensualidades (`kv_subscriptions`)]**
  - Separado conceptual y visualmente **"Deudas y Cuotas"** (`kv_debts`, créditos con cuotas finitas) del nuevo módulo independiente **"Mensualidades"** (`kv_subscriptions`, cobros recurrentes).
  - Nueva vista `SubscriptionsView.tsx` con KPIs (Total Mensualidades Activas, Proyección Anual, Cantidad Activa), CRUD completo (crear, editar, pausar/reactivar, eliminar), cuenta regresiva de días hasta `billing_day` y botón **"Registrar Pago del Mes"**.
  - Actualizado `DashboardView.tsx` y `useKredoData.ts` para desglosar Deudas vs. Mensualidades en el cálculo del **Saldo Real Libre**.
