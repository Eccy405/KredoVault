# AI_MEMORY.md — KredoVault (Control de Gastos, Deudas, Mensualidades, Salario, Ahorros & Metas COP)

Documento vivo de arquitectura, esquema real en Supabase (`kv_*`), reglas de negocio y registro de avances de **KredoVault**.

---

## 1. Identidad, Visión y Stack Tecnológico

- **Identidad independiente:** `KredoVault` (Control de Gastos, Deudas, Mensualidades, Salario, Ahorros y Metas en COP).
- **Frontend:** React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + Lucide React + PWA instalable.
- **Backend / Persistencia:** 100 % directo contra **Supabase** (PostgreSQL + Auth + Row Level Security), sin estado local de respaldo ni dependencias nativas.
- **Variables de entorno:** `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (leídas vía `import.meta.env`, con `.env` ignorado en `.gitignore` y documentado en `.env.example`).
- **Sistema de Diseño (Dark Neon Purple):**
  - Fondo base: `#09090b`
  - Superficies / tarjetas: `#12101c`
  - Acentos púrpura neón: `#9333ea` y `#a855f7`
  - Moneda colombiana: `$ 150.000 COP`

---

## 2. Tablas Reales en Supabase (`public.kv_*`)

El proyecto consume exclusivamente las siete tablas ya creadas en `public` con políticas RLS y permisos `GRANT` activos. Cada `INSERT`/`UPSERT` obtiene `user_id` desde `supabase.auth.getUser()`.

1. **`public.kv_user_balances`** *(Saldo base real y Fondo de Ahorros General)*
   - Columnas: `id`, `user_id` (unique), `initial_balance` (`BIGINT`), `savings_balance` (`BIGINT`), `updated_at`.
   - Persistencia mediante `upsert` con `onConflict: 'user_id'`.
2. **`public.kv_transactions`**
   - Columnas: `id`, `user_id`, `type` (`'income' | 'expense'`), `category`, `description`, `amount`, `date` (`YYYY-MM-DD`), `debt_id` (UUID nullable), `created_at`.
3. **`public.kv_debts`** *(Créditos, tarjetas y préstamos con saldo decreciente, cuotas finitas y periodo de gracia)*
   - Columnas: `id`, `user_id`, `name`, `creditor`, `total_amount`, `remaining_amount`, `monthly_payment`, `total_installments`, `paid_installments`, `due_day` (1–31), `status` (`'active' | 'paid'`), `first_payment_date` (`YYYY-MM-DD` nullable), `created_at`.
4. **`public.kv_subscriptions`** *(3 grupos sobre la misma tabla + precio promocional temporal)*
   - Columnas: `id`, `user_id`, `name`, `category` (`Casa`, `Servicios Públicos`, `Servicios`, `Combo Celular + Internet/TV`, `Plan Celular`, `Internet / TV Hogar`, `Telefonía/Internet`, `Suscripciones`, `Membresías`, `Otros`), `monthly_amount`, `billing_day` (1–31), `billing_cycle` (`'monthly' | 'yearly' | 'biweekly' | 'payday'`), `is_active` (`boolean`), `promo_amount` (`BIGINT` nullable), `promo_end_date` (`YYYY-MM-DD` nullable), `created_at`.
5. **`public.kv_salary_config`** *(Configuración de salario con base salarial, auxilio de transporte, descuentos de nómina, arrastre mensual y calendario de días no hábiles)*
   - Columnas: `id`, `user_id` (unique), `monthly_amount` (`BIGINT`, salario básico), `transport_allowance` (`BIGINT`, auxilio de transporte / no salarial), `payment_frequency` (`'biweekly' | 'monthly'`), `pay_days` (`number[]`), `exclude_saturdays` (`boolean`), `exclude_sundays` (`boolean`), `non_working_dates` (`string[]`), `shift_rule` (`'previous' | 'next'`), `auto_register` (`boolean`), `deductions` (`JSONB` — `SalaryDeduction[]`), `updated_at`.
6. **`public.kv_savings_goals`** *(Metas Personales de cualquier tipo)*
   - Columnas: `id`, `user_id`, `title`, `target_amount`, `current_amount`, `reference_url`, `created_at`.
7. **`public.kv_loans_given`** *(Me deben — Préstamos otorgados a amigos o familiares)*
   - Columnas: `id`, `user_id`, `borrower_name`, `description` (nullable), `total_amount` (`BIGINT`), `remaining_amount` (`BIGINT`), `loan_date` (`YYYY-MM-DD`), `due_date` (`YYYY-MM-DD` nullable), `status` (`'active' | 'paid'`), `created_at`.

---

## 3. Arquitectura del Proyecto

```text
KredoVault/
├── AI_MEMORY.md                    # Memoria técnica, esquema kv_* y bitácora
├── README.md                       # Documentación profesional e instalación PWA
├── vercel.json                     # Rewrites SPA excluyendo PWA/assets + headers no-cache/CSP
├── public/
│   ├── manifest.webmanifest        # Manifiesto PWA standalone
│   ├── sw.js                       # Service Worker network-first (Supabase-safe)
│   └── icons/                      # icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png, icon.svg
├── src/
│   ├── App.tsx                     # Shell 6 tabs (Inicio, Deudas, Mensual, Salario, Movim., Ahorros)
│   ├── types/database.ts           # Interfaces exactas de las 6 tablas kv_*
│   ├── lib/
│   │   ├── supabase.ts             # Cliente Supabase (import.meta.env)
│   │   ├── storage.ts              # Consultas directas CRUD/upsert a kv_* con RLS
│   │   ├── salary.ts               # Motor de días hábiles, fin de mes y próximo pago
│   │   └── format.ts               # Formato COP, días hasta cobro y CSV Excel
│   ├── hooks/
│   │   ├── useKredoData.ts         # Estado reactivo, Saldo Actual, auto-registro salarial y ahorros
│   │   └── usePwaInstall.ts        # Captura beforeinstallprompt y modo standalone
│   └── components/
│       ├── AuthView.tsx            # Login / Registro Supabase Auth
│       ├── DashboardView.tsx       # Saldo Actual, Próximo Pago Más Cercano y KPIs clicables
│       ├── DebtsView.tsx           # Deudas y Cuotas (kv_debts)
│       ├── SubscriptionsView.tsx   # Mensualidades y Suscripciones (kv_subscriptions)
│       ├── SalaryView.tsx          # Salario y calendario interactivo de días no hábiles
│       ├── TransactionsView.tsx    # Movimientos rápidos, filtros inteligentes y CSV Excel
│       └── SavingsAndGoalsView.tsx # Ahorro General (kv_user_balances) + Metas Personales (kv_savings_goals)
```

