# KredoVault — Control de Gastos, Deudas, Mensualidades & Meta Hardware (COP)

**KredoVault** es una aplicación web independiente y **mobile-first** de finanzas personales diseñada para controlar tu flujo de caja mensual en **Pesos Colombianos (`$ 150.000 COP`)**, separando con claridad tus **Deudas a Cuotas**, tus **Mensualidades/Suscripciones recurrentes** y tu **Alcancía Hardware PC**, conectada directamente a **Supabase** (Auth + PostgreSQL con Row Level Security).

---

## Características Principales

- **Autenticación y Persistencia Real en Supabase (RLS):** Inicio de sesión y registro con `Supabase Auth`, enviando `user_id` desde la sesión activa (`supabase.auth.getUser()`) en cada inserción para cumplir con las políticas de Row Level Security.
- **Dashboard de Flujo de Caja Mensual:**
  - Calcula el **Saldo Real Libre** con separación explícita de obligaciones:
    `Saldo Real Libre = Ingresos del Mes - Gastos Variables - Cuotas de Deudas (kv_debts) - Mensualidades Activas (kv_subscriptions)`.
  - Tarjetas diferenciadas para **Ingresos del Mes**, **Gastos Variables**, **Cuotas de Deudas** y **Mensualidades Activas**, además de desglose por categoría y accesos rápidos de pago.
- **Deudas y Cuotas (`kv_debts`):**
  - Exclusivo para créditos, tarjetas y préstamos con saldo decreciente y cuotas finitas.
  - Botón **«Registrar Pago de Cuota»** que actualiza `remaining_amount` y `paid_installments`, marca automáticamente `status = 'paid'` al liquidar la deuda e inserta el egreso vinculado por `debt_id` en `kv_transactions`.
- **Mensualidades y Suscripciones (`kv_subscriptions`):**
  - Módulo independiente para cobros recurrentes (`Suscripciones`, `Servicios`, `Telefonía/Internet`, `Membresías`, `Otros`) con tarjetas de **Total Mensualidades Activas (COP/mes)**, **Proyección Anual** y **Cantidad Activa**.
  - Crear, editar, pausar/reactivar (`is_active`), eliminar, contador visual de días hasta el próximo cobro (`billing_day`) y botón **«Registrar Pago del Mes»** que crea el gasto automáticamente en `kv_transactions`.
- **Movimientos Rápidos (`kv_transactions`):**
  - Registro ágil de ingresos y gastos diarios por categoría, filtros por mes/tipo/categoría/búsqueda y **exportación a CSV compatible con Excel** (UTF-8 con BOM y separador `;`).
- **Alcancía Hardware (`kv_savings_goals`):**
  - Metas de compra para componentes de PC (`title`, `target_amount`, `current_amount`, `reference_url`) con barra de progreso, saldo faltante en COP y abonos rápidos.

---

## Stack Tecnológico

- **Frontend:** React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + Lucide Icons
- **Backend / Base de Datos:** Supabase (`public.kv_transactions`, `public.kv_debts`, `public.kv_subscriptions`, `public.kv_savings_goals` con RLS)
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

Copia `.env.example` a `.env` (ignorado por Git) y agrega las credenciales de tu proyecto Supabase:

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

## Estructura del Proyecto

```text
KredoVault/
├── src/
│   ├── components/
│   │   ├── AuthView.tsx          # Login / Registro Supabase Auth
│   │   ├── DashboardView.tsx     # Flujo de caja mensual (Deudas vs Mensualidades)
│   │   ├── DebtsView.tsx         # Créditos y cuotas finitas (kv_debts)
│   │   ├── SubscriptionsView.tsx # Mensualidades y suscripciones (kv_subscriptions)
│   │   ├── TransactionsView.tsx  # Movimientos (kv_transactions) y CSV Excel
│   │   └── HardwareVaultView.tsx # Alcancía Hardware (kv_savings_goals)
│   ├── hooks/
│   │   └── useKredoData.ts       # Estado reactivo y métricas mensuales
│   ├── lib/
│   │   ├── supabase.ts           # Cliente Supabase (import.meta.env)
│   │   ├── storage.ts            # Consultas directas a kv_* con RLS
│   │   └── format.ts             # Formato COP, días hasta cobro y CSV Excel
│   └── types/
│       └── database.ts           # Modelos TypeScript alineados a kv_*
├── AI_MEMORY.md                  # Memoria técnica y bitácora de avances
└── README.md
```

---

## Licencia

MIT
