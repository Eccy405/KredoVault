# KredoVault — Control de Gastos, Deudas & Meta Hardware (COP)

**KredoVault** es una aplicación web independiente y **mobile-first** de finanzas personales diseñada para controlar tu flujo de caja mensual en **Pesos Colombianos (`$ 150.000 COP`)**, administrar deudas/cuotas y llevar el progreso de tu **Alcancía Hardware PC**, conectada directamente a **Supabase** (Auth + PostgreSQL con Row Level Security).

---

## Características Principales

- **Autenticación y Persistencia Real en Supabase (RLS):** Inicio de sesión y registro con `Supabase Auth`, enviando `user_id` desde la sesión activa (`supabase.auth.getUser()`) en cada inserción para cumplir con las políticas de Row Level Security.
- **Dashboard de Flujo de Caja Mensual:**
  - Tarjetas resumen de **Ingresos del Mes**, **Gastos Variables**, **Compromiso en Deudas** (pagado vs. pendiente) y **Saldo Real Libre** disponible tras descontar tus obligaciones.
  - Desglose visual por categoría, cuotas activas del mes y resumen de tu Alcancía Hardware.
- **Módulo de Deudas y Pagos Mensuales (`kv_debts`):**
  - Registro de deudas con Nombre, Acreedor, Monto Total, Saldo Pendiente, Cuota Mensual, Día de corte/pago (1–31), Total de cuotas y Estado (`active` / `paid`).
  - Botón **«Registrar Pago de Cuota»** que actualiza `remaining_amount` y `paid_installments`, cambia automáticamente `status` a `'paid'` al liquidar la deuda y crea el egreso vinculado por `debt_id` en `kv_transactions`.
- **Módulo de Movimientos Rápidos (`kv_transactions`):**
  - Registro ágil de ingresos y gastos diarios por categoría (`Transporte`, `Comida`, `Mascota`, `Hogar`, `Deudas`, `Ocio`, `Ahorro Hardware`, `Salario`, `Freelance`, etc.).
  - Filtros combinables por mes, tipo, categoría y búsqueda de texto, con **exportación a CSV compatible con Excel** (UTF-8 con BOM y separador `;`).
- **Módulo de Alcancía Hardware (`kv_savings_goals`):**
  - Metas de compra para componentes de PC (`title`, `target_amount`, `current_amount`, `reference_url`) con barra de progreso, saldo faltante en COP y abonos rápidos con registro opcional en `Ahorro Hardware`.

---

## Stack Tecnológico

- **Frontend:** React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + Lucide Icons
- **Backend / Base de Datos:** Supabase (`public.kv_transactions`, `public.kv_debts`, `public.kv_savings_goals` con RLS)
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
│   │   ├── DashboardView.tsx     # Flujo de caja mensual y KPIs
│   │   ├── DebtsView.tsx         # Deudas (kv_debts) y pago de cuotas
│   │   ├── TransactionsView.tsx  # Movimientos (kv_transactions) y CSV Excel
│   │   └── HardwareVaultView.tsx # Alcancía Hardware (kv_savings_goals)
│   ├── hooks/
│   │   └── useKredoData.ts       # Estado reactivo y métricas mensuales
│   ├── lib/
│   │   ├── supabase.ts           # Cliente Supabase (import.meta.env)
│   │   ├── storage.ts            # Consultas directas a kv_* con RLS
│   │   └── format.ts             # Formato COP y exportador CSV
│   └── types/
│       └── database.ts           # Modelos TypeScript alineados a kv_*
├── AI_MEMORY.md                  # Memoria técnica y bitácora de avances
└── README.md
```

---

## Licencia

MIT
