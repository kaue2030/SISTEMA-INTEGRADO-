import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSystemManualPdfBytes } from './systemManualPdf';

function latin1Decode(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

test('buildSystemManualPdfBytes generates valid multi-page PDF 1.4 covering all 9 modules and visual buttons', () => {
  const bytes = buildSystemManualPdfBytes('KAIA Studio S.L.');
  const raw = latin1Decode(bytes);

  assert.ok(raw.startsWith('%PDF-1.4'), 'PDF should start with %PDF-1.4');
  assert.ok(raw.trimEnd().endsWith('%%EOF'), 'PDF should end with %%EOF');
  assert.match(raw, /\/Count 10\b/, 'Cover page + 9 modules = 10 pages');

  // Verify visual button labels appear inside PDF streams
  assert.ok(raw.includes('Instalar FacturaScripts'), 'Module 01 primary button present');
  assert.ok(raw.includes('+ Nueva factura de venta'), 'Module 02 primary button present');
  assert.ok(raw.includes('Nuevo cliente'), 'Module 03 primary button present');
  assert.ok(raw.includes('+ Nuevo documento'), 'Module 04 primary button present');
  assert.ok(raw.includes('Descargar PDF informe'), 'Module 07 PDF button present');
  assert.ok(raw.includes('Facturar exceso'), 'Module 07 billing button present');
  assert.ok(raw.includes('Ejecutar Cron ahora'), 'Module 09 cron button present');
});
