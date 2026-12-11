# EccyPlan — Organizador Personal

**EccyPlan** es una aplicación web instalable (**PWA**) y **mobile-first** diseñada como organizador personal para llevar seguimiento diario de tu flujo de caja en **Pesos Colombianos (`$ 150.000 COP`)**, recordatorios de próximos pagos, cuotas, mensualidades, calendario de días hábiles, ahorros y metas personales, conectada directamente a **Supabase** (Auth + PostgreSQL con Row Level Security).

---

## Características Principales

- **Saldo Actual Real (`kv_user_balances`):**
  - Configura tu **Saldo Base** directamente desde el Dashboard sin crear ingresos ficticios.
  - Calcula automáticamente `Saldo Actual = initial_balance + Total Ingresos - Total Gastos` y muestra tu **Saldo Proyectado tras compromisos pendientes del mes**.
- **Próximo Pago Más Cercano (Dashboard Interactivo):**
  - Identifica automáticamente el compromiso pendiente más cercano entre **Mensualidades activas** y **Deudas activas**, mostrando fecha/días restantes, si tu **Saldo Actual** lo cubre y botón **«Pagar ahora»** en un toque.
  - Todas las tarjetas KPI, paneles y desgloses por categoría son clicables y navegan a su módulo o a **Movimientos** pre-filtrado.
- **Ahorros y Metas (`kv_user_balances` + `kv_savings_goals`):**
  - **Fondo de Ahorros General:** ahorro libre acumulado con botones rápidos *Sumar* y *Retirar* (con registro opcional en `kv_transactions`).
  - **Metas Personales:** objetivos libres de cualquier tipo (viajes, emergencias, estudios, tecnología, moto, etc.) con barra de progreso, saldo faltante y abonos rápidos.
- **Salario Neto Real y Calendario de Días Hábiles (`kv_salary_config`):**
  - Separación de **Salario Básico** y **Auxilio de Transporte / No salarial** (regla laboral colombiana: Salud 4 % / Pensión 4 % y descuentos en % se calculan exclusivamente sobre el básico), **18 festivos oficiales de Colombia automáticos por año** (Ley Emiliani + Pascua), días no hábiles personalizados y **auto-registro mensual sin duplicados**.
- **Deudas (`kv_debts`), Me Deben (`kv_loans_given`) & Mensualidades en 3 Grupos (`kv_subscriptions`):**
  - Sub-pestañas en **Deudas** para separar **«Lo que debo»** (con cálculo automático de cuotas y **periodo de gracia** mediante `first_payment_date`) de **«Me deben»**, y 3 sub-pestañas en **Mensualidades** (**Suscripciones**, **Casa y Servicios Públicos**, **Telefonía e Internet**) con soporte para **precio promocional temporal** (`promo_amount` + `promo_end_date`).
- **Movimientos Rápidos (`kv_transactions`) & Exportación Excel:**
  - Registro ágil por categoría, filtros combinables y descarga **CSV compatible con Excel** (UTF-8 BOM, `;`).

---

## Stack Tecnológico

- **Frontend:** React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + Lucide Icons + PWA (`manifest.webmanifest` + `sw.js`)
- **Backend / Base de Datos:** Supabase (`kv_user_balances`, `kv_transactions`, `kv_debts`, `kv_loans_given`, `kv_subscriptions`, `kv_salary_config`, `kv_savings_goals` con RLS)
- **Diseño:** Tema oscuro mobile-first (`#09090b`, `#12101c`) con acentos púrpura neón (`#9333ea`, `#a855f7`)

---

## Instalación y Configuración

### 1. Clonar e instalar dependencias

```bash
git clone https://github.com/Eccy405/KredoVault.git
cd KredoVault
npm install
```

### 2. Configurar variables de entorno

Copia `.env.example` a `.env` (ignorado por Git) y agrega tus credenciales de Supabase:

```env
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu-clave-anon-publica
```

### 3. Ejecutar en desarrollo o compilar para producción

```bash
# Servidor local de desarrollo
npm run dev

# Validación de tipos TypeScript y build de producción
npm run build
```

---

## Instalar EccyPlan en tu Celular (PWA)

EccyPlan es una **Progressive Web App (PWA)** instalable directamente desde el navegador:

- **Android (Chrome / Edge):** Abre la URL de EccyPlan y toca el botón **«Instalar»** en el encabezado de la app (o en el menú `⋮` → *Instalar aplicación*).
- **iOS (Safari):** Abre EccyPlan en Safari, toca **Compartir** (`↑`) y selecciona **«Agregar a inicio»**.

---

## Estructura del Proyecto

```text
KredoVault/
├── public/
│   ├── manifest.webmanifest        # Manifiesto PWA
│   ├── sw.js                       # Service Worker network-first (Supabase-safe)
│   └── icons/                      # Íconos PWA (PNG + SVG)
├── src/
│   ├── components/
│   │   ├── AuthView.tsx            # Login / Registro Supabase Auth
│   │   ├── DashboardView.tsx       # Saldo Actual, Próximo Pago Más Cercano y KPIs
│   │   ├── DebtsView.tsx           # Deudas y Cuotas (kv_debts)
│   │   ├── SubscriptionsView.tsx   # Mensualidades (kv_subscriptions)
│   │   ├── SalaryView.tsx          # Salario y calendario de días no hábiles
│   │   ├── TransactionsView.tsx    # Movimientos, filtros y CSV Excel
│   │   └── SavingsAndGoalsView.tsx # Fondo de Ahorros General + Metas Personales
│   ├── hooks/
│   │   ├── useKredoData.ts         # Estado reactivo, Saldo Actual y auto-registro
│   │   └── usePwaInstall.ts        # Instalación nativa PWA
│   ├── lib/
│   │   ├── supabase.ts             # Cliente Supabase
│   │   ├── storage.ts              # CRUD/upsert directo a kv_*
│   │   ├── salary.ts               # Motor de días hábiles
│   │   └── format.ts               # Formato COP, días hasta cobro y CSV Excel
│   └── types/database.ts           # Modelos TypeScript alineados a kv_*
├── vercel.json                     # Rewrites SPA y headers PWA/CSP
├── AI_MEMORY.md                    # Memoria técnica y bitácora de avances
└── README.md
```

---

## Licencia

MIT
