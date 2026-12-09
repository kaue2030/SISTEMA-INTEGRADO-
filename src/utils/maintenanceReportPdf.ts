import { KAIA_LOGO_HEIGHT, KAIA_LOGO_HEX_FLATE, KAIA_LOGO_WIDTH } from './kaiaLogoPdf';
import { formatIsoDateDMY } from './invoicePdf';
import {
  formatHoursToHm,
  formatMonthLabelEs,
  type MaintenanceIncidentRecord,
  type MonthlyMaintenanceSummary,
} from './maintenanceHours';

export interface MaintenanceReportPdfInput {
  companyName: string;
  companyCif: string;
  companyCity?: string;
  companyCountry?: string;
  companyPhone?: string;
  companyEmail?: string;
  studioWeb?: string;
  studioHandle?: string;
  clientCode: string;
  clientName: string;
  clientCif: string;
  clientEmail?: string;
  month: string;
  generatedAt: string;
  summary: MonthlyMaintenanceSummary;
  incidents: MaintenanceIncidentRecord[];
  observacionesCierre?: string;
  codigoFacturaExceso?: string;
}

function toWinAnsiBytes(text: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code === 0x20ac) bytes.push(0x80);
    else if (code === 0x2013) bytes.push(0x96);
    else if (code === 0x2014) bytes.push(0x97);
    else if (code >= 0x20 && code <= 0xff) bytes.push(code);
    else bytes.push(0x3f);
  }
  return bytes;
}

function escapePdfText(text: string): string {
  const sanitized = text.replace(/\r?\n/g, ' ').trim();
  const bytes = toWinAnsiBytes(sanitized);
  let out = '';
  for (const b of bytes) {
    if (b === 0x28 || b === 0x29 || b === 0x5c) {
      out += `\\${String.fromCharCode(b)}`;
    } else if (b >= 0x20 && b <= 0x7e) {
      out += String.fromCharCode(b);
    } else {
      out += `\\${b.toString(8).padStart(3, '0')}`;
    }
  }
  return out;
}

