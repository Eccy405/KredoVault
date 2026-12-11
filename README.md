# KredoVault — Control de Gastos, Deudas, Mensualidades, Salario & Meta Hardware (COP)

**KredoVault** es una aplicación web independiente y **mobile-first** de finanzas personales diseñada para controlar tu flujo de caja mensual en **Pesos Colombianos (`$ 150.000 COP`)**, separando con claridad tus **Deudas a Cuotas**, tus **Mensualidades/Suscripciones recurrentes**, tu **Salario con cálculo de días hábiles** y tu **Alcancía Hardware PC**, conectada directamente a **Supabase** (Auth + PostgreSQL con Row Level Security).

---

## Características Principales

- **Autenticación y Persistencia Real en Supabase (RLS):** Inicio de sesión y registro con `Supabase Auth`, enviando `user_id` desde la sesión activa (`supabase.auth.getUser()`) en cada inserción/upsert.
- **Dashboard 100 % Interactivo (Flujo de Caja Mensual):**
  - Calcula el **Saldo Real Libre** diferenciando obligaciones:
    `Saldo Real Libre = Ingresos del Mes - Gastos Variables - Cuotas de Deudas (kv_debts) - Mensualidades Activas (kv_subscriptions)`.
  - Todas las tarjetas KPI, píldoras, paneles de deudas/mensualidades, desglose por categorías, indicador de próximo pago de salario y resumen de Alcancía Hardware son clicables (con accesibilidad de teclado) y navegan al módulo correspondiente o a **Movimientos** pre-filtrado.
- **Salario y Calendario de Días Hábiles (`kv_salary_config`):**
  - Configuración persistente de salario mensual o quincenal (15 y fin de mes automático 28/29/30/31) con arrastre automático cada mes.
  - Calendario interactivo mensual para marcar/desmarcar festivos y días no hábiles, más reglas configurables de sábados/domingos y desplazamiento al día hábil anterior o siguiente.
  - **Auto-registro mensual sin duplicados** en `kv_transactions` cuando llega la fecha hábil, más botón manual **«Registrar pago ahora»**.
- **Deudas y Cuotas (`kv_debts`):**
  - Exclusivo para créditos, tarjetas y préstamos con saldo decreciente y cuotas finitas.
  - Botón **«Registrar Pago de Cuota»** que actualiza `remaining_amount`, incrementa `paid_installments`, marca `status = 'paid'` al liquidar y crea el egreso vinculado por `debt_id`.
- **Mensualidades y Suscripciones (`kv_subscriptions`):**
  - Módulo independiente para cobros recurrentes con **Total Mensualidades Activas**, **Proyección Anual**, pausar/reactivar (`is_active`), cuenta regresiva hasta `billing_day` y botón **«Registrar Pago del Mes»**.
- **Movimientos Rápidos (`kv_transactions`):**
  - Registro ágil por categoría, recepción de filtros inteligentes desde el Dashboard y **exportación a CSV compatible con Excel** (UTF-8 con BOM y separador `;`).
- **Alcancía Hardware (`kv_savings_goals`):**
  - Metas de componentes PC con barra de progreso, saldo faltante en COP y abonos rápidos.

---

## Stack Tecnológico

- **Frontend:** React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + Lucide Icons
- **Backend / Base de Datos:** Supabase (`kv_transactions`, `kv_debts`, `kv_subscriptions`, `kv_salary_config`, `kv_savings_goals` con RLS)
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

## Instalar KredoVault en tu Celular (PWA)

KredoVault es una **Progressive Web App (PWA)** instalable directamente desde el navegador:

- **Android (Chrome / Edge):** Abre la URL de KredoVault y toca el botón **«Instalar»** en el encabezado de la app (o en el menú del navegador `⋮` → *Instalar aplicación* / *Agregar a pantalla de inicio*).
- **iOS (Safari):** Abre KredoVault en Safari, toca el botón **Compartir** (`↑`) y selecciona **«Agregar a inicio»** (*Add to Home Screen*).

La app se abrirá en pantalla completa (`standalone`) con tema oscuro nativo y sincronización en tiempo real con Supabase.

---

## Estructura del Proyecto

```text
KredoVault/
├── src/
│   ├── components/
│   │   ├── AuthView.tsx          # Login / Registro Supabase Auth
│   │   ├── DashboardView.tsx     # Dashboard 100% interactivo
│   │   ├── DebtsView.tsx         # Créditos y cuotas finitas (kv_debts)
│   │   ├── SubscriptionsView.tsx # Mensualidades y suscripciones (kv_subscriptions)
│   │   ├── SalaryView.tsx        # Salario y calendario de días no hábiles (kv_salary_config)
│   │   ├── TransactionsView.tsx  # Movimientos (kv_transactions), filtros y CSV Excel
│   │   └── HardwareVaultView.tsx # Alcancía Hardware (kv_savings_goals)
│   ├── hooks/
│   │   └── useKredoData.ts       # Estado reactivo, métricas y auto-registro salarial
│   ├── lib/
│   │   ├── supabase.ts           # Cliente Supabase (import.meta.env)
│   │   ├── salary.ts             # Motor de días hábiles y fechas de pago
│   │   ├── storage.ts            # Consultas directas CRUD/upsert a kv_*
│   │   └── format.ts             # Formato COP, días hasta cobro y CSV Excel
│   └── types/
│       └── database.ts           # Modelos TypeScript alineados a kv_*
├── AI_MEMORY.md                  # Memoria técnica y bitácora de avances
└── README.md
```

---

## Licencia

MIT