---

## 4. Lógica de Negocio

### A. Saldo Actual Real y Saldo Proyectado (`public.kv_user_balances`)
- **Saldo Base (`initial_balance`):** configurable y editable directamente desde el Dashboard (*«Ajustar saldo base»*) para registrar dinero previo sin crear ingresos ficticios.
- **Saldo Actual (Dinero disponible hoy):**
  ```text
  Saldo Actual = initial_balance + Total Ingresos registrados (kv_transactions) - Total Gastos registrados (kv_transactions)
  ```
- **Saldo Proyectado tras compromisos del mes:**
  ```text
  Saldo Proyectado = Saldo Actual - Cuotas de Deudas pendientes del mes - Mensualidades Activas pendientes del mes
  Con próximo salario del mes = Saldo Proyectado + Salarios netos aún no registrados en el mes
  ```

### B. Bloque Prioritario: «Próximo Pago Más Cercano»
- Combina mensualidades activas (`kv_subscriptions`) y cuotas de deudas activas (`kv_debts`) aún no pagadas en el mes seleccionado.
- Ordena por cercanía según `getDaysUntilBillingDay` y muestra nombre, monto exacto en COP, días restantes (`Hoy`, `Mañana`, `En N días`), indicador de cobertura frente al **Saldo Actual** y botón rápido **«Pagar ahora»** (`e.stopPropagation()`).

### C. Ahorros y Metas (Reemplazo de «Alcancía Hardware»)
- **Fondo de Ahorros General (`kv_user_balances.savings_balance`):** ahorro libre con botones **«+ Sumar a ahorros»** y **«- Retirar de ahorros»**, con opción de registrar el movimiento en `kv_transactions` (`Ahorro / Metas` o `Otros Ingresos`).
- **Metas Personales (`kv_savings_goals`):** metas abiertas de cualquier tipo (viajes, emergencias, estudios, tecnología, moto, etc.) con barra de progreso, saldo faltante y abono opcionalmente vinculado a `Ahorro / Metas`.

### D. Salario y Días Hábiles (`src/lib/salary.ts`)
- Fin de mes (`31`) ajustado a `28`/`29`/`30`/`31`, desplazamiento automático al día hábil anterior/siguiente evitando sábados, domingos y `non_working_dates`, y auto-registro mensual sin duplicados.

---

## 5. Configuración PWA, Vercel y Mobile-First
- PWA instalable (`manifest.webmanifest`, íconos PNG/SVG, `sw.js` *network-first* sin cachear `supabase.co`, `usePwaInstall` con botón *«Instalar App»*).
- `vercel.json` con rewrite SPA excluyendo assets/PWA, `no-cache` en SW/manifiesto y CSP compatible con Supabase.
- Mobile-first 360px–430px: barra inferior de 6 pestañas con `env(safe-area-inset-bottom)`, `min-h-[44px]`, inputs `16px` en móvil, `inputMode="numeric"` y `overflow-x: hidden`.

---

## 6. Bitácora de Avances

- **[v1.0 — MVP Base]** Dashboard, Deudas, Movimientos Rápidos y Alcancía Hardware.
- **[v1.1 — Integración Real `kv_*` e Identidad `KredoVault`]** Persistencia directa contra `kv_transactions`, `kv_debts` y `kv_savings_goals`.
- **[v1.2 — Mensualidades (`kv_subscriptions`)]** Separación de Deudas vs. Mensualidades/Suscripciones.
- **[v1.3 — Dashboard Interactivo y Salario (`kv_salary_config`)]** Navegación con filtros iniciales y motor de días hábiles con calendario de festivos.
- **[v1.4 — PWA Instalable, Vercel y Pulido Mobile-First]** Manifiesto, íconos, Service Worker, `vercel.json` y ergonomía táctil 360px–430px.
- **[v1.5 — Saldo Actual (`kv_user_balances`), Próximo Pago Más Cercano y «Ahorros y Metas»]**
  - Integrada tabla `public.kv_user_balances` (`initial_balance`, `savings_balance`) con ajuste de saldo base desde el Dashboard.
  - Nuevo bloque prioritario **«Próximo Pago Más Cercano»** combinando mensualidades y deudas pendientes con cobertura en tiempo real y pago en un toque.
  - Reemplazada «Alcancía Hardware» por **«Ahorros y Metas»** (`SavingsAndGoalsView.tsx`), separando el **Fondo de Ahorros General** de las **Metas Personales**, y actualizada la categoría a `Ahorro / Metas`.
