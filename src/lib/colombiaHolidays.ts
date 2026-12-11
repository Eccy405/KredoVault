export interface ColombiaHoliday {
  date: string; // YYYY-MM-DD
  name: string;
}

const holidaysCache = new Map<number, ColombiaHoliday[]>();
const holidayMapCache = new Map<number, Map<string, string>>();

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatISO(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/**
 * Ley Emiliani (Ley 51 de 1983):
 * Si la fecha no cae lunes, se traslada al lunes siguiente.
 */
function applyLeyEmiliani(year: number, month1Based: number, day: number): Date {
  const date = new Date(year, month1Based - 1, day);
  const dow = date.getDay(); // 0=Dom, 1=Lun, ..., 6=Sáb
  if (dow === 1) return date;
  const daysToMonday = (8 - dow) % 7;
  return addDays(date, daysToMonday);
}

/**
 * Algoritmo de Meeus/Jones/Butcher para calcular el Domingo de Pascua gregoriano.
 */
function getEasterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3=Mar, 4=Abr
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

/**
 * Devuelve los 18 festivos oficiales de Colombia para un año dado, ordenados cronológicamente.
 */
export function getColombiaHolidays(year: number): ColombiaHoliday[] {
  const cached = holidaysCache.get(year);
  if (cached) return cached;

  const easter = getEasterSunday(year);

  const rawList: Array<{ date: Date; name: string }> = [
    // 6 Fijos (no se trasladan)
    { date: new Date(year, 0, 1), name: 'Año Nuevo' },
    { date: new Date(year, 4, 1), name: 'Día del Trabajo' },
    { date: new Date(year, 6, 20), name: 'Día de la Independencia' },
    { date: new Date(year, 7, 7), name: 'Batalla de Boyacá' },
    { date: new Date(year, 11, 8), name: 'Inmaculada Concepción' },
    { date: new Date(year, 11, 25), name: 'Navidad' },

    // 7 Ley Emiliani (trasladados al lunes siguiente)
    { date: applyLeyEmiliani(year, 1, 6), name: 'Reyes Magos' },
    { date: applyLeyEmiliani(year, 3, 19), name: 'San José' },
    { date: applyLeyEmiliani(year, 6, 29), name: 'San Pedro y San Pablo' },
    { date: applyLeyEmiliani(year, 8, 15), name: 'Asunción de la Virgen' },
    { date: applyLeyEmiliani(year, 10, 12), name: 'Día de la Raza' },
    { date: applyLeyEmiliani(year, 11, 1), name: 'Todos los Santos' },
    { date: applyLeyEmiliani(year, 11, 11), name: 'Independencia de Cartagena' },

    // 5 Calculados desde el Domingo de Pascua
    { date: addDays(easter, -3), name: 'Jueves Santo' },
    { date: addDays(easter, -2), name: 'Viernes Santo' },
    { date: addDays(easter, 43), name: 'Ascensión del Señor' },
    { date: addDays(easter, 64), name: 'Corpus Christi' },
    { date: addDays(easter, 71), name: 'Sagrado Corazón' },
  ];

  const result: ColombiaHoliday[] = rawList
    .map((item) => ({
      date: formatISO(item.date),
      name: item.name,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const map = new Map<string, string>();
  for (const h of result) {
    const existing = map.get(h.date);
    map.set(h.date, existing ? `${existing} / ${h.name}` : h.name);
  }

  holidaysCache.set(year, result);
  holidayMapCache.set(year, map);
  return result;
}

/**
 * Retorna el nombre del festivo oficial colombiano si la fecha ('YYYY-MM-DD') es festivo, o null.
 */
export function getColombiaHolidayName(isoDate: string): string | null {
  const year = Number(isoDate.slice(0, 4));
  if (!year) return null;
  if (!holidayMapCache.has(year)) {
    getColombiaHolidays(year);
  }
  return holidayMapCache.get(year)?.get(isoDate) ?? null;
}

/**
 * Devuelve los festivos oficiales de Colombia correspondientes a un mes ('YYYY-MM').
 */
export function getColombiaHolidaysForMonth(monthKey: string): ColombiaHoliday[] {
  const year = Number(monthKey.slice(0, 4));
  if (!year) return [];
  return getColombiaHolidays(year).filter((h) => h.date.startsWith(monthKey));
}
