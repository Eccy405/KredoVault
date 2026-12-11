# KredoVault — Control de Gastos, Deudas & Meta Hardware (COP)

Aplicación web **mobile-first** de finanzas personales diseñada para controlar tu flujo de caja mensual en **Pesos Colombianos (`$ 150.000 COP`)**, administrar deudas y cuotas recurrentes, y llevar el progreso de tu **Alcancía Hardware PC**.

100 % navegador + **Supabase** (Auth + PostgreSQL con Row Level Security), lista para usarse desde PC o celular.

---

## Características del MVP (v1.0)

- **Autenticación y Seguridad con Supabase RLS:** Inicio de sesión y registro con correo/contraseña (`Supabase Auth`) y políticas estrictas de **Row Level Security** (`auth.uid() = user_id`) sobre todas las tablas. Incluye además un **Modo Demo Local** para probar la interfaz al instante sin credenciales.
- **Dashboard de Flujo de Caja Mensual:**
  - Tarjetas resumen de **Ingresos del Mes**, **Gastos Variables**, **Compromiso en Deudas/Cuotas** y **Saldo Real Libre** disponible tras descontar tus obligaciones.
  - Desglose visual de gastos por categoría, cuotas activas del mes y resumen de progreso de tu meta hardware.
- **Módulo de Deudas y Pagos Mensuales:**
  - Registro de deudas a cuotas o compromisos recurrentes (Acreedor, Monto Total Inicial, Saldo Pendiente, Cuota Mensual, Día de corte/pago y Total de cuotas).
  - Botón **«Registrar Pago de Cuota»** que descuenta automáticamente el saldo pendiente de la deuda y genera el movimiento de egreso en la categoría `Deudas`.
- **Módulo de Movimientos Rápidos:**
  - Registro ágil de ingresos y gastos diarios por categoría (`Transporte`, `Comida`, `Mascota`, `Hogar`, `Deudas`, `Ocio`, `Ahorro Hardware`, `Salario`, `Freelance`, etc.).
  - Filtros combinables por mes, tipo, categoría y búsqueda de texto.
  - **Exportación a CSV compatible con Excel** (UTF-8 con BOM y separador `;`).
- **Módulo de Alcancía Hardware:**
  - Gestión de metas de compra para componentes de PC (GPU, CPU, RAM, Monitor, etc.) con barra de progreso, porcentaje completado, saldo faltante en COP y botón rápido **«Abonar»** con opción de registrar el movimiento en `Ahorro Hardware`.

---

## Stack Tecnológico

- **Frontend:** React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + Lucide Icons
- **Backend / Base de Datos:** Supabase (PostgreSQL + Auth + RLS)
- **Diseño:** Tema oscuro mobile-first (`#09090b`, `#12101c`) con acentos púrpura neón (`#9333ea`, `#a855f7`)

---

## Instalación y Configuración

### 1. Clonar e instalar dependencias

```bash
git clone https://github.com/Eccy405/KredoVault.git
cd KredoVault
npm install
```

### 2. Configurar Supabase

1. Crea un proyecto gratuito en [Supabase](https://supabase.com/).
2. Abre el **SQL Editor** en tu proyecto de Supabase y ejecuta el contenido completo de [`supabase/schema.sql`](./supabase/schema.sql).
   Esto creará las tablas `transactions`, `debts` y `savings_goals`, los índices, triggers `updated_at` y las políticas de **Row Level Security (RLS)**.
3. Copia `.env.example` a `.env` y completa tus credenciales:

```bash
cp .env.example .env
```

```env
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu-clave-anon-publica
```

### 3. Ejecutar en desarrollo o compilar para producción

```bash
# Servidor local de desarrollo
npm run dev

# Verificación de tipos y build de producción
npm run build
```

---

## Estructura del Proyecto

```text
KredoVault/
├── supabase/
│   └── schema.sql              # Esquema SQL + RLS para Supabase
├── src/
│   ├── components/
│   │   ├── AuthView.tsx        # Login / Registro Supabase + Modo Demo
│   │   ├── DashboardView.tsx   # Flujo de caja mensual y KPIs
│   │   ├── DebtsView.tsx       # Deudas, cuotas y pago automático
│   │   ├── TransactionsView.tsx# Movimientos rápidos, filtros y CSV Excel
│   │   └── HardwareVaultView.tsx # Alcancía Hardware PC
│   ├── hooks/
│   │   └── useKredoData.ts     # Estado, métricas y lógica de negocio
│   ├── lib/
│   │   ├── supabase.ts         # Cliente Supabase
│   │   ├── storage.ts          # Capa de persistencia (Supabase / Demo)
│   │   └── format.ts           # Formato COP y exportador CSV
│   └── types/
│       └── database.ts         # Modelos TypeScript
├── AI_MEMORY.md                # Documentación viva de arquitectura y avances
└── README.md
```

---

## Licencia

MIT