- **[v1.6 — Categoría `Casa` y Ciclos `Quincenal` / `Cada día de pago` en Mensualidades]**
  - Agregada la categoría `Casa` (con badge púrpura e ícono de hogar) en `SUBSCRIPTION_CATEGORIES` y `SubscriptionsView.tsx`.
  - Extendido `billing_cycle` en `kv_subscriptions` con `'biweekly'` (*Quincenal*: días 15 y 30/fin de mes) y `'payday'` (*Cada día de pago*: sincronizado con los días hábiles del módulo Salario), manteniendo compatibilidad total con `'monthly'` y `'yearly'`.
  - Creado helper compartido `src/lib/subscriptions.ts` para equivalentes mensuales (`monto * 2`), proyección anual (`monto * 24`), conteo de pagos realizados en el mes (`X / 2`) y fecha exacta del próximo cobro en `SubscriptionsView.tsx`, `useKredoData.ts` y el bloque **Próximo Pago Más Cercano** de `DashboardView.tsx`.
- **[v1.7 — Navegación Sincronizada con URL e Historial del Navegador]**
  - Creado mapeador de rutas `src/lib/routes.ts` y sincronización con `window.history.pushState` / `replaceState` y `popstate` en `src/App.tsx` para todas las secciones: `/dashboard` (defecto desde `/`), `/deudas`, `/mensualidades`, `/salario`, `/movimientos` (con query params opcionales `?type=...&category=...`) y `/ahorros`.
  - Estado inicial leído sincrónicamente desde `window.location` para evitar parpadeos o redirecciones forzadas al Dashboard al recargar (F5) o durante la verificación de sesión de Supabase Auth, y soporte completo de botones/gestos Atrás y Adelante en PC y PWA móvil.
  - Verificada la regla de reescritura SPA en `vercel.json` (`/((?!assets/|icons/|manifest\.webmanifest|sw\.js).*)` → `/index.html`) para recargas directas sin errores 404.
- **[v1.8 — Cálculo Automático de Cuotas en Formulario de Deudas (`DebtsView.tsx`)]**
  - Cálculo en tiempo real de `Total de cuotas` (`Math.ceil(montoTotal / cuotaMensual)`) y `Cuotas ya pagadas` (`Math.floor((montoTotal - saldoPendiente) / cuotaMensual)`, asumiendo `0` si el saldo pendiente está vacío) al ingresar montos en el formulario de deudas.
  - Soporte de edición manual opcional (override) con etiqueta *«Calculado automáticamente»*, botón *«Recalcular»* y barra resumen en vivo con cuotas totales, pagadas y faltantes.
- **[v1.9 — Deuda Total Pendiente (`remaining_amount`) en Dashboard (`DashboardView.tsx` y `useKredoData.ts`)]**
  - Expuesto `totalDebtRemaining` en `useKredoData.ts` (suma de `remaining_amount` de todas las deudas activas) manteniendo intacto el flujo de caja mensual proyectado.
  - Tarjeta KPI de Deudas y panel «Cuotas de Deudas Activas» actualizados para mostrar tanto la cuota del mes como la deuda total pendiente (`Deuda total: $ ...`), además del saldo pendiente individual, progreso de cuotas (`paid / total`) y mini barra de progreso por fila.
- **[v1.10 — Identidad Pública Neutra «EccyPlan» y Metadatos Anti-Falsos Positivos]**
  - Renombrada la identidad pública visible a **EccyPlan — Organizador Personal** en `index.html`, `public/manifest.webmanifest`, `src/App.tsx`, `src/components/AuthView.tsx` y `README.md`.
  - Añadidas etiquetas Open Graph (`og:type`, `og:title`, `og:description`) y Twitter Card con descripciones neutras (*«Organizador personal de calendario, recordatorios y seguimiento diario.»*) para evitar falsos positivos de filtros antiphishing al compartir el enlace, manteniendo intactas las tablas `kv_*`, rutas y lógica interna.
- **[v1.11 — Módulo «Me deben» (`public.kv_loans_given`) en Sub-pestaña de Deudas]**
  - Agregados tipo `KvLoanGiven`, CRUD directo contra `public.kv_loans_given` y acciones `addLoanGiven`, `recordLoanRepayment` y `removeLoanGiven` en `useKredoData.ts`, con opciones para descontar del Saldo Actual al prestar (`Préstamo otorgado`) o sumar al Saldo Actual al recibir abonos (`Préstamo cobrado`).
  - Integrada sub-navegación interna **«Lo que debo»** / **«Me deben»** dentro de `DebtsView.tsx` sincronizada con `/deudas?tab=me-deben` (sin añadir una 7ª pestaña a la barra móvil), con tarjetas resumen, alerta de vencimiento y formulario inline de abonos parciales o totales.
  - Expuesto `totalOwedToMe` en el Dashboard mediante píldora discreta **`Me deben: $ ... COP`** (sin sumarlo nunca al Saldo Actual ni al Proyectado) que redirige directamente a `/deudas?tab=me-deben`.
- **[v1.12 — Separación Visual y Lógica de «Aporte a la Casa» vs. «Suscripciones» (`kv_subscriptions`)]**
  - Divididos los cálculos en `useKredoData.ts` usando la misma tabla `public.kv_subscriptions` filtrada por `category === 'Casa'` (`houseMonthlyTotal`, `housePaidThisMonth`, `housePendingThisMonth`) vs. `category !== 'Casa'` (`subscriptionsMonthlyTotal`, `subscriptionsPaidThisMonth`, `subscriptionsPendingThisMonth`), manteniendo ambos descontados del **Saldo Proyectado**.
  - Actualizado `DashboardView.tsx`: píldoras separadas en Hero (`Deudas`, `Casa`, `Suscripciones`, `Me deben`), tarjetas KPI independientes para **Aporte a la Casa** y **Suscripciones / Mensualidades**, badge `Casa` / `Mensualidad` / `Deuda` en **Próximo Pago Más Cercano**, y sección propia de **Aporte a la Casa** separada de **Suscripciones Activas**.
  - Agregadas sub-pestañas en `SubscriptionsView.tsx` sincronizadas con `/mensualidades?tab=suscripciones` y `/mensualidades?tab=casa` (con KPIs exclusivos y preselección automática de `Casa` + ciclo `'payday'` al crear un nuevo aporte).
