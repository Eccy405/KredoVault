# AI_MEMORY.md — KredoVault (Control de Gastos, Deudas, Mensualidades, Salario & Meta Hardware COP)

Documento vivo de arquitectura, esquema real en Supabase (`kv_*`), reglas de negocio y registro de avances de **KredoVault**.

---

## 1. Identidad, Visión y Stack Tecnológico

- **Identidad independiente:** `KredoVault` (Control de Gastos, Deudas, Mensualidades, Salario & Meta Hardware en COP).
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

El proyecto consume exclusivamente las cinco tablas ya creadas en `public` con políticas RLS y permisos `GRANT` activos. Cada `INSERT`/`UPSERT` obtiene `user_id` desde `supabase.auth.getUser()`.

1. **`public.kv_transactions`**
   - Columnas: `id`, `user_id`, `type` (`'income' | 'expense'`), `category`, `description`, `amount`, `date` (`YYYY-MM-DD`), `debt_id` (UUID nullable), `created_at`.
2. **`public.kv_debts`** *(Créditos, tarjetas y préstamos con saldo decreciente y cuotas finitas)*
   - Columnas: `id`, `user_id`, `name`, `creditor`, `total_amount`, `remaining_amount`, `monthly_payment`, `total_installments`, `paid_installments`, `due_day` (1–31), `status` (`'active' | 'paid'`), `created_at`.
3. **`public.kv_subscriptions`** *(Mensualidades, suscripciones y servicios recurrentes sin saldo total)*
   - Columnas: `id`, `user_id`, `name`, `category` (`Suscripciones`, `Servicios`, `Telefonía/Internet`, `Membresías`, `Otros`), `monthly_amount`, `billing_day` (1–31), `billing_cycle` (`'monthly' | 'yearly'`), `is_active` (`boolean`), `created_at`.
4. **`public.kv_salary_config`** *(Configuración de salario con arrastre mensual y calendario de días no hábiles)*
   - Columnas: `id`, `user_id` (unique), `monthly_amount` (`BIGINT`), `payment_frequency` (`'biweekly' | 'monthly'`), `pay_days` (`number[]`, defecto `[15, 31]`), `exclude_saturdays` (`boolean`), `exclude_sundays` (`boolean`), `non_working_dates` (`string[]` en formato `'YYYY-MM-DD'`), `shift_rule` (`'previous' | 'next'`), `auto_register` (`boolean`), `updated_at`.
   - Persistencia mediante `upsert` con `onConflict: 'user_id'`.
