import { formatIsoDateDMY } from './invoicePdf';
import {
  KAIA_LOGO_HEIGHT,
  KAIA_LOGO_HEX_FLATE,
  KAIA_LOGO_WIDTH,
} from './kaiaLogoPdf';

export type KaiaContractKind =
  | 'servicios-web'
  | 'anexo-anticipo'
  | 'mantenimiento-mrr'
  | 'nda'
  | 'custom';

export interface ContractClause {
  heading: string;
  body: string;
}

export interface ContractPdfInput {
  kind: KaiaContractKind;
  codigo: string;
  fecha: string;
  title?: string;
  subtitle?: string;
  providerName: string;
  providerCif: string;
  providerCity: string;
  providerEmail: string;
  providerPhone?: string;
  clientName: string;
  clientCif?: string;
  clientCity?: string;
  clientEmail?: string;
  scopeSummary?: string;
  amountEur?: number;
  paymentTerms?: string;
  durationLabel?: string;
  customClauses?: ContractClause[];
}

export function getContractTemplateSpec(
  kind: KaiaContractKind,
  input: Pick<
    ContractPdfInput,
    'clientName' | 'scopeSummary' | 'amountEur' | 'paymentTerms' | 'durationLabel' | 'title' | 'subtitle' | 'customClauses'
  >
): {
  title: string;
  subtitle: string;
  clauses: ContractClause[];
} {
  const client = input.clientName.trim() || '[RAZÓN SOCIAL / CLIENTE]';
  const scope =
    input.scopeSummary?.trim() ||
    'Diseño, desarrollo, optimización SEO base, adaptación RGPD/LSSI y puesta en producción de plataforma digital.';
  const amount =
    typeof input.amountEur === 'number' && input.amountEur > 0
      ? `${input.amountEur.toFixed(2)} € (IVA no incluido salvo indicación expresa en presupuesto)`
      : 'Según presupuesto aprobado adjunto al presente expediente';
  const paymentTerms =
    input.paymentTerms?.trim() ||
    '50 % en concepto de anticipo al inicio de los trabajos (Anexo V) y 50 % restante a la entrega técnica.';
  const duration = input.durationLabel?.trim() || '2 a 4 semanas desde la entrega de accesos y material base';

  if (kind === 'anexo-anticipo') {
    return {
      title: input.title?.trim() || 'ANEXO V · ORDEN DE TRABAJO Y ANTICIPO',
      subtitle: input.subtitle?.trim() || 'Activación de proyecto digital y confirmación de alcance cerrado',
      clauses: input.customClauses?.length
        ? input.customClauses
        : [
            {
              heading: '1. Objeto y alcance cerrado',
              body: `Grupo KAIA ejecutará para ${client} los trabajos descritos en: ${scope} Cualquier funcionalidad fuera de este alcance se presupuestará mediante anexo independiente.`,
            },
            {
              heading: '2. Anticipo del 50 % e inicio de producción',
              body: `El importe acordado asciende a ${amount}. Condiciones: ${paymentTerms} El cómputo del plazo de entrega (${duration}) comienza tras confirmarse el abono del anticipo.`,
            },
            {
              heading: '3. Rondas de revisión y entrega',
              body: 'El proyecto incluye hasta 2 rondas de ajustes sobre la propuesta aprobada. A la finalización se entregará guía de edición, accesos y factura definitiva.',
            },
            {
              heading: '4. Protección de datos y jurisdicción',
              body: 'Ambas partes cumplen el RGPD (UE) 2016/679 y la LOPDGDD 3/2018. Para cualquier controversia serán competentes los Juzgados y Tribunales de Madrid.',
            },
          ],
    };
  }

  if (kind === 'mantenimiento-mrr') {
    return {
      title: input.title?.trim() || 'CONTRATO DE MANTENIMIENTO Y SOPORTE (MRR)',
      subtitle: input.subtitle?.trim() || 'Continuidad técnica, copias de seguridad, seguridad y bolsa mensual de horas',
      clauses: input.customClauses?.length
        ? input.customClauses
        : [
            {
              heading: '1. Servicios incluidos en la cuota mensual',
              body: `Grupo KAIA prestará a ${client} soporte evolutivo y preventivo sobre: ${scope} Incluye copias de seguridad periódicas, monitorización SSL/uptime, actualizaciones seguras y bolsa mensual de cambios menores.`,
            },
            {
              heading: '2. Acuerdos de nivel de servicio (SLA)',
              body: 'Incidencia crítica (web caída o formulario bloqueado): respuesta máx. 2 h. Alta: 8 h. Media: 48 h. Baja (ajustes de texto u horarios): hasta 5 días laborables.',
            },
            {
              heading: '3. Cuota recurrente y exceso de horas',
              body: `Cuota acordada: ${amount}. Forma de cobro: ${paymentTerms} Las horas adicionales fuera de la bolsa mensual se registrarán en el parte mensual y se facturarán a tarifa vigente (45 €/h).`,
            },
            {
              heading: '4. Duración, baja sin permanencia y confidencialidad',
              body: `Vigencia inicial: ${duration}, renovable mensualmente. Cualquiera de las partes podrá resolver el servicio con preaviso escrito de 15 días naturales antes del siguiente ciclo.`,
            },
          ],
    };
  }

  if (kind === 'nda') {
    return {
      title: input.title?.trim() || 'ACUERDO DE CONFIDENCIALIDAD (NDA) Y RGPD',
      subtitle: input.subtitle?.trim() || 'Custodia de credenciales, datos comerciales y propiedad intelectual',
      clauses: input.customClauses?.length
        ? input.customClauses
        : [
            {
              heading: '1. Información confidencial cubierta',
              body: `Tendrán carácter confidencial todos los accesos técnicos, credenciales cifradas, listados de clientes, tarifas, códigos fuente, bases de datos y documentación intercambiada entre Grupo KAIA y ${client}.`,
            },
            {
              heading: '2. Obligación de custodia y no divulgación',
              body: 'La parte receptora aplicará medidas técnicas equivalentes a cifrado AES-256-GCM en reposo y se abstendrá de ceder, publicar o explotar información confidencial para fines ajenos al proyecto.',
            },
            {
              heading: '3. Tratamiento de datos personales (RGPD / LOPDGDD)',
              body: 'Cuando Grupo KAIA acceda a ficheros con datos personales propiedad del cliente actuará exclusivamente como Encargado del Tratamiento conforme al artículo 28 del Reglamento (UE) 2016/679.',
            },
            {
              heading: '4. Vigencia y devolución de soportes',
              body: `Las obligaciones de secreto permanecerán vigentes durante la relación contractual (${duration}) y durante los 3 años posteriores a su finalización.`,
            },
          ],
    };
  }

  if (kind === 'custom' && input.customClauses?.length) {
    return {
      title: input.title?.trim() || 'DOCUMENTO CONTRACTUAL GRUPO KAIA',
      subtitle: input.subtitle?.trim() || `Expediente ${client}`,
      clauses: input.customClauses,
    };
  }

  return {
    title: input.title?.trim() || 'CONTRATO DE PRESTACIÓN DE SERVICIOS WEB',
    subtitle: input.subtitle?.trim() || 'Desarrollo digital, diseño corporativo, entrega y derechos de uso',
    clauses: [
      {
        heading: '1. Objeto del contrato',
        body: `El Prestador (Grupo KAIA) se compromete a diseñar, desarrollar y entregar para ${client} la solución digital acordada: ${scope}`,
      },
      {
        heading: '2. Plazo de ejecución y colaboración del Cliente',
        body: `El plazo estimado de entrega es de ${duration}. El Cliente facilitará en tiempo los logotipos, textos legales y accesos a dominio/hosting necesarios para no demorar los hitos.`,
      },
      {
        heading: '3. Precio, facturación VeriFactu y forma de pago',
        body: `El precio pactado es ${amount}. Calendario de pagos: ${paymentTerms} Todas las facturas se emitirán conforme a la normativa fiscal vigente.`,
      },
      {
        heading: '4. Propiedad intelectual y dominio',
        body: 'Una vez satisfecho el 100 % del importe total, el Cliente adquiere la titularidad plena de los entregables finales y el dominio permanecerá siempre registrado a nombre del Cliente.',
      },
      {
        heading: '5. Garantía técnica, confidencialidad y fuero',
        body: 'Se incluye garantía de 7 días laborables tras la publicación para corregir incidencias técnicas imputables al desarrollo. Ambas partes se someten al RGPD y a los juzgados de Madrid.',
      },
    ],
  };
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

function wrapTextLines(text: string, maxChars = 90): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current += ` ${w}`;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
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

export function buildContractPdfBytes(input: ContractPdfInput): Uint8Array {
  const spec = getContractTemplateSpec(input.kind, input);
  const formattedDate = formatIsoDateDMY(input.fecha);
  const pages: string[][] = [[]];
  let ops = pages[0];

  const setColorRgb = (r: number, g: number, b: number) => ops.push(`${r} ${g} ${b} rg`);
  const setStrokeRgb = (r: number, g: number, b: number) => ops.push(`${r} ${g} ${b} RG`);
  const drawText = (x: number, y: number, text: string, size = 10, bold = false) => {
    const font = bold ? 'F2' : 'F1';
    ops.push(`BT /${font} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${escapePdfText(text)}) Tj ET`);
  };
  const drawRightText = (rightX: number, y: number, text: string, size = 10, bold = false) => {
    drawText(rightX - estimatePdfTextWidth(text, size, bold), y, text, size, bold);
  };
  const drawLine = (x1: number, y1: number, x2: number, y2: number, width = 0.6) => {
    ops.push(`${width} w ${x1} ${y1} m ${x2} ${y2} l S`);
  };
  const fillRect = (x: number, y: number, w: number, h: number, r: number, g: number, b: number) => {
    ops.push(`${r} ${g} ${b} rg ${x} ${y} ${w} ${h} re f`);
  };

  // Page 1 Header
  setColorRgb(0.14, 0.14, 0.14);
  drawText(42, 796, truncateText(input.providerName.toUpperCase(), 32), 8, true);
  setColorRgb(0.43, 0.44, 0.45);
  drawRightText(553, 796, `${input.codigo} · ${formattedDate}`, 8, false);

  const logoDrawW = 136;
  const logoDrawH = Number(((logoDrawW * KAIA_LOGO_HEIGHT) / KAIA_LOGO_WIDTH).toFixed(2));
  ops.push(`q ${logoDrawW} 0 0 ${logoDrawH} 42 746 cm /Im1 Do Q`);
  setColorRgb(0.43, 0.44, 0.45);
  drawRightText(553, 764, `${input.providerCity.toUpperCase()}, ESPAÑA`, 8, true);

  // Title & Subtitle
  setColorRgb(0.067, 0.067, 0.067);
  drawText(42, 704, truncateText(spec.title, 48), 16, true);
  setColorRgb(0.35, 0.35, 0.38);
  drawText(42, 686, truncateText(spec.subtitle, 82), 9, false);
  setStrokeRgb(0.067, 0.067, 0.067);
  drawLine(42, 676, 553, 676, 0.9);

  // Two-column party summary cards
  fillRect(42, 588, 248, 76, 0.96, 0.96, 0.96);
  fillRect(305, 588, 248, 76, 0.96, 0.96, 0.96);

  setColorRgb(0.43, 0.44, 0.45);
  drawText(54, 646, 'EL PRESTADOR (GRUPO KAIA)', 7.5, true);
  setColorRgb(0.067, 0.067, 0.067);
  drawText(54, 631, truncateText(input.providerName, 36), 9, true);
  setColorRgb(0.22, 0.22, 0.25);
  drawText(54, 617, `CIF / NIF: ${input.providerCif}`, 8, false);
  drawText(54, 603, truncateText(`${input.providerCity} · ${input.providerEmail}`, 38), 8, false);

  setColorRgb(0.43, 0.44, 0.45);
  drawText(317, 646, 'EL CLIENTE / CONTRATANTE', 7.5, true);
  setColorRgb(0.067, 0.067, 0.067);
  drawText(317, 631, truncateText(input.clientName, 36), 9, true);
  setColorRgb(0.22, 0.22, 0.25);
  drawText(317, 617, `CIF / NIF: ${input.clientCif || 'PENDIENTE'}`, 8, false);
  drawText(
    317,
    603,
    truncateText(`${input.clientCity || 'Madrid'}${input.clientEmail ? ` · ${input.clientEmail}` : ''}`, 38),
    8,
    false
  );

  // Economic strip if amount provided
  let y = 562;
  if ((typeof input.amountEur === 'number' && input.amountEur > 0) || input.paymentTerms) {
    fillRect(42, 540, 511, 34, 0.067, 0.067, 0.067);
    setColorRgb(0.83, 0.83, 0.85);
    drawText(54, 561, 'IMPORTE / CONDICIONES', 7, true);
    setColorRgb(1, 1, 1);
    const econLine = [
      typeof input.amountEur === 'number' && input.amountEur > 0 ? `Base: ${input.amountEur.toFixed(2)} EUR` : '',
      input.paymentTerms || '',
    ]
      .filter(Boolean)
      .join(' · ');
    drawText(54, 548, truncateText(econLine, 84), 8.5, true);
    y = 516;
  }

  const startNextPage = () => {
    const newOps: string[] = [];
    pages.push(newOps);
    ops = newOps;
    const pageNum = pages.length;
    setColorRgb(0.43, 0.44, 0.45);
    drawText(42, 796, truncateText(spec.title, 44), 8, true);
    drawRightText(553, 796, `${input.codigo} · Pág. ${pageNum}`, 8, false);
    setStrokeRgb(0.84, 0.84, 0.86);
    drawLine(42, 786, 553, 786, 0.5);
    y = 764;
  };

  for (const clause of spec.clauses) {
    const bodyLines = wrapTextLines(clause.body, 92);
    const needed = 18 + bodyLines.length * 12.5 + 10;
    if (y - needed < 130) {
      startNextPage();
    }
    setColorRgb(0.067, 0.067, 0.067);
    drawText(42, y, truncateText(clause.heading, 78), 9.5, true);
    y -= 15;
    setColorRgb(0.22, 0.22, 0.25);
    for (const line of bodyLines) {
      drawText(42, y, line, 8.5, false);
      y -= 12.5;
    }
    y -= 8;
  }

  // Signature block on final page
  if (y < 140) {
    startNextPage();
  }
  const sigY = Math.max(82, y - 24);
  setStrokeRgb(0.75, 0.75, 0.78);
  drawLine(42, sigY + 26, 255, sigY + 26, 0.6);
  drawLine(340, sigY + 26, 553, sigY + 26, 0.6);

  setColorRgb(0.067, 0.067, 0.067);
  drawText(42, sigY + 12, `Por ${truncateText(input.providerName, 32)}`, 8.5, true);
  drawText(340, sigY + 12, `Por ${truncateText(input.clientName, 32)}`, 8.5, true);
  setColorRgb(0.43, 0.44, 0.45);
  drawText(42, sigY, `Fecha: ${formattedDate} · ${input.providerCity}`, 7.5, false);
  drawText(340, sigY, 'Firma y conformidad del Cliente', 7.5, false);

  // Footers on every page
  pages.forEach((pOps, idx) => {
    ops = pOps;
    setColorRgb(0.43, 0.44, 0.45);
    drawText(
      42,
      34,
      `${input.providerEmail} · ${input.codigo} · Pág. 0${idx + 1} / 0${pages.length}`,
      7.5,
      false
    );
  });

  // Assemble PDF 1.4 objects
  // 1: Catalog, 2: Pages, 3: Font F1, 4: Font F2, 5: Image XObject Im1
  // For each page i: pageObjId = 6 + i*2, contentObjId = 7 + i*2
  const pageObjIds = pages.map((_, i) => 6 + i * 2);
  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`,
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
    `5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${KAIA_LOGO_WIDTH} /Height ${KAIA_LOGO_HEIGHT} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter [/ASCIIHexDecode /FlateDecode] /Length ${KAIA_LOGO_HEX_FLATE.length} >>\nstream\n${KAIA_LOGO_HEX_FLATE}\nendstream\nendobj\n`,
  ];

  pages.forEach((pOps, i) => {
    const pageObjId = 6 + i * 2;
    const contentObjId = 7 + i * 2;
    const streamContent = pOps.join('\n');
    const streamLen = stringToLatin1Bytes(streamContent).length;
    const xobjRef = i === 0 ? ' /XObject << /Im1 5 0 R >>' : '';
    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xobjRef} >> /Contents ${contentObjId} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${streamLen} >>\nstream\n${streamContent}\nendstream\nendobj\n`
    );
  });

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