- **[v1.13 — Descuentos de Nómina y Salario Neto Real (`kv_salary_config.deductions`)]**
  - Agregado tipo `SalaryDeduction` (`id`, `name`, `type: 'percentage' | 'fixed'`, `value`) y columna `deductions` en `KvSalaryConfig` y `upsertKvSalaryConfig` (con fallback seguro a `[]`).
  - Motor `calculateSalaryBreakdown` en `src/lib/salary.ts` que calcula Salario Bruto, Total Descuentos, Salario Neto Real Mensual y Neto por Quincena/Periodo; `calculateMonthlySalaryPayments` ahora propaga el **Salario Neto Real** al auto-registro, registro manual, listado mensual y banner de próximo pago en el Dashboard sin alterar ingresos históricos.
  - Nueva tarjeta **Resumen de Nómina (Bruto vs. Neto)** y sección **Descuentos de nómina (Empresa)** en `SalaryView.tsx` con botones rápidos de 1 clic para Colombia (**+ Salud (4 %)** y **+ Pensión (4 %)**) y formulario para descuentos porcentuales o fijos.
- **[v1.14 — Reorganización de Mensualidades en 3 Grupos Financieros (`kv_subscriptions`)]**
  - Agregado helper `getSubscriptionGroup(category)` en `src/lib/subscriptions.ts` clasificando en `'casa'` (`Casa`, `Servicios Públicos`, legacy `Servicios`), `'conectividad'` (`Combo Celular + Internet/TV`, `Plan Celular`, `Internet / TV Hogar`, legacy `Telefonía/Internet`) y `'suscripciones'` (`Suscripciones`, `Membresías`, `Otros`), sin tablas nuevas.
  - Expuestos totales independientes en `useKredoData.ts` (`houseMonthlyTotal`, `connectivityMonthlyTotal`, `subscriptionsMonthlyTotal` + pagado/pendiente por grupo) manteniendo el **Saldo Proyectado** y **Próximo Pago Más Cercano** sincronizados.
  - Actualizado `SubscriptionsView.tsx` con 3 sub-pestañas responsivas (`/mensualidades?tab=suscripciones`, `?tab=casa`, `?tab=conectividad`), badge visual de **Combo Celular + Internet/TV** y defaults contextuales; equilibrado `DashboardView.tsx` con 6 tarjetas KPI (2x3) y bloques dedicados por grupo.
- **[v1.15 — Regla Laboral Colombiana: Salario Básico + Auxilio de Transporte (`kv_salary_config.transport_allowance`)]**
  - Agregada columna `transport_allowance` en `KvSalaryConfig` y `upsertKvSalaryConfig` (fallback `0`) separando `monthly_amount` (Salario Básico / Base Salarial) de `transport_allowance` (Auxilio de Transporte / No salarial).
  - Corregido `calculateSalaryBreakdown` en `src/lib/salary.ts`: Total Devengado = `monthly_amount + transport_allowance`; descuentos porcentuales (Salud 4 %, Pensión 4 %, etc.) aplicados **exclusivamente sobre `monthly_amount`**; Neto Real Mensual = `max(0, Total Devengado - Total Deducciones)` dividido exactamente en 2 quincenas cuando es `biweekly`.
  - Actualizado `SalaryView.tsx` con campos separados de Salario Básico y Auxilio de Transporte, y tarjeta resumen mostrando Total Devengado (`Básico + Auxilio`), Descuentos Empresa (`Calculado sobre básico`) y Salario Neto Real por mes y por quincena.
- **[v1.16 — Tarjeta «Total Acumulado de Gastos del Mes» en Dashboard (`DashboardView.tsx` y `useKredoData.ts`)]**
  - Expuestos `totalMonthlyExpenses`, `totalExpensesPaidThisMonth` y `totalExpensesPendingThisMonth` en `useKredoData.ts` sumando gastos variables + deudas + casa y servicios + telefonía/internet + suscripciones del mes sin doble conteo.
  - Agregada tarjeta destacada de ancho completo sobre la grilla 3×2 de KPIs en `DashboardView.tsx` mostrando el total acumulado, pagado hasta hoy, pendiente del mes y barra de porcentaje de ejecución, clicable hacia `/movimientos?type=expense`.
- **[v1.17 — Periodo de Gracia en Deudas (`kv_debts.first_payment_date`) y Precio Promocional Temporal en Mensualidades (`kv_subscriptions.promo_amount` / `promo_end_date`)]**
  - **Periodo de gracia en Deudas:** agregado `first_payment_date` y edición de deudas en `DebtsView.tsx` (con atajos `+1 mes`, `+3 meses`, `+6 meses` y badge *«En periodo de gracia · Empieza el ...»*). Mientras `first_payment_date` sea posterior al mes seleccionado, la deuda suma en `Deuda total pendiente` (`totalDebtRemaining`) pero NO suma en cuota del mes, gastos acumulados, Saldo Proyectado ni Próximo Pago Más Cercano.
  - **Precio promocional temporal en Mensualidades:** agregados `promo_amount`, `promo_end_date` y helper central `getEffectiveSubscriptionAmount(sub, referenceDate)` en `src/lib/subscriptions.ts`. Todos los KPIs, el Saldo Proyectado, el Próximo Pago Más Cercano y el registro de pagos cobran el monto promocional mientras esté vigente y pasan automáticamente al precio completo al vencer, mostrando badge *«Promo hasta [mes/año] · Luego $ ...»* (en ámbar cuando faltan ≤ 30 días).
