import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWorkspaceMarkdownExport,
  compilePromptTemplate,
  extractPromptVariables,
  filterPromptItems,
  parseBodyPreview,
} from './promptParser';
import type { BrandVoice, PromptItem, PromptWorkspace, WorkspaceColumn } from './promptVaultTypes';

const sampleVoice: BrandVoice = {
  id: 'v1',
  name: 'Voz Editorial Clara',
  summary: 'Directa y sin tecnicismos innecesarios',
  audience: 'Fundadores',
  systemInstruction: 'Escribe con claridad, frases cortas y ejemplos concretos.',
  doRules: ['Usar voz activa'],
  dontRules: ['Evitar relleno'],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

test('extractPromptVariables extracts unique variables in appearance order', () => {
  const vars = extractPromptVariables(
    'Crea un hilo sobre {{tema}} para {{audiencia}}. Recuerda enfocar {{tema}} en {{beneficio clave}}.'
  );
  assert.deepEqual(vars, ['tema', 'audiencia', 'beneficio clave']);
});

test('compilePromptTemplate substitutes provided values and optionally prepends voice', () => {
  const out = compilePromptTemplate(
    'Analiza {{producto}} para {{audiencia}}.',
    { producto: 'PromptVault', audiencia: 'equipos de producto' },
    sampleVoice,
    true
  );
  assert.match(out, /\[Contexto \/ Voz: Voz Editorial Clara\]/);
  assert.match(out, /Analiza PromptVault para equipos de producto\./);
});

test('parseBodyPreview extracts bullets and prose lines cleanly', () => {
  const preview = parseBodyPreview(
    '- Primer punto clave\n- Segundo punto clave\n\nEste es el primer párrafo de contexto.\nSegundo párrafo.'
  );
  assert.deepEqual(preview.bullets, ['Primer punto clave', 'Segundo punto clave']);
  assert.deepEqual(preview.paragraphs, [
    'Este es el primer párrafo de contexto.',
    'Segundo párrafo.',
  ]);
});

test('filterPromptItems filters by query, kind, model, and favorites', () => {
  const items: PromptItem[] = [
    {
      id: '1',
      workspaceId: 'w1',
      columnId: 'c1',
      kind: 'prompt',
      title: 'Auditoría SEO',
      content: 'Revisa etiquetas H1 y meta description',
      systemNotes: '',
      negativePrompt: '',
      tag: 'SEO',
      targetModel: 'Claude',
      voiceId: null,
      links: [],
      isFavorite: true,
      usageCount: 3,
      position: 0,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
    {
      id: '2',
      workspaceId: 'w1',
      columnId: 'c1',
      kind: 'snippet',
      title: 'Regex Email',
      content: '^[^@]+@[^@]+$',
      systemNotes: '',
      negativePrompt: '',
      tag: 'Código',
      targetModel: 'General',
      voiceId: null,
      links: [],
      isFavorite: false,
      usageCount: 1,
      position: 1,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
  ];

  const onlyFav = filterPromptItems(items, {
    query: '',
    kind: 'all',
    model: 'all',
    workspaceId: 'all',
    onlyFavorites: true,
  });
  assert.equal(onlyFav.length, 1);
  assert.equal(onlyFav[0].id, '1');

  const byQuery = filterPromptItems(items, {
    query: 'regex',
    kind: 'snippet',
    model: 'all',
    workspaceId: 'all',
    onlyFavorites: false,
  });
  assert.equal(byQuery.length, 1);
  assert.equal(byQuery[0].id, '2');
});

test('buildWorkspaceMarkdownExport generates valid markdown structure', () => {
  const ws: PromptWorkspace = {
    id: 'w1',
    name: 'Marketing',
    description: 'Prompts de contenido',
    defaultVoiceId: 'v1',
    position: 0,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
  const cols: WorkspaceColumn[] = [
    { id: 'c1', workspaceId: 'w1', title: 'Ideas', tone: 'ideas', position: 0 },
  ];
  const items: PromptItem[] = [
    {
      id: '1',
      workspaceId: 'w1',
      columnId: 'c1',
      kind: 'prompt',
      title: 'Post LinkedIn',
      content: 'Escribe un post sobre {{tema}}',
      systemNotes: 'Máximo 180 palabras',
      negativePrompt: '',
      tag: 'Social',
      targetModel: 'GPT',
      voiceId: 'v1',
      links: [],
      isFavorite: false,
      usageCount: 0,
      position: 0,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
  ];
  const md = buildWorkspaceMarkdownExport(ws, cols, items, [sampleVoice]);
  assert.match(md, /# Marketing/);
  assert.match(md, /## Ideas \(1\)/);
  assert.match(md, /### Post LinkedIn/);
  assert.match(md, /Voz: Voz Editorial Clara/);
});