5. **`public.kv_savings_goals`** *(Alcancía Hardware PC)*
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
│   ├── App.tsx                   # Shell principal (6 tabs + navegación con filtros iniciales)
│   ├── index.css                 # Tokens oscuros neón + utilidades Tailwind
│   ├── types/
│   │   └── database.ts           # Interfaces exactas de las 5 tablas kv_* y TransactionFilterOptions
│   ├── lib/
│   │   ├── supabase.ts           # Cliente Supabase con import.meta.env
│   │   ├── format.ts             # Formato COP, días hasta cobro y CSV Excel
│   │   ├── salary.ts             # Motor de cálculo de días hábiles, fin de mes y próximo pago
│   │   └── storage.ts            # Consultas directas CRUD/upsert a kv_* con RLS
│   ├── hooks/
│   │   └── useKredoData.ts       # Estado reactivo, métricas mensuales y auto-registro de salario
│   └── components/
│       ├── AuthView.tsx          # Inicio de sesión / registro con Supabase Auth
│       ├── DashboardView.tsx     # Dashboard 100% interactivo (tarjetas y bloques clicables)
│       ├── DebtsView.tsx         # Créditos/préstamos (kv_debts) + "Registrar Pago de Cuota"
│       ├── SubscriptionsView.tsx # Mensualidades (kv_subscriptions) + "Registrar Pago del Mes"
│       ├── SalaryView.tsx        # Configuración de salario + calendario interactivo de festivos
│       ├── TransactionsView.tsx  # Movimientos rápidos con recepción de filtros iniciales + CSV
│       └── HardwareVaultView.tsx # Alcancía Hardware en kv_savings_goals
```

---

## 4. Lógica de Negocio

### A. Flujo de Caja Mensual y Dashboard Interactivo
- **Fórmula de Saldo Real Libre:**
  ```text
  Saldo Real Libre = Ingresos del Mes - Gastos Variables - Cuotas de Deudas (kv_debts) - Mensualidades Activas (kv_subscriptions)
  ```
- **Navegación inteligente desde el Dashboard (`DashboardView.tsx` → `App.tsx` → `TransactionsView.tsx`):**
  - Hero *Saldo Real Libre* → `Movimientos` (píldoras *Deudas* y *Mensualidades* con `stopPropagation()` van directo a su módulo).
  - *Ingresos del Mes* → `Movimientos` pre-filtrado en `income`.
  - *Gastos Variables* → `Movimientos` pre-filtrado en `expense`.
  - *Cuotas de Deudas* y panel de deudas → `Deudas y Cuotas` (`Pagar cuota` usa `stopPropagation()`).
  - *Mensualidades Activas* y panel de mensualidades → `Mensualidades` (`Pagar mes` usa `stopPropagation()`).
  - *Desglose por categoría* → `Movimientos` pre-filtrado en esa categoría.
  - *Indicador Próximo Día de Pago de Salario* → `Salario`.
  - *Alcancía Hardware* → `Alcancía Hardware`.
  - Todos los elementos clicables incluyen `cursor-pointer`, `hover:`, `role="button"`, `tabIndex={0}` y soporte de teclado `Enter`/`Space`.

### B. Motor de Salario y Cálculo de Días Hábiles (`src/lib/salary.ts`)
1. **Ajuste de fin de mes:** Si `pay_days` incluye `31`, cada mes se ajusta automáticamente al último día calendario real (`28`/`29` en febrero, `30` en meses de 30 días, `31` en meses de 31 días).
2. **Desplazamiento a día hábil:** Si la fecha objetivo cae en sábado (`exclude_saturdays`), domingo (`exclude_sundays`) o en una fecha presente en `non_working_dates`, el motor avanza (`shift_rule === 'next'`) o retrocede (`shift_rule === 'previous'`, por defecto) día por día hasta encontrar un día hábil válido, generando un aviso descriptivo cuando hubo corrimiento.
3. **Arrastre mensual y auto-registro sin duplicados:**
   - La configuración en `kv_salary_config` permanece activa mes a mes sin reescribirla. Cambiar el salario nunca altera ingresos históricos en `kv_transactions`.
   - Con `auto_register === true`, al cargar la app en el mes actual, si un pago hábil ya llegó (`actualDate <= hoy`), se verifica por descripción determinista (`Salario Quincena 1 (YYYY-MM)`, `Salario Quincena 2 (YYYY-MM)` o `Salario Mensual (YYYY-MM)`) en `kv_transactions` y se inserta automáticamente solo si no existe.

---

## 5. Configuración PWA, Vercel y Pulido Mobile-First

### A. PWA Instalable
- **Manifiesto (`public/manifest.webmanifest`):** `display: "standalone"`, `orientation: "portrait"`, `start_url: "/"`, `scope: "/"`, `theme_color` y `background_color: "#09090b"`, con iconos PNG locales en `public/icons/` (`icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png` + `icon.svg`).
- **Meta tags móviles (`index.html`):** `viewport-fit=cover`, `mobile-web-app-capable`, `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style="black-translucent"` y `apple-touch-icon`.
- **Service Worker (`public/sw.js` registrado en `src/main.tsx` en producción):** estrategia *network-first* para navegación y assets locales; **nunca** intercepta ni cachea peticiones a `supabase.co`, `/auth/` ni `/rest/`.
- **Instalación nativa (`src/hooks/usePwaInstall.ts`):** escucha `beforeinstallprompt`, detecta modo `standalone` y muestra un botón discreto **«Instalar App»** en el header móvil y sidebar cuando la instalación está disponible.

### B. Producción en Vercel (`vercel.json`)
- Rewrite SPA `/((?!assets/|icons/|manifest\.webmanifest|sw\.js).*)` → `/index.html` para evitar errores de MIME en módulos JS o archivos PWA.
- Headers `Cache-Control: no-cache, no-store, must-revalidate` en `/sw.js` y `/manifest.webmanifest`.
- Política CSP permitiendo `connect-src 'self' https://*.supabase.co wss://*.supabase.co`.

### C. Ergonomía Mobile-First (360px–430px)
- Barra inferior de 6 pestañas (`Inicio`, `Deudas`, `Mensual`, `Salario`, `Movim.`, `PC`) con soporte `env(safe-area-inset-bottom)` y objetivos táctiles `min-h-[48px]`.
- Cero scroll horizontal (`overflow-x: hidden`), números COP con `tabular-nums break-words`, inputs con `16px` (`1rem`) en móvil para evitar zoom automático al enfocar, `min-h-[44px]` y `inputMode="numeric"` en todos los montos y días.

---

## 6. Bitácora de Avances

- **[v1.0 — MVP Base]** Estructura inicial Vite + React + TypeScript + Tailwind CSS, módulos Dashboard, Deudas, Movimientos Rápidos y Alcancía Hardware.
- **[v1.1 — Integración Real `kv_*` e Identidad `KredoVault`]** Persistencia directa contra `kv_transactions`, `kv_debts` y `kv_savings_goals` con `supabase.auth.getUser()`.
- **[v1.2 — Separación de Deudas y Mensualidades (`kv_subscriptions`)]** Nuevo módulo independiente `SubscriptionsView.tsx` y separación de obligaciones en Dashboard.
- **[v1.3 — Dashboard 100 % Interactivo y Módulo «Salario» (`kv_salary_config`)]** Navegación filtrada desde el Dashboard, motor de días hábiles (`src/lib/salary.ts`), calendario de festivos y auto-registro mensual sin duplicados.
- **[v1.4 — PWA Instalable, Vercel y Pulido Mobile-First]**
  - Iconos PNG/SVG locales, `manifest.webmanifest`, Service Worker *network-first* (`public/sw.js`) y hook `usePwaInstall` con botón **«Instalar App»**.
  - `vercel.json` con rewrites excluyendo assets/PWA, `no-cache` en SW/manifest y CSP compatible con Supabase.
  - Pulido táctil para 360px–430px (`safe-area-inset`, 44px touch targets, 16px inputs en móvil, `inputMode="numeric"`).