- **[v1.18 — Calendario Oficial de Festivos de Colombia Automático (`src/lib/colombiaHolidays.ts`)]**
  - Creado motor dinámico `getColombiaHolidays(year)` con los 18 festivos oficiales de Colombia para cualquier año (6 fijos, 7 de Ley Emiliani y 5 basados en el Domingo de Pascua vía Meeus/Butcher).
  - Integrado en `isNonWorkingDay` y `calculateMonthlySalaryPayments` (`src/lib/salary.ts`), moviendo automáticamente los pagos de salario (y cobros `'payday'` en Mensualidades + Próximo Pago de Salario en Dashboard) al día hábil anterior/siguiente e indicando el nombre exacto del festivo en el aviso.
  - Resaltado visual automático en el calendario de `SalaryView.tsx` + lista compacta móvil con los festivos oficiales de Colombia del mes visible, conservando los días no hábiles personalizados en `non_working_dates`.
- **[v1.19 — Nombre de Usuario (`user_metadata.username`) Visible y Editable (`AuthView.tsx` y `App.tsx`)]**
  - Agregado campo «Nombre de usuario / Apodo» en el registro de `AuthView.tsx` enviado a `supabase.auth.signUp({ options: { data: { username } } })`, con respaldo automático desde el prefijo del correo para cuentas previas.
  - Tarjeta de cuenta fija en el pie del Sidebar (navegación con `overflow-y-auto` para que nunca se corte en portátiles) con avatar de inicial púrpura neón, username, correo truncado y botón de edición, más badge compacto en el header móvil y modal instantáneo conectado a `supabase.auth.updateUser`.
- **[v1.20 — Pagos Optimistas, Sincronización Centralizada del Periodo, Toast Móvil y Auditoría PWA]**
  - **Pago inmediato y salto automático (`useKredoData.ts` y `DashboardView.tsx`):** actualización optimista al registrar cuotas de `kv_debts` o cobros de `kv_subscriptions` con bloqueo por clave `kind:id` (`payingKeys` + `inFlightKeysRef`) para prevenir doble clic, recalculando al instante **Saldo Actual**, **Total Acumulado de Gastos** y **Saldo Proyectado** para pasar de inmediato al siguiente pendiente en **«Próximo Pago Más Cercano»** sin recargar (F5). Ante fallo de red o RLS en Supabase, revierte tanto el estado optimista en memoria como el paso intermedio en `kv_debts` si falla la inserción en `kv_transactions`.
  - **Fuente única de verdad del periodo (`periodPaymentSummary` en `useKredoData.ts`):** centralizado el cálculo de deudas pagadas (`debt_id`), cobros de suscripciones (incluyendo ciclos `'biweekly'` y `'payday'` con conteo `X/2` y `getEffectiveSubscriptionAmount`) y `closestPendingPayment`, consumido de forma sincronizada por `DashboardView.tsx`, `DebtsView.tsx` y `SubscriptionsView.tsx`.
  - **Notificaciones ligeras sin dependencias (`src/components/ToastBanner.tsx`):** toast oscuro neón con soporte `env(safe-area-inset-bottom)` en móvil para confirmar pagos (monto en COP + nombre) o alertar reversiones por error de red/RLS.
  - **Auditoría de rendimiento, 360px y Service Worker (`SalaryView.tsx`, `DashboardView.tsx`, `public/sw.js`):** memoizados `officialHolidayMap`, `nonWorkingDatesSet` y `shiftedNotices` en `SalaryView.tsx` para evitar recomputaciones por celda en cada render; blindados `min-w-0`, `max-w-full`, `truncate` y `min-h-[44px]` en píldoras del Hero y botones rápidos; reforzado `public/sw.js` (`eccyplan-shell-v2`) excluyendo estrictamente `supabase.co`, `/auth/`, `/rest/` y `/realtime/`.
- **[v1.21 — Programación Flexible de Días de Pago y Mini Calendario en Deudas (`kv_debts`)]**
  - Creado motor `src/lib/debts.ts` y agregados `payment_schedule` (`'fixed' | 'payday' | 'biweekly' | 'custom'`) y `payment_days` (`number[]`) al modelo `KvDebt` con fallback automático a `due_day` + respaldo local (`eccyplan_debt_schedules_v1`) en `src/lib/storage.ts` si las columnas aún no se han ejecutado en Supabase (100 % retrocompatible con deudas existentes).
  - En `DebtsView.tsx`: nuevo selector **«Días de pago / Frecuencia»** (*Día fijo del mes*, *Cada vez que me pagan* sincronizado con Salario + 18 festivos de Colombia, *Quincenal* y *Días personalizados*), mini calendario interactivo (grilla 1–31 + botón rápido **Fin de mes / 31**), vista previa de fechas calculadas en solo lectura, etiqueta dinámica **«Valor por pago (COP) \*»** con equivalente mensual cuando hay múltiples pagos al mes y badges de progreso `Pagado X / Y este mes`.
  - Integrado `debtStatusById` (`DebtPeriodStatus`) en `periodPaymentSummary` (`useKredoData.ts`) sincronizando el compromiso mensual, el **Próximo Pago Más Cercano** y las filas de **Cuotas de Deudas Activas** en `DashboardView.tsx`.
