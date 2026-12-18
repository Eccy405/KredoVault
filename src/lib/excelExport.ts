import { formatMonthLabel } from './format';
import type { KvTransaction } from '../types/database';

function formatDDMMYYYY(isoDate: string): string {
  const [y, m, d] = isoDate.split('-');
  if (!y || !m || !d) return isoDate;
  return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
}

function formatTodayDDMMYYYY(): string {
  const now = new Date();
  const d = String(now.getDate()).padStart(2, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const y = now.getFullYear();
  return `${d}/${m}/${y}`;
}

/**
 * Genera y descarga un reporte real en Excel (.xlsx) 100 % en el navegador usando ExcelJS,
 * con encabezado oscuro, tarjetas KPI con fórmulas reales (=SUMIF, =A5-C5),
 * tabla con autofiltro, zebra striping y fila de total (=SUM).
 */
export async function exportTransactionsToExcelXLSX(
  transactions: KvTransaction[],
  monthKey?: string
): Promise<void> {
  if (transactions.length === 0) return;

  // Carga diferida para no aumentar el bundle inicial de la PWA
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = ExcelJSModule.default ?? ExcelJSModule;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'EccyPlan';
  workbook.created = new Date();

  const periodLabel = monthKey ? formatMonthLabel(monthKey) : 'Todos los periodos';
  const fileSuffix = monthKey || 'todos';
  const fileName = `EccyPlan_Movimientos_${fileSuffix}.xlsx`;

  const sheet = workbook.addWorksheet('Movimientos', {
    views: [{ state: 'frozen', ySplit: 7 }],
    properties: { defaultRowHeight: 20 },
  });

  // 5 columnas limpias bien dimensionadas (sin ### ni texto truncado)
  sheet.columns = [
    { key: 'date', width: 14 },
    { key: 'type', width: 12 },
    { key: 'category', width: 22 },
    { key: 'description', width: 44 },
    { key: 'amount', width: 20 },
  ];

  // --- Fila 1: Título superior (A1:E1) ---
  sheet.mergeCells('A1:E1');
  const titleCell = sheet.getCell('A1');
  titleCell.value = `EccyPlan — Reporte de Movimientos (${periodLabel})`;
  titleCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF12101C' },
  };
  titleCell.font = {
    name: 'Calibri',
    size: 14,
    bold: true,
    color: { argb: 'FFFFFFFF' },
  };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(1).height = 30;

  // --- Fila 2: Subtítulo de generación (A2:E2) ---
  sheet.mergeCells('A2:E2');
  const subCell = sheet.getCell('A2');
  subCell.value = `Generado el ${formatTodayDDMMYYYY()} · ${transactions.length} ${
    transactions.length === 1 ? 'movimiento' : 'movimientos'
  }`;
  subCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E1B2E' },
  };
  subCell.font = {
    name: 'Calibri',
    size: 10,
    italic: false,
    color: { argb: 'FFC4B5FD' },
  };
  subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(2).height = 20;

  // --- Fila 3: Respiro ---
  sheet.getRow(3).height = 10;

  // Calcular resultados en memoria para cachear el valor de las fórmulas (visores móviles / QuickLook)
  let totalIncome = 0;
  let totalExpenses = 0;
  for (const tx of transactions) {
    const rounded = Math.round(tx.amount);
    if (tx.type === 'income') totalIncome += rounded;
    else totalExpenses += rounded;
  }
  const netBalance = totalIncome - totalExpenses;

  const firstDataRow = 8;
  const lastDataRow = firstDataRow + transactions.length - 1;

  // --- Filas 4–5: Resumen Ejecutivo (3 tarjetas KPI con fórmulas reales) ---
  sheet.mergeCells('A4:B4');
  sheet.mergeCells('A5:B5');
  sheet.mergeCells('C4:D4');
  sheet.mergeCells('C5:D5');

  const kpiBorder = {
    top: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } },
    left: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } },
    bottom: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } },
    right: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } },
  };

  // KPI 1: Total Ingresos
  const incLabel = sheet.getCell('A4');
  incLabel.value = 'TOTAL INGRESOS';
  incLabel.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF047857' } };
  incLabel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
  incLabel.alignment = { vertical: 'middle', horizontal: 'center' };
  incLabel.border = kpiBorder;

  const incVal = sheet.getCell('A5');
  incVal.value = {
    formula: `SUMIF(B${firstDataRow}:B${lastDataRow},"Ingreso",E${firstDataRow}:E${lastDataRow})`,
    result: totalIncome,
  };
  incVal.numFmt = '$ #,##0';
  incVal.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF10B981' } };
  incVal.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
  incVal.alignment = { vertical: 'middle', horizontal: 'center' };
  incVal.border = kpiBorder;

  // KPI 2: Total Egresos
  const expLabel = sheet.getCell('C4');
  expLabel.value = 'TOTAL EGRESOS';
  expLabel.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFBE123C' } };
  expLabel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF1F2' } };
  expLabel.alignment = { vertical: 'middle', horizontal: 'center' };
  expLabel.border = kpiBorder;

  const expVal = sheet.getCell('C5');
  expVal.value = {
    formula: `ABS(SUMIF(B${firstDataRow}:B${lastDataRow},"Egreso",E${firstDataRow}:E${lastDataRow}))`,
    result: totalExpenses,
  };
  expVal.numFmt = '$ #,##0';
  expVal.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFF43F5E' } };
  expVal.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF1F2' } };
  expVal.alignment = { vertical: 'middle', horizontal: 'center' };
  expVal.border = kpiBorder;

  // KPI 3: Balance Neto del Periodo
  const netLabel = sheet.getCell('E4');
  netLabel.value = 'BALANCE NETO';
  netLabel.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF6D28D9' } };
  netLabel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F3FF' } };
  netLabel.alignment = { vertical: 'middle', horizontal: 'center' };
  netLabel.border = kpiBorder;

  const netVal = sheet.getCell('E5');
  netVal.value = {
    formula: 'A5-C5',
    result: netBalance,
  };
  netVal.numFmt = '$ #,##0;-$ #,##0';
  netVal.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF9333EA' } };
  netVal.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F3FF' } };
  netVal.alignment = { vertical: 'middle', horizontal: 'center' };
  netVal.border = kpiBorder;

  // Aplicar borde también a las celdas secundarias de los merges (B4, B5, D4, D5)
  for (const coord of ['B4', 'B5', 'D4', 'D5']) {
    sheet.getCell(coord).border = kpiBorder;
  }

  sheet.getRow(4).height = 18;
  sheet.getRow(5).height = 26;

  // --- Fila 6: Respiro ---
  sheet.getRow(6).height = 10;

  // --- Fila 7: Encabezados de Tabla ---
  const headerRow = sheet.getRow(7);
  headerRow.values = ['Fecha', 'Tipo', 'Categoría', 'Descripción', 'Monto (COP)'];
  headerRow.height = 24;
  headerRow.eachCell((cell, colNumber) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF6D28D9' },
    };
    cell.font = {
      name: 'Calibri',
      size: 11,
      bold: true,
      color: { argb: 'FFFFFFFF' },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: colNumber === 5 ? 'right' : colNumber <= 2 ? 'center' : 'left',
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF5B21B6' } },
      bottom: { style: 'medium', color: { argb: 'FF4C1D95' } },
    };
  });

  // Autofiltro en encabezados
  sheet.autoFilter = {
    from: { row: 7, column: 1 },
    to: { row: 7, column: 5 },
  };

  // --- Filas de Datos (8..lastDataRow) ---
  const thinGridBorder = {
    top: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } },
    left: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } },
    bottom: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } },
    right: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } },
  };

  transactions.forEach((tx, index) => {
    const isIncome = tx.type === 'income';
    const signedAmount = isIncome ? Math.round(tx.amount) : -Math.round(tx.amount);
    const rowNumber = firstDataRow + index;
    const row = sheet.getRow(rowNumber);

    row.values = [
      formatDDMMYYYY(tx.date),
      isIncome ? 'Ingreso' : 'Egreso',
      tx.category,
      tx.description || tx.category,
      signedAmount,
    ];

    const isEven = index % 2 === 1;
    const rowBg = isEven ? 'FFF8FAFC' : 'FFFFFFFF';
    const typeColor = isIncome ? 'FF047857' : 'FFBE123C';

    row.eachCell((cell, colNumber) => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: rowBg },
      };
      cell.border = thinGridBorder;
      cell.font = {
        name: 'Calibri',
        size: 10,
        bold: colNumber === 2 || colNumber === 5,
        color: { argb: colNumber === 2 || colNumber === 5 ? typeColor : 'FF1E293B' },
      };

      if (colNumber === 1 || colNumber === 2) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (colNumber === 4) {
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      } else if (colNumber === 5) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        cell.numFmt = '$ #,##0;-$ #,##0';
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      }
    });

    const descLen = (tx.description || tx.category).length;
    row.height = descLen > 45 ? 32 : 21;
  });

  // --- Fila Final: TOTAL ---
  const totalRowNumber = lastDataRow + 1;
  const totalRow = sheet.getRow(totalRowNumber);
  totalRow.height = 25;
  totalRow.values = [
    '',
    '',
    '',
    'TOTAL NETO DEL PERIODO',
    {
      formula: `SUM(E${firstDataRow}:E${lastDataRow})`,
      result: netBalance,
    },
  ];

  totalRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF5F3FF' },
    };
    cell.font = {
      name: 'Calibri',
      size: 11,
      bold: true,
      color: { argb: colNumber === 5 ? (netBalance >= 0 ? 'FF047857' : 'FFBE123C') : 'FF1E1B2E' },
    };
    cell.border = {
      top: { style: 'double', color: { argb: 'FF6D28D9' } },
      bottom: { style: 'medium', color: { argb: 'FF6D28D9' } },
      left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    };
    if (colNumber === 4) {
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    } else if (colNumber === 5) {
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      cell.numFmt = '$ #,##0;-$ #,##0';
    }
  });

  // --- Descarga en navegador (PC y móvil) ---
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
