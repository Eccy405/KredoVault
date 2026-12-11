# AI_MEMORY.md — KredoVault (Control de Gastos, Deudas & Meta Hardware COP)

Documento vivo de arquitectura, esquema real en Supabase (`kv_*`), reglas de negocio y registro de avances de **KredoVault**.

---

## 1. Identidad, Visión y Stack Tecnológico

- **Identidad independiente:** `KredoVault` (Control de Gastos, Deudas & Meta Hardware en COP).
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

El proyecto consume exclusivamente las tres tablas ya creadas en `public` con políticas RLS activas. Cada `INSERT` obtiene el `user_id` desde la sesión activa (`supabase.auth.getUser()`).

1. **`public.kv_transactions`**
   - Columnas: `id`, `user_id`, `type` (`'income' | 'expense'`), `category`, `description`, `amount`, `date` (`YYYY-MM-DD`), `debt_id` (UUID nullable), `created_at`.
2. **`public.kv_debts`**
   - Columnas: `id`, `user_id`, `name`, `creditor`, `total_amount`, `remaining_amount`, `monthly_payment`, `total_installments`, `paid_installments`, `due_day` (1–31), `status` (`'active' | 'paid'`), `created_at`.
3. **`public.kv_savings_goals`**
   - Columnas: `id`, `user_id`, `title`, `target_amount`, `current_amount`, `reference_url`, `created_at`.

---

## 3. Arquitectura del Proyecto

```text
KredoVault/
├── AI_MEMORY.md                # Memoria técnica, esquema kv_* y bitácora
├── README.md                   # Documentación profesional para GitHub
├── .env.example                # Plantilla VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
├── index.html                  # Punto de entrada mobile-first (KredoVault)
├── src/
│   ├── main.tsx                # Bootstrap de React
│   ├── App.tsx                 # Shell principal (AuthGate + Sidebar desktop + BottomNav móvil)
│   ├── index.css               # Tokens oscuros neón + utilidades Tailwind
│   ├── types/
│   │   └── database.ts         # Interfaces exactas: KvTransaction, KvDebt, KvSavingsGoal
│   ├── lib/
│   │   ├── supabase.ts         # Cliente Supabase con import.meta.env
│   │   ├── format.ts           # Formato COP ($ 150.000 COP) y exportación CSV Excel
│   │   └── storage.ts          # Consultas directas CRUD a kv_transactions, kv_debts, kv_savings_goals
│   ├── hooks/
│   │   └── useKredoData.ts     # Estado reactivo, métricas mensuales y acciones de negocio
│   └── components/
│       ├── AuthView.tsx          # Inicio de sesión / registro con Supabase Auth
│       ├── DashboardView.tsx     # Flujo de caja mensual, KPIs y desglose
│       ├── DebtsView.tsx         # Gestión de kv_debts + "Registrar Pago de Cuota"
│       ├── TransactionsView.tsx  # Movimientos rápidos en kv_transactions + CSV Excel
│       └── HardwareVaultView.tsx # Alcancía Hardware en kv_savings_goals
```

---

## 4. Lógica de Negocio

### A. Flujo de Caja Mensual (Dashboard)
Para el mes seleccionado (`YYYY-MM`):
- **Ingresos del Mes:** Suma de `kv_transactions` con `type === 'income'`.
- **Gastos Variables:** Suma de `kv_transactions` con `type === 'expense'` que no corresponden a pagos de deudas (`category !== 'Deudas'` y `debt_id === null`).
- **Compromiso en Deudas:** Pagos de deuda ya registrados este mes (`paidDebtThisMonth`) + cuotas pendientes de `kv_debts` con `status === 'active'` y `remaining_amount > 0` que aún no han sido pagadas en el mes.
- **Saldo Real Libre:** `Ingresos del Mes - Gastos Variables - Compromiso en Deudas` (evita doble conteo al pagar cuotas).

### B. Pago de Cuota (`kv_debts` → `kv_transactions`)
Al presionar **"Registrar Pago de Cuota"** sobre una deuda activa `d`:
1. `effectiveAmount = Math.min(d.monthly_payment, d.remaining_amount)`
2. Se actualiza `public.kv_debts`:
   - `remaining_amount = Math.max(0, d.remaining_amount - effectiveAmount)`
   - `paid_installments = d.paid_installments + 1`
   - `status = nextRemaining <= 0 ? 'paid' : 'active'`
3. Se inserta automáticamente en `public.kv_transactions` con `user_id` de `supabase.auth.getUser()`:
   - `type: 'expense'`, `category: 'Deudas'`, `amount: effectiveAmount`, `description: "Cuota #<n> - <d.name> (<d.creditor>)"`, `date: hoy (YYYY-MM-DD)`, `debt_id: d.id`.

### C. Alcancía Hardware (`kv_savings_goals`)
- Registra `title`, `target_amount`, `current_amount` y `reference_url` opcional.
- Progreso: `min(100, (current_amount / target_amount) * 100)` y saldo faltante `max(0, target_amount - current_amount)`.
- Acción **"Abonar"**: actualiza `current_amount` en `kv_savings_goals` y opcionalmente inserta el egreso en `kv_transactions` bajo la categoría `Ahorro Hardware`.

---

## 5. Bitácora de Avances

- **[v1.0 — MVP Base]** Estructura inicial Vite + React + TypeScript + Tailwind CSS, módulos Dashboard, Deudas, Movimientos Rápidos y Alcancía Hardware.
- **[v1.1 — Integración Real `kv_*` e Identidad `KredoVault`]**
  - Identidad consolidada como **KredoVault** en toda la interfaz, encabezados, `index.html` y documentación.
  - Eliminado el estado local de demostración: toda la persistencia se ejecuta directamente contra `public.kv_transactions`, `public.kv_debts` y `public.kv_savings_goals`.
  - Cada `INSERT` obtiene `user_id` desde `supabase.auth.getUser()` para cumplir estrictamente con RLS.
  - Tipos TypeScript (`KvTransaction`, `KvDebt`, `KvSavingsGoal`) y formularios alineados 100 % a las columnas reales (`creditor`, `status`, `title`, `current_amount`, `reference_url`).
  - Pago de cuotas actualizado para cambiar `status` a `'paid'` automáticamente cuando `remaining_amount <= 0` y enlazar `debt_id` en `kv_transactions`.