- **[v1.22 — Panel Desplegable de Historial de Pagos en Deudas y Mensualidades (desde `kv_transactions`)]**
  - **Deudas y Cuotas (`DebtsView.tsx` + `getUpcomingDebtInstallmentDates` en `src/lib/debts.ts`):** al pulsar sobre una deuda o su botón **«Ver cuotas / historial»**, despliega una cuadrícula numerada (`1..total_installments`) con resumen compacto (*X de Y pagadas · Z pendientes*), cruzando pagos reales por `debt_id` en `kv_transactions` (fecha exacta + monto en COP), completando cuotas previas con `paid_installments` y calculando fechas estimadas para cuotas pendientes o en periodo de gracia.
  - **Mensualidades, Casa y Conectividad (`SubscriptionsView.tsx`):** al pulsar sobre una tarjeta o su botón **«Ver historial de pagos»**, despliega únicamente los cuadros cronológicos de fechas pagadas y montos extraídos de `kv_transactions` (sin cuotas numeradas ni total fijo, respetando su naturaleza recurrente incluso en ciclos `'biweekly'` y `'payday'`) o estado vacío limpio si aún no hay registros.
  - Ergonomía 100 % móvil/accesible (`grid-cols-2 sm:grid-cols-3 md:grid-cols-4`, `min-h-[44px]`, soporte teclado `Enter`/`Space`, `e.stopPropagation()` en acciones de tarjeta y cero desbordes en 360px) sin tablas ni columnas nuevas.
- **[v1.23 — Cronograma de Cuotas Anclado en `first_payment_date` y Formato de Fecha Corta Limpio]**
  - Agregado `formatDayMonthShort(isoDate, referenceYear)` y corregido `formatShortDate` en `src/lib/format.ts` usando abreviaturas limpias en español (`ene..dic`), eliminando textos cortados como `"Est. 15 de dic de"` (ahora `"15 oct"`, `"30 nov"`, `"31 dic"`, o `"15 ene 2027"` si cambia de año).
  - Creado `generateDebtInstallmentSchedule` en `src/lib/debts.ts`: cuando una deuda tiene `first_payment_date`, genera la secuencia exacta de `total_installments` fechas desde esa fecha ancla respetando la frecuencia (`payday` con días hábiles de Salario + festivos de Colombia, `biweekly`, `fixed` y `custom`).
  - Actualizado `DebtsView.tsx` para mostrar la fecha real de `kv_transactions` cuando existe, la fecha programada del cronograma con subtexto `· Previo` para cuotas pagadas previas al historial, y la fecha exacta correspondiente para cada cuota pendiente (sin desfasarse hacia fechas anteriores).
- **[v1.24 — Categoría «Otros» y Edición Rápida de Categoría en Movimientos (`TransactionsView.tsx`)]**
  - Agregada la categoría **`Otros`** en `EXPENSE_CATEGORIES` e `INCOME_CATEGORIES` (`src/types/database.ts`), disponible automáticamente en **Nuevo Movimiento**, en el filtro **Todas las categorías** y en el desglose por categorías del Dashboard.
  - Ajustado `isSubscriptionTx` en `useKredoData.ts` (`STRICT_SUBSCRIPTION_CATEGORY_SET`) para que los egresos variables registrados bajo **`Otros`** cuenten correctamente como **Gastos Variables** (sin confundirse con mensualidades a menos que su descripción comience por `Mensualidad:`).
  - Agregado `updateKvTransactionCategory` (`src/lib/storage.ts`) + `updateTransactionCategory` optimista (`useKredoData.ts`) y selector inline al tocar la píldora de categoría en el historial de `TransactionsView.tsx`, permitiendo reasignar movimientos existentes (ej. de `Hogar` a `Otros`) sin eliminarlos.
- **[v1.25 — Exportación Profesional a Excel (`.xlsx`) con `exceljs` y Fórmulas Dinámicas]**
  - Reemplazada la exportación CSV plana (`format.ts`) por un generador real de archivos **`.xlsx`** 100 % en el navegador en `src/lib/excelExport.ts` usando `exceljs` con carga diferida (`import('exceljs')`) para no penalizar el bundle inicial de la PWA.
  - Diseño del archivo `EccyPlan_Movimientos_YYYY-MM.xlsx`: encabezado oscuro (`#12101C` / `#1E1B2E`), 3 tarjetas KPI ejecutivas con fórmulas reales de Excel (`=SUMIF`, `=ABS(SUMIF(...))`, `=A5-C5`) en formato `$ #,##0`, tabla limpia de 5 columnas (`Fecha`, `Tipo`, `Categoría`, `Descripción`, `Monto (COP)`) con encabezados congelados (`#6D28D9`), autofiltro, zebra striping (`#F8FAFC` / `#FFFFFF`), colores semánticos para ingresos/egresos y fila final de total con `=SUM(...)` y borde doble superior.
  - Actualizado el botón en `TransactionsView.tsx` a **«Exportar Excel (.xlsx)»** respetando todos los filtros activos del periodo.
- **[v1.26 — Autoajuste Dinámico de Columnas, Filas y Página en Exportación Excel (`.xlsx`)]**
  - En `src/lib/excelExport.ts`: cálculo dinámico de anchos (`A–E`) recorriendo encabezados, datos y fila TOTAL con margen extra (`+4/+5` caracteres) para evitar solapamiento con la flecha `▼` del autofiltro (mínimos: Fecha 15, Tipo 13, Categoría 20, Descripción 38–58 con `wrapText`, Monto (COP) 20–28).
  - Altura dinámica de filas (`row.height = 18 * líneasEstimadas + 8` cuando la descripción supera una línea, encabezado con altura `28` y centrado vertical en todas las celdas) + `pageSetup` en orientación `landscape` con `fitToPage: true`, `fitToWidth: 1`, `fitToHeight: 0` para impresión y PDF en 1 página de ancho.
