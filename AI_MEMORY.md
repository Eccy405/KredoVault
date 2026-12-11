# AI_MEMORY.md — KredoVault (Control de Gastos, Deudas & Meta Hardware COP)

Documento vivo de arquitectura, esquema SQL, reglas de negocio y registro de avances del MVP de **KredoVault**.

---

## 1. Visión y Stack Tecnológico

- **Producto:** KredoVault — Finanzas personales mobile-first orientadas a control de flujo de caja mensual, gestión de deudas/cuotas y ahorro para hardware PC en Pesos Colombianos (`$ 150.000 COP`).
- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS v4 + Lucide React.
- **Backend / BaaS:** Supabase (PostgreSQL + Auth + Row Level Security).
- **Compatibilidad:** 100 % navegador web (PC y móvil), sin dependencias nativas del sistema operativo.
- **Sistema de Diseño (Dark Neon Purple):**
  - Fondo base: `#09090b`
  - Superficies / tarjetas: `#12101c` y bordes sutiles `rgba(168, 85, 247, 0.16)`
  - Acentos primarios: `#9333ea` (purple-600) y `#a855f7` (purple-500)
  - Formato de moneda: `$ 150.000 COP` (separador de miles con punto `.`, sin decimales en visualización principal).

---

## 2. Arquitectura del Proyecto

```text
KredoVault/
├── AI_MEMORY.md              # Memoria técnica, esquema SQL, lógica de negocio y bitácora
├── README.md                 # Documentación profesional para GitHub
├── .env.example              # Plantilla de variables de entorno de Supabase
├── supabase/
│   └── schema.sql            # Script SQL ejecutable (tablas, índices, triggers y RLS)
├── index.html                # Punto de entrada PWA/mobile-first con fuente Inter
├── src/
│   ├── main.tsx              # Bootstrap de React
│   ├── App.tsx               # Shell principal (AuthGate + Sidebar desktop + BottomNav móvil)
│   ├── index.css             # Tokens de diseño oscuro neón + utilidades Tailwind
│   ├── types/
│   │   └── database.ts       # Tipos TypeScript para Transaction, Debt, SavingsGoal y métricas
│   ├── lib/
│   │   ├── supabase.ts       # Cliente de Supabase + detección de configuración
│   │   ├── format.ts         # Formateo COP ($ 150.000 COP), fechas y exportación CSV Excel
│   │   └── storage.ts        # Capa de datos unificada (Supabase + fallback Demo local opcional)
│   ├── hooks/
│   │   └── useKredoData.ts   # Estado reactivo, CRUD, pago de cuotas y abonos a metas
│   └── components/
│       ├── AuthView.tsx          # Inicio de sesión / registro con Supabase Auth (+ modo demo)
│       ├── DashboardView.tsx     # Flujo de caja mensual, KPIs, desglose y próximos pagos
│       ├── DebtsView.tsx         # Gestión de deudas/cuotas + botón "Registrar Pago de Cuota"
│       ├── TransactionsView.tsx  # Movimientos rápidos, filtros mes/categoría y export CSV
│       └── HardwareVaultView.tsx # Alcancía Hardware PC con progreso y saldo faltante
```

---

## 3. Esquema SQL (Supabase + RLS)

El script completo y listo para copiar/pegar se encuentra en [`supabase/schema.sql`](./supabase/schema.sql).

### Tablas principales
1. **`public.debts`**:
   - `id` (`uuid`, PK), `user_id` (`uuid`, FK → `auth.users(id)` `ON DELETE CASCADE`)
   - `name` (`text`), `total_amount` (`numeric(14,2)`), `remaining_amount` (`numeric(14,2)`), `monthly_payment` (`numeric(14,2)`)
   - `due_day` (`smallint`, 1..31), `total_installments` (`integer`), `paid_installments` (`integer`)
   - `is_recurring` (`boolean`), `notes` (`text`), `created_at`, `updated_at`
2. **`public.savings_goals`**:
   - `id` (`uuid`, PK), `user_id` (`uuid`, FK → `auth.users(id)` `ON DELETE CASCADE`)
   - `component_name` (`text`), `category` (`text`), `target_amount` (`numeric(14,2)`), `saved_amount` (`numeric(14,2)`)
   - `priority` (`'alta' | 'media' | 'baja'`), `notes` (`text`), `created_at`, `updated_at`
3. **`public.transactions`**:
   - `id` (`uuid`, PK), `user_id` (`uuid`, FK → `auth.users(id)` `ON DELETE CASCADE`)
   - `type` (`'income' | 'expense'`), `category` (`text`), `amount` (`numeric(14,2)`), `description` (`text`), `date` (`date`)
   - `debt_id` (`uuid`, FK nullable → `public.debts(id)` `ON DELETE SET NULL`)
   - `goal_id` (`uuid`, FK nullable → `public.savings_goals(id)` `ON DELETE SET NULL`)
   - `created_at` (`timestamptz`)

### Seguridad (Row Level Security)
- RLS habilitado en las 3 tablas.
- Todas las operaciones (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) exigen `auth.uid() = user_id`.

---

## 4. Lógica de Negocio

