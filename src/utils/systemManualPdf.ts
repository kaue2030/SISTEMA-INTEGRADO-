import { KAIA_LOGO_HEIGHT, KAIA_LOGO_HEX_FLATE, KAIA_LOGO_WIDTH } from './kaiaLogoPdf';
import { MANUAL_CHAPTERS, SYSTEM_OVERVIEW, type ManualUiButton } from '../data/systemManualData';

function toWinAnsiBytes(text: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code === 0x20ac) bytes.push(0x80);
    else if (code === 0x2013) bytes.push(0x96);
    else if (code === 0x2014) bytes.push(0x97);
    else if (code === 0x2264) {
      // ≤ -> <=
      bytes.push(0x3c, 0x3d);
    } else if (code === 0x2192) {
      // → -> ->
      bytes.push(0x2d, 0x3e);
    } else if (code >= 0x20 && code <= 0xff) {
      bytes.push(code);
    } else {
      bytes.push(0x3f);
    }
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

function wrapTextLines(text: string, maxChars: number, maxLines = 4): string[] {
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

export function buildSystemManualPdfBytes(companyName = 'FacturaScripts ERP'): Uint8Array {
  const totalPages = 1 + MANUAL_CHAPTERS.length;
  const pageStreams: string[] = [];
  const issuedDate = new Date().toISOString().slice(0, 10);

  const createCanvasHelpers = (ops: string[]) => {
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
    const strokeRect = (x: number, y: number, w: number, h: number, width = 0.7) => {
      ops.push(`${width} w ${x} ${y} ${w} ${h} re S`);
    };

    // Draw a visual UI button badge inside PDF (black primary, gray tab, or bordered white secondary)
    const drawButtonBadge = (x: number, yBottom: number, btn: ManualUiButton, maxRightX = 545): number => {
      const label = truncateText(btn.label, 34);
      const fontSize = 7.5;
      const textW = estimatePdfTextWidth(label, fontSize, true);
      const btnW = Math.min(Math.max(42, textW + 16), maxRightX - x);
      const btnH = 15;
      if (btnW < 30) return 0;

      if (btn.variant === 'primary' || btn.variant === 'sidebar') {
        fillRect(x, yBottom, btnW, btnH, 0.067, 0.067, 0.067);
        setColorRgb(0.98, 0.98, 0.98);
      } else if (btn.variant === 'tab' || btn.variant === 'chip') {
        fillRect(x, yBottom, btnW, btnH, 0.906, 0.898, 0.898);
        setStrokeRgb(0.75, 0.74, 0.74);
        strokeRect(x, yBottom, btnW, btnH, 0.5);
        setColorRgb(0.067, 0.067, 0.067);
      } else {
        fillRect(x, yBottom, btnW, btnH, 1, 1, 1);
        setStrokeRgb(0.75, 0.74, 0.74);
        strokeRect(x, yBottom, btnW, btnH, 0.6);
        setColorRgb(0.14, 0.14, 0.14);
      }
      drawCenterText(x + btnW / 2, yBottom + 4.8, label, fontSize, true);
      return btnW;
    };

    const drawHeaderBar = (pageNum: number, subtitle: string) => {
      const pageTag = `${String(pageNum).padStart(2, '0')} / ${String(totalPages).padStart(2, '0')}`;
      setColorRgb(0.14, 0.14, 0.14);
      drawText(42, 800, truncateText(companyName.toUpperCase(), 26), 8, true);
      setColorRgb(0.43, 0.44, 0.45);
      drawCenterText(297.5, 800, truncateText(subtitle.toUpperCase(), 42), 8, false);
      drawRightText(553, 800, pageTag, 8, false);
      setStrokeRgb(0.84, 0.83, 0.83);
      drawLine(42, 790, 553, 790, 0.6);
    };

    const drawFooterBar = () => {
      setStrokeRgb(0.84, 0.83, 0.83);
      drawLine(42, 46, 553, 46, 0.5);
      setColorRgb(0.43, 0.44, 0.45);
      drawText(42, 32, 'FacturaScripts ERP · Manual Visual del Sistema y Guía Paso a Paso', 7.5, false);
      drawRightText(553, 32, `Generado el ${issuedDate}`, 7.5, false);
    };

    return {
      setColorRgb,
      setStrokeRgb,
      drawText,
      drawRightText,
      drawCenterText,
      drawLine,
      fillRect,
      strokeRect,
      drawButtonBadge,
      drawHeaderBar,
      drawFooterBar,
    };
  };

  // PAGE 1: Cover, Purpose, Architecture & Visual System Map
  {
    const ops: string[] = [];
    const h = createCanvasHelpers(ops);
    h.drawHeaderBar(1, 'Manual Visual del Sistema');

    const logoDrawW = 142;
    const logoDrawH = Number(((logoDrawW * KAIA_LOGO_HEIGHT) / KAIA_LOGO_WIDTH).toFixed(2));
    ops.push(`q ${logoDrawW} 0 0 ${logoDrawH} 42 738 cm /Im1 Do Q`);

    h.setColorRgb(0.43, 0.44, 0.45);
    h.drawRightText(553, 764, 'DOCUMENTACIÓN INTEGRAL', 8, true);

    h.setColorRgb(0.067, 0.067, 0.067);
    h.drawText(42, 684, 'Manual visual', 28, true);
    h.drawText(42, 653, 'del sistema ERP.', 28, true);

    h.setStrokeRgb(0.84, 0.83, 0.83);
    h.setColorRgb(0.43, 0.44, 0.45);
    h.drawText(340, 697, 'VERSIÓN', 8, false);
    h.setColorRgb(0.067, 0.067, 0.067);
    h.drawRightText(553, 697, '2026.72', 10, true);
    h.drawLine(340, 689, 553, 689, 0.6);

    h.setColorRgb(0.43, 0.44, 0.45);
    h.drawText(340, 673, 'EMPRESA', 8, false);
    h.setColorRgb(0.067, 0.067, 0.067);
    h.drawRightText(553, 673, truncateText(companyName, 24), 9.5, true);
    h.drawLine(340, 665, 553, 665, 0.6);

    h.setColorRgb(0.43, 0.44, 0.45);
    h.drawText(340, 649, 'COBERTURA', 8, false);
    h.setColorRgb(0.067, 0.067, 0.067);
    h.drawRightText(553, 649, '9 MÓDULOS COMPLETOS', 9.5, true);
    h.drawLine(340, 641, 553, 641, 0.6);

    // Purpose card
    h.fillRect(42, 534, 511, 88, 0.955, 0.955, 0.955);
    h.setColorRgb(0.43, 0.44, 0.45);
    h.drawText(54, 604, '1. ¿PARA QUÉ SIRVE ESTE SISTEMA?', 8, true);
    h.setColorRgb(0.14, 0.14, 0.14);
    const purposeLines = wrapTextLines(SYSTEM_OVERVIEW.purpose, 92, 4);
    purposeLines.forEach((line, idx) => {
      h.drawText(54, 586 - idx * 13, line, 9, false);
    });

    // Architecture pillars
    h.setColorRgb(0.067, 0.067, 0.067);
    h.drawText(42, 508, '2. PILARES TÉCNICOS Y OPERATIVOS', 8.5, true);
    let ay = 490;
    SYSTEM_OVERVIEW.architectureSummary.forEach((item, idx) => {
      h.setColorRgb(0.067, 0.067, 0.067);
      h.drawText(42, ay, `0${idx + 1}.`, 8.5, true);
      h.setColorRgb(0.22, 0.22, 0.22);
      const wrapped = wrapTextLines(item, 88, 2);
      wrapped.forEach((wl, wIdx) => {
        h.drawText(64, ay - wIdx * 11, wl, 8.5, false);
      });
      ay -= wrapped.length > 1 ? 26 : 16;
    });

    // Visual 3x3 Module Flow Grid
    h.setColorRgb(0.067, 0.067, 0.067);
    h.drawText(42, 344, '3. MAPA VISUAL DE MÓDULOS Y BOTONES PRINCIPALES', 8.5, true);
    const cols = 3;
    const boxW = 163;
    const boxH = 74;
    const gapX = 11;
    const gapY = 12;

    MANUAL_CHAPTERS.forEach((ch, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const bx = 42 + col * (boxW + gapX);
      const by = 256 - row * (boxH + gapY);

      h.fillRect(bx, by, boxW, boxH, 0.975, 0.975, 0.975);
      h.setStrokeRgb(0.84, 0.83, 0.83);
      h.strokeRect(bx, by, boxW, boxH, 0.6);

      h.fillRect(bx + 8, by + boxH - 22, 22, 14, 0.067, 0.067, 0.067);
      h.setColorRgb(0.98, 0.98, 0.98);
      h.drawCenterText(bx + 19, by + boxH - 18, ch.code, 7.5, true);

      h.setColorRgb(0.067, 0.067, 0.067);
      h.drawText(bx + 35, by + boxH - 18, truncateText(ch.title.split(':')[0].split(',')[0], 21), 8, true);

      h.setColorRgb(0.43, 0.44, 0.45);
      h.drawText(bx + 8, by + 35, truncateText(ch.subtitle, 30), 7, false);

      const firstBtn = ch.steps[0]?.uiButtons[0];
      if (firstBtn) {
        h.drawButtonBadge(bx + 8, by + 9, firstBtn, bx + boxW - 8);
      }
    });

    h.drawFooterBar();
    pageStreams.push(ops.join('\n'));
  }

  // PAGES 2..10: One dedicated visual page per module
  MANUAL_CHAPTERS.forEach((ch, idx) => {
    const ops: string[] = [];
    const h = createCanvasHelpers(ops);
    const pageNum = idx + 2;
    h.drawHeaderBar(pageNum, `Módulo ${ch.code} · Guía Visual`);

    // Module title block
    h.fillRect(42, 738, 36, 20, 0.067, 0.067, 0.067);
    h.setColorRgb(0.98, 0.98, 0.98);
    h.drawCenterText(60, 744.5, `M${ch.code}`, 9, true);

    h.setColorRgb(0.067, 0.067, 0.067);
    h.drawText(86, 747, truncateText(ch.title, 54), 13.5, true);
    h.setColorRgb(0.43, 0.44, 0.45);
    h.drawText(86, 734, truncateText(ch.subtitle, 78), 8.5, false);

    // Purpose + Key Rules box
    h.fillRect(42, 622, 511, 98, 0.96, 0.96, 0.96);
    h.setStrokeRgb(0.84, 0.83, 0.83);
    h.strokeRect(42, 622, 511, 98, 0.6);

    h.setColorRgb(0.43, 0.44, 0.45);
    h.drawText(52, 704, '¿PARA QUÉ SIRVE?', 7.5, true);
    h.setColorRgb(0.14, 0.14, 0.14);
    const purLines = wrapTextLines(ch.purpose, 42, 5);
    purLines.forEach((line, lIdx) => {
      h.drawText(52, 690 - lIdx * 12, line, 8, false);
    });

    h.setStrokeRgb(0.84, 0.83, 0.83);
    h.drawLine(270, 630, 270, 712, 0.5);

    h.setColorRgb(0.43, 0.44, 0.45);
    h.drawText(282, 704, 'REGLAS CLAVE', 7.5, true);
    let ry = 690;
    ch.keyRules.slice(0, 3).forEach((rule) => {
      h.setColorRgb(0.14, 0.14, 0.14);
      const rLines = wrapTextLines(`- ${rule}`, 48, 2);
      rLines.forEach((rl) => {
        if (ry >= 628) {
          h.drawText(282, ry, rl, 7.5, false);
          ry -= 10.5;
        }
      });
      ry -= 2;
    });

    // Visual Screen Toolbar Strip showing all module buttons
    h.fillRect(42, 560, 511, 50, 0.985, 0.985, 0.985);
    h.setStrokeRgb(0.14, 0.14, 0.14);
    h.strokeRect(42, 560, 511, 50, 0.8);
    h.fillRect(42, 594, 511, 16, 0.14, 0.14, 0.14);
    h.setColorRgb(0.98, 0.98, 0.98);
    h.drawText(52, 599, `BOTONES VISUALES EN PANTALLA · ${truncateText(ch.title.split(':')[0], 45)}`, 7.5, true);

    const allModuleButtons = ch.steps.flatMap((s) => s.uiButtons).slice(0, 5);
    let bx = 52;
    for (const btn of allModuleButtons) {
      if (bx > 475) break;
      const drawnW = h.drawButtonBadge(bx, 570, btn, 543);
      if (drawnW <= 0) break;
      bx += drawnW + 8;
    }

    // Step-by-step instructions with visual button badges inside each step
    h.setColorRgb(0.067, 0.067, 0.067);
    h.drawText(42, 540, 'GUÍA VISUAL PASO A PASO', 8.5, true);

    let sy = 524;
    for (const st of ch.steps) {
      const cardH = 104;
      const cardBottom = sy - cardH;

      h.fillRect(42, cardBottom, 511, cardH, 1, 1, 1);
      h.setStrokeRgb(0.84, 0.83, 0.83);
      h.strokeRect(42, cardBottom, 511, cardH, 0.6);

      // Step badge
      h.fillRect(52, sy - 22, 16, 15, 0.067, 0.067, 0.067);
      h.setColorRgb(0.98, 0.98, 0.98);
      h.drawCenterText(60, sy - 17.5, String(st.stepNumber), 8.5, true);

      h.setColorRgb(0.067, 0.067, 0.067);
      h.drawText(75, sy - 17.5, truncateText(st.title, 65), 9.5, true);

      // Visual button badges for this step
      let sbx = 52;
      h.setColorRgb(0.43, 0.44, 0.45);
      h.drawText(52, sy - 37, 'PULSA:', 7, true);
      sbx = 88;
      for (const btn of st.uiButtons.slice(0, 4)) {
        if (sbx > 475) break;
        const w = h.drawButtonBadge(sbx, sy - 42, btn, 542);
        if (w <= 0) break;
        sbx += w + 6;
      }

      // Qué hacer & Resultado
      h.setColorRgb(0.14, 0.14, 0.14);
      const actLines = wrapTextLines(`Qué hacer: ${st.action}`, 94, 2);
      actLines.forEach((al, aIdx) => {
        h.drawText(52, sy - 58 - aIdx * 11, al, 8, false);
      });

      h.setColorRgb(0.38, 0.4, 0.42);
      const resLines = wrapTextLines(`Resultado: ${st.result}`, 94, 2);
      resLines.forEach((rl, rIdx) => {
        h.drawText(52, sy - 83 - rIdx * 10.5, rl, 7.5, false);
      });

      sy -= cardH + 10;
    }

    // Bottom Technical Spec Strip
    h.fillRect(42, 64, 511, 56, 0.955, 0.955, 0.955);
    h.setStrokeRgb(0.84, 0.83, 0.83);
    h.strokeRect(42, 64, 511, 56, 0.6);

    h.setColorRgb(0.43, 0.44, 0.45);
    h.drawText(52, 106, 'ENDPOINTS API', 7, true);
    h.drawText(260, 106, 'TABLAS SQLITE', 7, true);
    h.drawText(410, 106, 'SALIDA PRINCIPAL', 7, true);

    h.setColorRgb(0.14, 0.14, 0.14);
    wrapTextLines(ch.technicalNotes.endpoints.join(' · '), 38, 2).forEach((l, i) => {
      h.drawText(52, 93 - i * 10, l, 7, false);
    });
    wrapTextLines(ch.technicalNotes.tables.join(' · '), 26, 2).forEach((l, i) => {
      h.drawText(260, 93 - i * 10, l, 7, false);
    });
    wrapTextLines(ch.technicalNotes.outputs, 28, 2).forEach((l, i) => {
      h.drawText(410, 93 - i * 10, l, 7, false);
    });

    h.drawFooterBar();
    pageStreams.push(ops.join('\n'));
  });

  // Assemble multi-page PDF 1.4
  const objects: string[] = [];
  const pageObjectIds: number[] = [];
  const firstPageObjId = 6;

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(''); // placeholder 2 0 obj Pages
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

export function downloadSystemManualPdf(companyName = 'FacturaScripts ERP'): void {
  const bytes = buildSystemManualPdfBytes(companyName);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'manual-sistema-facturascripts-erp.pdf';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