- **[v1.27 — Sincronización Bidireccional Movimientos ↔ Deudas/Mensualidades, Abonos y Calendario de Cuotas Editable]**
  - **Sincronización bidireccional en `useKredoData.ts` y `storage.ts`:** `addTransaction` con `debt_id` descuenta automáticamente `remaining_amount` y actualiza `paid_installments`/`status` en `kv_debts`; `removeTransaction` revierte el monto, cuotas y estado `'active'` en `kv_debts` (y recalcula inmediatamente mensualidades/Próximo Pago); `editTransaction` reconcilia diferencias de monto, fecha o cambio de `debt_id`; `editDebt` sincroniza al instante `status` (`'paid'` si `remaining_amount <= 0`, `'active'` si vuelve a tener saldo pendiente).
  - **Vinculación de compromisos y edición inline en `TransactionsView.tsx`:** selector opcional **«Vincular a deuda o mensualidad»** en Nuevo Movimiento (con **Modo Abono a Deuda** y elección libre de fecha de pago) + edición inline completa en el historial (monto, fecha, categoría, descripción y deuda vinculada).
  - **Abonos, calendario de cuotas editable y pagos anticipados en `DebtsView.tsx`:** botón **«Abonar / Otra fecha»** por deuda, detección automática de pagos anticipados (`tx.date < scheduledISO` → badge **`Anticipada`** sin duplicar cuotas faltantes) y editor inline al tocar cualquier cuota del calendario para cambiar estado (`Pagada`/`Pendiente`), fecha o movimiento vinculado en `kv_transactions` (con respaldo local seguro en `eccyplan_debt_installment_overrides_v1` sin alterar el esquema SQL).
- **[v1.28 — Fuente Única de Verdad y Sincronización Optimista de la Barra de Progreso de Deudas]**
  - Creado helper puro `computeDebtProgress(debt)` en `src/lib/debts.ts` que deriva `percentage` (`0..100`), `paidAmount`, `paidInstallments`, `totalInstallments` e `isPaidOff` priorizando las cuotas reales (`paid_installments / total_installments`) y sumando progreso fraccional ante abonos parciales, consumido directamente en `DebtsView.tsx` y `DashboardView.tsx` con `transition-[width] duration-300 ease-out`.
  - Actualización optimista inmediata (con rollback en caso de error) en `addTransaction`, `removeTransaction` y `editDebt` (`useKredoData.ts`) para que cualquier abono, eliminación/edición de movimiento o cambio de cuota en el calendario actualice barra, `%`, `Cuotas: X / Y`, `Pagado: $ X / $ Y` y badge (`Liquidada` / `Activa`) en el mismo render.
- **[v1.29 — Sistema de Avisos, Centro de Notificaciones y Notificaciones Locales PWA para Mensualidades]**
  - Creado hook `src/hooks/useSubscriptionAlerts.ts`: evalúa las mensualidades activas pendientes del mes (`Casa y Servicios`, `Telefonía e Internet` y `Suscripciones`) respetando `getEffectiveSubscriptionAmount`, ciclos `monthly`, `yearly`, `biweekly` y `payday` (con días hábiles de Salario y festivos de Colombia), clasificándolas en **Vencido / Pendiente**, **Vence hoy**, **Mañana** y **Próximo (2–3 días)**.
  - Integrado helper seguro para Notification API (`granted` / `default` / `denied` / `unsupported`, sin romper iOS Safari) con deduplicación diaria en `localStorage` (`kv_alert_shown_YYYY-MM-DD_subId_severity`), disparo vía `ServiceWorkerRegistration.showNotification` (con fallback a `Notification`) y listener `notificationclick` en `public/sw.js` que abre o enfoca `/mensualidades?tab=...` manteniendo intactas las exclusiones de `supabase.co`, `/auth/`, `/rest/` y `/realtime/`.
  - Creado `src/components/SubscriptionAlertsDrawer.tsx` con botón de campana + contador en la barra superior (`App.tsx`), botón de estado/permiso **«Activar avisos»** en `SubscriptionsView.tsx` y accesos directos **«Pagar ahora»** (con `e.stopPropagation()` y bloqueo `payingKeys`) y **«Ver módulo»**.
- **[v1.30 — Vista Inicial Limpia y Zoom Cómodo en Exportación Excel (`.xlsx`)]**
  - Ajustado `worksheet.views` en `src/lib/excelExport.ts` con `showGridLines: false`, `zoomScale: 120`, `activeCell: 'A1'` y `ySplit: 7`, equilibrando los anchos mínimos de `Categoría` (22), `Descripción` (44–64) y `Monto (COP)` (22) para llenar el viewport de Excel sin líneas vacías que distraigan en las columnas F–N, conservando `pageSetup` horizontal en 1 página de ancho.
- **[v1.31 — Motor de Intereses, Monto Completo, Confirmación de Monto Distinto y Regla de Abonos en Deudas]**
  - Creado `src/lib/debtInterest.ts` con `computeDebtInterestSummary` (Capital inicial, Monto completo con intereses e Intereses totales estimados), `splitInstallmentCapitalAndInterest` (desglose Capital vs. Interés por cuota) y `computeDebtPaymentImpact` (regla de abonos sin interés por defecto + opción configurable por entidad si aplica interés al abono).
  - Creado `src/components/DebtPaymentConfirmModal.tsx` integrado en `DebtsView.tsx` y `DashboardView.tsx`: al pagar una deuda muestra el último pago de referencia y pregunta si el monto fue **Igual** o **Monto diferente** (`inputMode="numeric"`), con checkbox de **Abono a capital** y toggle **«Esta entidad sí aplica interés a este abono»** más vista previa en vivo de capital, interés y nuevo saldo pendiente.
  - Actualizadas las tarjetas de `DebtsView.tsx` mostrando **Monto Completo (c/ intereses)** junto al **Capital Inicial** y **Saldo Pendiente**, y cada cuadro del calendario de cuotas con el desglose `Cap. $ ...` e `Int. $ ...` (con respaldo local seguro para `interest_rate` y `abono_applies_interest` si aún no se agregan esas columnas opcionales en Supabase).