### A. Flujo de Caja Mensual (Dashboard)
Para el mes seleccionado (`YYYY-MM`):
- **Ingresos del Mes:** Suma de `transactions` con `type === 'income'` dentro del mes.
- **Gastos Variables:** Suma de `transactions` con `type === 'expense'` dentro del mes que **no** corresponden a pagos de cuotas de deudas (`category !== 'Deudas'` y `debt_id === null`).
- **Compromiso Fijo en Deudas/Cuotas:** Suma de `min(monthly_payment, remaining_amount)` de todas las deudas activas (`remaining_amount > 0` o `is_recurring === true`), más cualquier pago de deuda ya registrado este mes que exceda lo proyectado.
  - Se calcula además cuánto de ese compromiso fijo **ya fue pagado este mes** (sumando las transacciones del mes con `debt_id` o `category === 'Deudas'`) vs. **pendiente por pagar**.
- **Saldo Real Libre:**
  ```text
  Saldo Real Libre = Ingresos del Mes - Gastos Variables - max(Compromiso Fijo Proyectado, Pagos de Deudas del Mes)
  ```
  > Esto evita doble conteo cuando el usuario presiona "Registrar Pago de Cuota": el compromiso fijo ya reserva la cuota del mes, y al pagarla pasa de "Pendiente" a "Pagada" sin duplicar el descuento sobre el saldo libre.

### B. Pago de Cuota de Deuda ("Registrar Pago de Cuota")
Al ejecutar el pago de una cuota sobre una deuda `d`:
1. Monto efectivo del pago: si `d.is_recurring` es `false`, `paymentAmount = Math.min(d.monthly_payment, d.remaining_amount)`; si es `true`, `paymentAmount = d.monthly_payment`.
2. Se actualiza la deuda:
   - `remaining_amount = d.is_recurring ? d.remaining_amount : Math.max(0, d.remaining_amount - paymentAmount)`
   - `paid_installments = d.paid_installments + 1`
3. Se inserta automáticamente un registro en `transactions`:
   - `type: 'expense'`
   - `category: 'Deudas'`
   - `amount: paymentAmount`
   - `description: "Cuota #<n> - <d.name>"`
   - `date: fecha actual (YYYY-MM-DD)`
   - `debt_id: d.id`

### C. Movimientos Rápidos y Exportación CSV
- Categorías de gasto: `Transporte`, `Comida`, `Mascota`, `Hogar`, `Deudas`, `Ocio`, `Ahorro Hardware`.
- Categorías de ingreso: `Salario`, `Freelance`, `Rendimientos`, `Otros Ingresos`.
- Exportación CSV compatible con Excel en español:
  - Prefijo UTF-8 BOM (`\uFEFF`) para acentos y caracteres especiales.
  - Separador `;` (estándar Excel regional) con escape de comillas y formato claro de fecha, tipo, categoría, descripción y monto numérico en COP.

### D. Alcancía Hardware
- Cada meta registra `component_name`, `category`, `target_amount` y `saved_amount`.
- Progreso: `min(100, (saved_amount / target_amount) * 100)`.
- Saldo faltante: `max(0, target_amount - saved_amount)`.
- Acción **"Abonar"**: incrementa `saved_amount` y ofrece registrar automáticamente el egreso en `transactions` bajo la categoría `Ahorro Hardware` vinculado a `goal_id`.

---

## 5. Bitácora de Avances

- **[Fase 1 — Completada]** Arquitectura del MVP diseñada y esquema SQL (`transactions`, `debts`, `savings_goals` + RLS + triggers) documentado en `AI_MEMORY.md` y creado en `supabase/schema.sql`.
- **[Fase 2 — Completada]** Proyecto Vite 6 + React 19 + TypeScript + Tailwind CSS v4 inicializado con diseño oscuro mobile-first (`#09090b`, `#12101c`, `#9333ea`, `#a855f7`).
- **[Fase 3 — Completada]** Cliente de Supabase (`src/lib/supabase.ts`), autenticación (`AuthView.tsx` con login/registro + Modo Demo local), formateador COP (`$ 150.000 COP`) y exportador CSV para Excel (`src/lib/format.ts`) implementados.
- **[Fase 4 — Completada]** Módulos del MVP construidos e integrados:
  - `DashboardView.tsx`: Flujo de caja mensual, KPIs (Ingresos, Gastos Variables, Compromiso en Deudas, Saldo Real Libre), desglose por categoría y próximos pagos.
  - `DebtsView.tsx`: Registro de deudas/compromisos y botón «Registrar Pago de Cuota» con descuento automático de saldo y creación del egreso en `transactions`.
  - `TransactionsView.tsx`: Movimientos rápidos por categoría, filtros por mes/tipo/categoría/búsqueda y exportación CSV compatible con Excel.
  - `HardwareVaultView.tsx`: Alcancía Hardware PC con barra de progreso, saldo faltante y abonos rápidos vinculados a `Ahorro Hardware`.
- **[Fase 5 — Completada]** `npm run build` (`tsc -b && vite build`) verificado sin errores, `README.md` profesional creado y repositorio listo para `git push` a GitHub.