function truncateText(text: string, maxLen: number): string {
  const clean = text.replace(/\r?\n/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(0, maxLen - 3))}...`;
}

function wrapTextLines(text: string, maxChars: number, maxLines = 2): string[] {
  const clean = text.replace(/\r?\n/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const next = current ? `${current} ${w}` : w;
    if (next.length <= maxChars) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = w;
      if (lines.length >= maxLines) break;
    }
  }
  if (lines.length < maxLines && current) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    lines[maxLines - 1] = truncateText(lines[maxLines - 1], maxChars);
  }
  return lines;
}

function estimatePdfTextWidth(text: string, size: number, bold = false): number {
  let units = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if ('iIl|!.,:; '.includes(ch)) units += 0.28;
    else if ('mwMW@'.includes(ch)) units += 0.84;
    else if (ch >= 'A' && ch <= 'Z') units += 0.67;
    else if (ch >= '0' && ch <= '9') units += 0.56;
    else if (ch === '€' || ch === '$') units += 0.56;
    else units += 0.5;
  }
  return units * size * (bold ? 1.05 : 1.0);
}

function stringToLatin1Bytes(str: string): Uint8Array {
  const arr = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i += 1) {
    arr[i] = str.charCodeAt(i) & 0xff;
  }
  return arr;
}

export function buildMaintenanceReportPdfBytes(input: MaintenanceReportPdfInput): Uint8Array {
  const monthLabel = formatMonthLabelEs(input.month);
  const visibleIncidents = input.incidents
    .filter((i) => i.visible_cliente)
    .sort((a, b) => (a.fecha === b.fecha ? a.id - b.id : a.fecha.localeCompare(b.fecha)));

  const studioWeb =
    input.studioWeb || (input.companyEmail ? input.companyEmail.split('@')[1] || 'groupkaia.com' : 'groupkaia.com');
  const studioHandle = input.studioHandle || '@groupkaia';
  const studioLocation = `${input.companyCity || 'Madrid'}, ${input.companyCountry || 'ESP'}`.toUpperCase();

  // Paginar entradas del log de incidencias (primera página caben 9 filas cómodas; páginas siguientes 18 filas)
  const firstPageCap = 9;
  const nextPageCap = 18;
  const incidentPages: MaintenanceIncidentRecord[][] = [];
  if (visibleIncidents.length === 0) {
    incidentPages.push([]);
  } else {
    incidentPages.push(visibleIncidents.slice(0, firstPageCap));
    let cursor = firstPageCap;
    while (cursor < visibleIncidents.length) {
      incidentPages.push(visibleIncidents.slice(cursor, cursor + nextPageCap));
      cursor += nextPageCap;
    }
  }

  const totalPages = incidentPages.length;
  const pageStreams: string[] = [];

  for (let pageIdx = 0; pageIdx < totalPages; pageIdx += 1) {
    const ops: string[] = [];
    const setColorRgb = (r: number, g: number, b: number) => ops.push(`${r} ${g} ${b} rg`);
    const setStrokeRgb = (r: number, g: number, b: number) => ops.push(`${r} ${g} ${b} RG`);
    const drawText = (x: number, y: number, text: string, size = 10, bold = false) => {
      const font = bold ? 'F2' : 'F1';
      ops.push(`BT /${font} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${escapePdfText(text)}) Tj ET`);
    };
    const drawRightText = (rightX: number, y: number, text: string, size = 10, bold = false) => {
      drawText(rightX - estimatePdfTextWidth(text, size, bold), y, text, size, bold);
    };
    const drawCenterText = (centerX: number, y: number, text: string, size = 10, bold = false) => {
      drawText(centerX - estimatePdfTextWidth(text, size, bold) / 2, y, text, size, bold);
    };
    const drawLine = (x1: number, y1: number, x2: number, y2: number, width = 0.6) => {
      ops.push(`${width} w ${x1} ${y1} m ${x2} ${y2} l S`);
    };
    const fillRect = (x: number, y: number, w: number, h: number, r: number, g: number, b: number) => {
      ops.push(`${r} ${g} ${b} rg ${x} ${y} ${w} ${h} re f`);
    };

    const pageTag = `${String(pageIdx + 1).padStart(2, '0')} / ${String(totalPages).padStart(2, '0')}`;
    setColorRgb(0.14, 0.14, 0.14);
    drawText(42, 796, truncateText(input.companyName.toUpperCase(), 28), 8, true);
    setColorRgb(0.43, 0.44, 0.45);
    drawCenterText(297.5, 796, 'INFORME MENSUAL DE MANTENIMIENTO', 8, false);
    drawRightText(553, 796, pageTag, 8, false);

    let tableTopY = 740;

    if (pageIdx === 0) {
      setColorRgb(0.43, 0.44, 0.45);
      drawRightText(553, 768, studioLocation, 8, true);

      const logoDrawW = 140;
      const logoDrawH = Number(((logoDrawW * KAIA_LOGO_HEIGHT) / KAIA_LOGO_WIDTH).toFixed(2));
      ops.push(`q ${logoDrawW} 0 0 ${logoDrawH} 42 742 cm /Im1 Do Q`);

      // Hero editorial title
      setColorRgb(0.067, 0.067, 0.067);
      drawText(42, 682, 'Informe mensual', 26, true);
      drawText(42, 654, 'de mantenimiento.', 26, true);

      setStrokeRgb(0.84, 0.83, 0.83);
      setColorRgb(0.43, 0.44, 0.45);
      drawText(340, 697, 'PERIODO', 8, false);
      setColorRgb(0.067, 0.067, 0.067);
      drawRightText(553, 697, monthLabel.toUpperCase(), 9.5, true);
      drawLine(340, 689, 553, 689, 0.6);

      setColorRgb(0.43, 0.44, 0.45);
      drawText(340, 673, 'EMITIDO', 8, false);
      setColorRgb(0.067, 0.067, 0.067);
      drawRightText(553, 673, formatIsoDateDMY(input.generatedAt), 9.5, true);
      drawLine(340, 665, 553, 665, 0.6);

      setColorRgb(0.43, 0.44, 0.45);
      drawText(340, 649, 'ESTADO BOLSA', 8, false);
      setColorRgb(0.067, 0.067, 0.067);
      drawRightText(553, 649, input.summary.estadoBolsa.toUpperCase(), 9.5, true);
      drawLine(340, 641, 553, 641, 0.6);

      // 3 cards: Cliente | Bolsa de horas | Exceso / Facturación
      const cardY = 538;
      const cardH = 82;
      const cardW = 163.5;
      for (const cx of [42, 215.75, 389.5]) {
        fillRect(cx, cardY, cardW, cardH, 0.955, 0.955, 0.955);
      }

      setColorRgb(0.43, 0.44, 0.45);
      drawText(54, 602, 'CLIENTE', 7.5, true);
      setColorRgb(0.067, 0.067, 0.067);
      drawText(54, 586, truncateText(input.clientName, 25), 9, true);
      setColorRgb(0.14, 0.14, 0.14);
      drawText(54, 572, `CIF / NIF ${input.clientCif || '—'}`, 8, false);
      setColorRgb(0.43, 0.44, 0.45);
      drawText(54, 558, truncateText(`Código ${input.clientCode}`, 26), 8, false);

      setColorRgb(0.43, 0.44, 0.45);
      drawText(227.75, 602, 'CONSUMO DEL MES', 7.5, true);
      setColorRgb(0.067, 0.067, 0.067);
      drawText(
        227.75,
        586,
        `${input.summary.horasComputables.toFixed(2)} h / ${input.summary.horasIncluidas.toFixed(2)} h`,
        9.5,
        true
      );
      setColorRgb(0.14, 0.14, 0.14);
      drawText(227.75, 572, `Atendido: ${formatHoursToHm(input.summary.horasComputables)}`, 8, false);
      setColorRgb(0.43, 0.44, 0.45);
      drawText(
        227.75,
        558,
        `${visibleIncidents.length} intervenciones (${input.summary.porcentajeConsumo}%)`,
        8,
        false
      );

      // Card 3: Solid dark if excess > 0 or light neutral
      if (input.summary.horasExcedidas > 0) {
        fillRect(389.5, cardY, cardW, cardH, 0.067, 0.067, 0.067);
        setColorRgb(0.83, 0.83, 0.83);
        drawText(401.5, 602, 'HORAS ADICIONALES', 7.5, true);
        setColorRgb(1, 1, 1);
        drawText(401.5, 584, `${input.summary.horasExcedidas.toFixed(2)} h extra`, 12, true);
        setColorRgb(0.9, 0.9, 0.9);
        drawText(
          401.5,
          568,
          `Tarifa ${input.summary.tarifaHoraExtra.toFixed(2)} €/h · +${input.summary.importeExceso.toFixed(2)} €`,
          8,
          false
        );
        drawText(
          401.5,
          554,
          input.codigoFacturaExceso ? `Factura: ${input.codigoFacturaExceso}` : 'Pendiente de facturar',
          8,
          false
        );
      } else {
        setColorRgb(0.43, 0.44, 0.45);
        drawText(401.5, 602, 'BALANCE DE BOLSA', 7.5, true);
        setColorRgb(0.067, 0.067, 0.067);
        drawText(401.5, 586, `${input.summary.horasRestantes.toFixed(2)} h disponibles`, 9.5, true);
        setColorRgb(0.14, 0.14, 0.14);
        drawText(401.5, 572, 'Sin exceso facturable', 8, false);
        setColorRgb(0.43, 0.44, 0.45);
        drawText(401.5, 558, `Cortesía sin cargo: ${input.summary.horasCortesia.toFixed(2)} h`, 8, false);
      }

      tableTopY = 508;
    } else {
      setColorRgb(0.067, 0.067, 0.067);
      drawText(42, 766, `${input.clientName} · Continuación log ${monthLabel}`, 11, true);
      tableTopY = 740;
    }

    // Incident Log Table Header
    setColorRgb(0.43, 0.44, 0.45);
    drawText(42, tableTopY, 'FECHA / CÓDIGO', 7.5, true);
    drawText(142, tableTopY, 'CANAL / CATEGORÍA', 7.5, true);
    drawText(252, tableTopY, 'INCIDENCIA Y RESOLUCIÓN (LOG)', 7.5, true);
    drawRightText(553, tableTopY, 'TIEMPO', 7.5, true);

    setStrokeRgb(0.067, 0.067, 0.067);
    drawLine(42, tableTopY - 8, 553, tableTopY - 8, 0.9);

    let y = tableTopY - 26;
    const rows = incidentPages[pageIdx];

    if (rows.length === 0) {
      setColorRgb(0.43, 0.44, 0.45);
      drawText(42, y, 'No se registraron incidencias visibles para el cliente durante este periodo.', 9, false);
    } else {
      for (const inc of rows) {
        setColorRgb(0.067, 0.067, 0.067);
        drawText(42, y, formatIsoDateDMY(inc.fecha), 8.5, true);
        setColorRgb(0.43, 0.44, 0.45);
        drawText(42, y - 11, truncateText(inc.codigo, 16), 7.5, false);

        setColorRgb(0.14, 0.14, 0.14);
        drawText(142, y, truncateText(inc.canal, 18), 8.5, false);
        setColorRgb(0.43, 0.44, 0.45);
        drawText(142, y - 11, truncateText(inc.categoria, 18), 7.5, false);

        setColorRgb(0.067, 0.067, 0.067);
        const titleNote = inc.facturable ? inc.titulo : `${inc.titulo} [Cortesía]`;
        drawText(252, y, truncateText(titleNote, 46), 8.5, true);
        setColorRgb(0.32, 0.32, 0.32);
        const descLines = wrapTextLines(inc.descripcion || `Estado: ${inc.estado} · Técnico: ${inc.tecnico}`, 48, 1);
        if (descLines[0]) {
          drawText(252, y - 11, descLines[0], 7.5, false);
        }

        setColorRgb(0.067, 0.067, 0.067);
        drawRightText(553, y, `${inc.duracion_horas.toFixed(2)} h`, 8.5, true);
        setColorRgb(0.43, 0.44, 0.45);
        drawRightText(553, y - 11, formatHoursToHm(inc.duracion_horas), 7.5, false);

        setStrokeRgb(0.88, 0.88, 0.88);
        drawLine(42, y - 19, 553, y - 19, 0.4);
        y -= 32;
      }
    }

    // Bottom Closing Summary on last page
    if (pageIdx === totalPages - 1) {
      setStrokeRgb(0.067, 0.067, 0.067);
      drawLine(42, 118, 553, 118, 0.9);
      setColorRgb(0.067, 0.067, 0.067);
      drawText(42, 102, 'RESUMEN DE CIERRE MENSUAL', 7.5, true);
      setColorRgb(0.25, 0.25, 0.25);
      drawText(
        42,
        88,
        `Plan: ${input.summary.horasIncluidas.toFixed(2)} h incl. · Consumidas: ${input.summary.horasComputables.toFixed(2)} h · Exceso: ${input.summary.horasExcedidas.toFixed(2)} h (${input.summary.importeExceso.toFixed(2)} €)`,
        8,
        false
      );
      if (input.observacionesCierre) {
        drawText(42, 74, truncateText(`Notas: ${input.observacionesCierre}`, 88), 8, false);
      } else {
        drawText(
          42,
          74,
          `Registro técnico emitido por ${input.companyName} (${input.companyCif}).`,
          8,
          false
        );
      }
    }

    setColorRgb(0.43, 0.44, 0.45);
    drawText(42, 34, `[${studioWeb}]   [${studioHandle}]   [${input.companyPhone || '910 000 000'}]`, 7.5, false);
    pageStreams.push(ops.join('\n'));
  }

  // Assemble valid multi-page PDF 1.4
  const objects: string[] = [];
  const pageObjectIds: number[] = [];
  const firstPageObjId = 6;

  // 1: Catalog, 2: Pages (placeholder), 3: Font F1, 4: Font F2, 5: Image Im1
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(''); // placeholder for 2 0 obj Pages
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n');
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n');
  objects.push(
    `5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${KAIA_LOGO_WIDTH} /Height ${KAIA_LOGO_HEIGHT} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter [/ASCIIHexDecode /FlateDecode] /Length ${KAIA_LOGO_HEX_FLATE.length} >>\nstream\n${KAIA_LOGO_HEX_FLATE}\nendstream\nendobj\n`
  );

  let nextId = firstPageObjId;
  for (let p = 0; p < pageStreams.length; p += 1) {
    const pageObjId = nextId;
    const contentObjId = nextId + 1;
    nextId += 2;
    pageObjectIds.push(pageObjId);

    const streamContent = pageStreams[p];
    const streamBytes = stringToLatin1Bytes(streamContent);
    const xobj = p === 0 ? ' /XObject << /Im1 5 0 R >>' : '';

    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xobj} >> /Contents ${contentObjId} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n${streamContent}\nendstream\nendobj\n`
    );
  }

  objects[1] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjectIds.length} >>\nendobj\n`;

  const header = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets: number[] = [0];
  let cursor = header.length;

  for (const obj of objects) {
    offsets.push(cursor);
    cursor += obj.length;
  }

  const xrefStart = cursor;
  const xrefLines = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`];
  for (let i = 1; i <= objects.length; i += 1) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }

  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return stringToLatin1Bytes(header + objects.join('') + xrefLines.join('') + trailer);
}

export function downloadMaintenanceReportPdf(input: MaintenanceReportPdfInput): void {
  const bytes = buildMaintenanceReportPdfBytes(input);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Informe-Mantenimiento-${input.clientCode}-${input.month}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