- **[v1.32 — Modal «Ajustar saldo base» con Dos Modos Explícitos y Vista Previa en Vivo (`DashboardView.tsx`)]**
  - Rediseñado el editor de saldo en `DashboardView.tsx` con dos modos claros: **«Fijar Saldo Actual exacto hoy»** (calcula automáticamente `initial_balance = saldoDeseado - (ingresos - gastos)` sin crear movimientos falsos en `kv_transactions`) y **«Editar saldo base (`initial_balance`)»** (modifica solo el colchón inicial).
  - Agregada vista previa en vivo antes de guardar con el desglose de los 3 componentes (`Saldo base`, `+ Total ingresos del historial`, `− Total gastos del historial`), el **Saldo Actual resultante** en grande y el indicador de variación (`Subirá` / `Bajará`), manteniendo `savings_balance` (Fondo de Ahorros General) completamente separado.
- **[v1.33 — Botón «Resetear a $ 0», Validación Estricta de Saldo Base y Proyección «Con próximo salario del mes» (`DashboardView.tsx` y `useKredoData.ts`)]**
  - En el editor **«Ajustar saldo base»** (`DashboardView.tsx`): agregado botón rápido **«Resetear a $ 0»** que cambia a modo `edit_base` con valor `0` para limpiar offsets negativos accidentales (como `-$ 24.824`), validación estricta (`parseSignedCOPStrict` + guarda `Number.isFinite` en `updateInitialBalance`) que impide guardar valores vacíos o `NaN`, y visualización permanente del delta exacto (`Saldo Actual antes → Saldo Actual después`).
  - En `useKredoData.ts` y `src/types/database.ts`: expuestos `pendingSalaryThisMonth` (salarios netos programados en el mes aún no registrados en `kv_transactions`, evitando doble conteo ante registros manuales) y `projectedAfterCommitmentsWithSalary` (`projectedAfterCommitments + pendingSalaryThisMonth`).
  - En la línea de proyección del Hero en `DashboardView.tsx`: conservado **«Proyectado tras compromisos pendientes»** y agregada debajo la lectura **«Con próximo salario del mes»** con monto por cobrar e indicador visual **«Cierre positivo»** / **«Déficit real»**, sin modificar tablas `kv_*` ni esquema SQL.
- **[v1.34 — Modales de Edición Inmediata, Alertas de Mensualidades sin Falsos Vencidos y Modo Privacidad en Saldos]**
  - **Edición inmediata sin scroll arriba (`DebtsView.tsx` y `SubscriptionsView.tsx`):** convertidos los formularios de creación/edición en modales centrados / bottom-sheets fijos (`fixed inset-0 z-50`) con autofocus en el primer campo, bloqueo de scroll de fondo (`document.body.style.overflow = 'hidden'`), cierre con `Escape`, feedback táctil/visual inmediato en el botón **Editar** (`min-h-[44px]`, `active:scale-95` y anillo activo) y conservación de la posición de scroll al guardar o cancelar.
  - **Notificaciones y alertas de mensualidades sin falsos «Pendientes / Vencidos» (`src/lib/subscriptions.ts`, `useKredoData.ts`, `useSubscriptionAlerts.ts`, `SubscriptionsView.tsx`, `SubscriptionAlertsDrawer.tsx`):**
    - Creado motor unificado `matchTransactionsToSubscriptions` que cruza pagos reales del periodo en `kv_transactions` por `subscription_id` (si existe), descripción exacta o parcial normalizada sin tildes, categoría/grupo o categoría específica única, sin importar que la fecha de pago difiera del día de cobro.
    - Agregado soporte de **Inicio de seguimiento / fecha de corte** por mensualidad y a nivel app + marcado rápido **«Marcar como pagada este mes»** (y opción **«Desmarcar»**), persistidos en `localStorage` (`eccyplan_subscription_tracking_v1`) sin alterar el esquema SQL ni duplicar movimientos en `kv_transactions`.
  - **Botón de privacidad en saldos (`src/lib/format.ts`, `App.tsx`, `DashboardView.tsx`, `DebtsView.tsx`, `TransactionsView.tsx`, `SubscriptionsView.tsx`, `SubscriptionAlertsDrawer.tsx`):** agregado toggle con ícono de ojo abierto/cerrado (`min-h-[44px]`) en la barra superior, junto a **Saldo Actual** y en encabezados de módulos financieros, persistido en `localStorage` (`eccyplan_privacy_balances`), enmascarando montos sensibles con `• • • •` sin romper el layout ni provocar `overflow-x` en 360px.
- **[v1.35 — Sincronización Automática Programada (19 dic 00:00) de Datos Locales hacia `public.kv_debts`]**
  - Agregado `syncLocalDebtSchedulesToSupabase()` y control de estado `eccyplan_debt_local_sync_done_v1` en `src/lib/storage.ts`: sube automáticamente a `public.kv_debts` los campos almacenados localmente (`payment_schedule`, `payment_days`, `interest_rate`, `abono_applies_interest`) en cuanto se ejecuten los `ALTER TABLE` en Supabase, protegiendo en `mapDebtRow` los valores locales pendientes para que los `DEFAULT` de SQL no los sobrescriban antes de confirmarse la subida.
  - Programado en `useKredoData.ts` un disparador automático para el **19 de diciembre de 2026 a las 00:00:00** (hora local) + reintento automático al abrir, volver a enfocar (`visibilitychange`) o reconectar (`online`) la app después de esa hora, ejecutando el mismo flujo del botón **Sincronizar** y mostrando un toast de confirmación en `App.tsx` junto a un indicador visual sutil en el botón mientras existan registros locales pendientes.
