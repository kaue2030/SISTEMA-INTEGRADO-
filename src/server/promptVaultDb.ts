import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  BrandVoice,
  ItemKind,
  PromptItem,
  PromptWorkspace,
  ReferenceLink,
  StatusTone,
  TargetModel,
  VaultSnapshot,
  WorkspaceColumn,
} from '../core/promptVaultTypes';

const DATA_DIR = path.resolve(process.cwd(), 'MyFiles');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'prompt_vault.sqlite');
const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS voices (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    audience TEXT NOT NULL DEFAULT '',
    system_instruction TEXT NOT NULL DEFAULT '',
    do_rules_json TEXT NOT NULL DEFAULT '[]',
    dont_rules_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS workspaces (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    default_voice_id TEXT,
    position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS columns (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    tone TEXT NOT NULL DEFAULT 'ideas',
    position INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    column_id TEXT NOT NULL REFERENCES columns(id) ON DELETE CASCADE,
    kind TEXT NOT NULL DEFAULT 'prompt',
    title TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    system_notes TEXT NOT NULL DEFAULT '',
    negative_prompt TEXT NOT NULL DEFAULT '',
    tag TEXT NOT NULL DEFAULT '',
    target_model TEXT NOT NULL DEFAULT 'General',
    voice_id TEXT,
    links_json TEXT NOT NULL DEFAULT '[]',
    is_favorite INTEGER NOT NULL DEFAULT 0,
    usage_count INTEGER NOT NULL DEFAULT 0,
    position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS vault_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

function nowIso(): string {
  return new Date().toISOString();
}

function safeJsonArray<T>(raw: unknown): T[] {
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function seedIfEmpty(): void {
  const initRow = db.prepare("SELECT value FROM vault_meta WHERE key = 'initialized'").get() as
    | { value: string }
    | undefined;
  if (initRow?.value === 'true') return;

  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM workspaces').get() as { cnt: number };
  if (countRow.cnt > 0) {
    db.prepare("INSERT OR REPLACE INTO vault_meta (key, value) VALUES ('initialized', 'true')").run();
    return;
  }

  const t = nowIso();

  const voices: BrandVoice[] = [
    {
      id: 'voice-editorial',
      name: 'Voz Editorial Clara',
      summary: 'Tono directo, humano y persuasivo para contenidos y estrategia.',
      audience: 'Equipos de producto, creadores y lectores B2B',
      systemInstruction:
        'Actúa como editor estratégico. Prioriza frases concretas, ritmo ágil y ejemplos reales sobre adjetivos vacíos.',
      doRules: ['Ir al grano en la primera línea', 'Usar listas escaneables', 'Cerrar con una idea accionable'],
      dontRules: ['Evitar clichés corporativos', 'Sin relleno introductorio'],
      createdAt: t,
      updatedAt: t,
    },
    {
      id: 'voice-architect',
      name: 'Arquitecto Full-Stack',
      summary: 'Respuestas técnicas precisas con TypeScript estricto y buenas prácticas.',
      audience: 'Ingenieros de software',
      systemInstruction:
        'Responde como ingeniero senior. Muestra código modular, tipado estricto, manejo explícito de errores y trade-offs claros.',
      doRules: ['Validar entradas en límites', 'Mantener funciones puras cuando sea posible'],
      dontRules: ['No omitir casos borde', 'No inventar APIs inexistentes'],
      createdAt: t,
      updatedAt: t,
    },
    {
      id: 'voice-art',
      name: 'Director de Arte Visual',
      summary: 'Dirección fotográfica, iluminación natural y composición limpia.',
      audience: 'Generación de imágenes y mockups',
      systemInstruction:
        'Describe escena, lente, iluminación direccional, materiales reales y paleta contenida.',
      doRules: ['Especificar textura y profundidad de campo', 'Controlar luces y sombras'],
      dontRules: ['Sin neón genérico', 'Sin artefactos plásticos'],
      createdAt: t,
      updatedAt: t,
    },
  ];

  const insertVoice = db.prepare(`
    INSERT INTO voices (id, name, summary, audience, system_instruction, do_rules_json, dont_rules_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const v of voices) {
    insertVoice.run(
      v.id,
      v.name,
      v.summary,
      v.audience,
      v.systemInstruction,
      JSON.stringify(v.doRules),
      JSON.stringify(v.dontRules),
      v.createdAt,
      v.updatedAt
    );
  }

  const workspaces: PromptWorkspace[] = [
    {
      id: 'ws-welcome',
      name: 'Guía de Prompts',
      description: 'Plantillas base, estructuras reutilizables y notas rápidas de ingeniería de prompts.',
      defaultVoiceId: 'voice-editorial',
      position: 0,
      createdAt: t,
      updatedAt: t,
    },
    {
      id: 'ws-marketing',
      name: 'Marketing',
      description: 'Prompts de narrativa, SEO, campañas con datos y optimización de conversión.',
      defaultVoiceId: 'voice-editorial',
      position: 1,
      createdAt: t,
      updatedAt: t,
    },
    {
      id: 'ws-dev',
      name: 'Código y Sistemas',
      description: 'Prompts técnicos, snippets de código, consultas SQL y checklists de arquitectura.',
      defaultVoiceId: 'voice-architect',
      position: 2,
      createdAt: t,
      updatedAt: t,
    },
    {
      id: 'ws-visual',
      name: 'Imágenes y Arte',
      description: 'Prompts visuales, estilos fotográficos, parámetros y referencias.',
      defaultVoiceId: 'voice-art',
      position: 3,
      createdAt: t,
      updatedAt: t,
    },
  ];

  const insertWs = db.prepare(`
    INSERT INTO workspaces (id, name, description, default_voice_id, position, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  for (const ws of workspaces) {
    insertWs.run(ws.id, ws.name, ws.description, ws.defaultVoiceId, ws.position, ws.createdAt, ws.updatedAt);
  }

  const columns: WorkspaceColumn[] = [
    { id: 'col-welcome-1', workspaceId: 'ws-welcome', title: 'Plantillas', tone: 'ideas', position: 0 },
    { id: 'col-welcome-2', workspaceId: 'ws-welcome', title: 'Notas y Snippets', tone: 'research', position: 1 },
    { id: 'col-welcome-3', workspaceId: 'ws-welcome', title: 'Listos para usar', tone: 'done', position: 2 },

    { id: 'col-mkt-ideas', workspaceId: 'ws-marketing', title: 'Ideas', tone: 'ideas', position: 0 },
    { id: 'col-mkt-research', workspaceId: 'ws-marketing', title: 'Investigación', tone: 'research', position: 1 },
    { id: 'col-mkt-outline', workspaceId: 'ws-marketing', title: 'Esquema', tone: 'outline', position: 2 },

    { id: 'col-dev-draft', workspaceId: 'ws-dev', title: 'Borradores', tone: 'ideas', position: 0 },
    { id: 'col-dev-test', workspaceId: 'ws-dev', title: 'En pruebas', tone: 'research', position: 1 },
    { id: 'col-dev-prod', workspaceId: 'ws-dev', title: 'Producción', tone: 'done', position: 2 },

    { id: 'col-vis-concept', workspaceId: 'ws-visual', title: 'Conceptos', tone: 'ideas', position: 0 },
    { id: 'col-vis-style', workspaceId: 'ws-visual', title: 'Estilos', tone: 'research', position: 1 },
    { id: 'col-vis-ready', workspaceId: 'ws-visual', title: 'Aprobados', tone: 'outline', position: 2 },
  ];

  const insertCol = db.prepare(`
    INSERT INTO columns (id, workspace_id, title, tone, position)
    VALUES (?, ?, ?, ?, ?)
  `);
  for (const c of columns) {
    insertCol.run(c.id, c.workspaceId, c.title, c.tone, c.position);
  }

  const items: Array<Omit<PromptItem, 'createdAt' | 'updatedAt'>> = [
    // Marketing (active default workspace matching screenshot rhythm)
    {
      id: 'item-mkt-1',
      workspaceId: 'ws-marketing',
      columnId: 'col-mkt-ideas',
      kind: 'prompt',
      title: 'Por qué el Storytelling de Marca es esencial hoy',
      content:
        '- Permite diferenciar {{marca}} en mercados saturados y construir lealtad real.\n- Conecta el problema de {{audiencia}} con una transformación tangible.\n\nRedacta un ensayo breve o hilo estructurado sobre {{tema}}. Incluye una apertura narrativa de 3 líneas, el conflicto principal del usuario y un cierre práctico sin frases genéricas.',
      systemNotes: 'Ideal para artículos de LinkedIn o newsletter semanal. Mantener entre 250 y 400 palabras.',
      negativePrompt: '',
      tag: 'Storytelling',
      targetModel: 'Claude',
      voiceId: 'voice-editorial',
      links: [],
      isFavorite: true,
      usageCount: 12,
      position: 0,
    },
    {
      id: 'item-mkt-2',
      workspaceId: 'ws-marketing',
      columnId: 'col-mkt-ideas',
      kind: 'prompt',
      title: 'Desmitificando el SEO: guía práctica para posicionar',
      content:
        '- Estructura la intención de búsqueda antes de escribir cada H2.\n- Optimiza títulos, enlazado interno y claridad semántica para {{sector}}.\n\nGenera un esquema SEO completo para la palabra clave "{{keyword}}" dirigido a {{audiencia}}, incluyendo meta título, meta descripción de 150 caracteres y preguntas frecuentes.',
      systemNotes: 'Revisar que no repita la palabra clave de forma artificial.',
      negativePrompt: '',
      tag: 'SEO',
      targetModel: 'GPT',
      voiceId: 'voice-editorial',
      links: [],
      isFavorite: false,
      usageCount: 8,
      position: 1,
    },
    {
      id: 'item-mkt-3',
      workspaceId: 'ws-marketing',
      columnId: 'col-mkt-ideas',
      kind: 'note',
      title: 'Tendencias de Marketing y personalización',
      content:
        '- Uso de flujos automatizados con contexto real del cliente.\n- Contenido corto respaldado por casos medibles.\n\nNotas de referencia para campañas Q2: priorizar pruebas A/B en asuntos de correo y páginas de aterrizaje con prueba social verificable.',
      systemNotes: 'Actualizar cada trimestre con aprendizajes de campañas.',
      negativePrompt: '',
      tag: 'Tendencias',
      targetModel: 'General',
      voiceId: null,
      links: [],
      isFavorite: false,
      usageCount: 3,
      position: 2,
    },
    {
      id: 'item-mkt-4',
      workspaceId: 'ws-marketing',
      columnId: 'col-mkt-research',
      kind: 'prompt',
      title: 'Aprovechar datos para campañas de alto impacto',
      content:
        '- Analiza métricas de retención y embudos de {{producto}} para detectar fricciones.\n- Traduce hallazgos cuantitativos en mensajes claros por segmento.\n\nCon base en estos datos: {{datos_resumen}}, propón 3 hipótesis de campaña para {{audiencia}}, indicando canal, mensaje central y métrica de éxito.',
      systemNotes: 'Pegar métricas reales anonimizadas en {{datos_resumen}}.',
      negativePrompt: '',
      tag: 'Datos',
      targetModel: 'Gemini',
      voiceId: 'voice-editorial',
      links: [],
      isFavorite: true,
      usageCount: 14,
      position: 0,
    },
    {
      id: 'item-mkt-5',
      workspaceId: 'ws-marketing',
      columnId: 'col-mkt-research',
      kind: 'prompt',
      title: 'De visitantes a clientes: optimizar conversión web',
      content:
        '- Evalúa claridad de la propuesta de valor en los primeros 5 segundos.\n- Detecta objeciones sin responder antes del CTA principal.\n\nAudita el siguiente copy de landing page para {{producto}}:\n{{copy_actual}}\nDevuelve 5 mejoras concretas de titular, subtítulo y llamado a la acción.',
      systemNotes: 'Enfocarse en fricción cognitiva y confianza.',
      negativePrompt: '',
      tag: 'Conversión',
      targetModel: 'Claude',
      voiceId: 'voice-editorial',
      links: [],
      isFavorite: false,
      usageCount: 9,
      position: 1,
    },
    {
      id: 'item-mkt-6',
      workspaceId: 'ws-marketing',
      columnId: 'col-mkt-outline',
      kind: 'prompt',
      title: 'Secuencia de lanzamiento en 3 correos',
      content:
        '- Correo 1: Problema agudo y contexto sin vender todavía.\n- Correo 2: Caso real y mecanismo de {{producto}}.\n- Correo 3: Oferta directa y cierre para {{audiencia}}.\n\nEscribe los 3 correos con asuntos de máximo 6 palabras y un único CTA por mensaje.',
      systemNotes: 'Listo para usar en lanzamientos de nuevas funciones.',
      negativePrompt: '',
      tag: 'Email',
      targetModel: 'GPT',
      voiceId: 'voice-editorial',
      links: [],
      isFavorite: true,
      usageCount: 19,
      position: 0,
    },

    // Welcome / Guia
    {
      id: 'item-wel-1',
      workspaceId: 'ws-welcome',
      columnId: 'col-welcome-1',
      kind: 'prompt',
      title: 'Estructura Maestra: Rol + Contexto + Formato',
      content:
        '- Define el rol exacto y las restricciones antes de pedir la tarea.\n- Usa variables entre llaves dobles como {{objetivo}} y {{formato}}.\n\nActúa como {{rol}}. Tu objetivo es {{objetivo}} para {{audiencia}}. Entrega el resultado en formato {{formato}}, manteniendo un tono claro y verificable.',
      systemNotes: 'Prueba rellenar las variables desde el panel derecho del editor y copia el resultado con un clic.',
      negativePrompt: '',
      tag: 'Plantilla',
      targetModel: 'General',
      voiceId: 'voice-editorial',
      links: [],
      isFavorite: true,
      usageCount: 25,
      position: 0,
    },
    {
      id: 'item-wel-2',
      workspaceId: 'ws-welcome',
      columnId: 'col-welcome-2',
      kind: 'resource',
      title: 'Colección de referencias y guías oficiales',
      content:
        '- Documentación de ingeniería de prompts y patrones de evaluación.\n- Enlaces rápidos para consultar límites de contexto y buenas prácticas.\n\nGuarda aquí links útiles, manuales internos o documentación externa que acompañe tus prompts.',
      systemNotes: 'Puedes añadir múltiples URLs en la sección de enlaces adjuntos.',
      negativePrompt: '',
      tag: 'Recursos',
      targetModel: 'General',
      voiceId: null,
      links: [
        { id: 'lnk-1', label: 'Guía de Prompts Gemini', url: 'https://ai.google.dev/gemini-api/docs/prompting-strategies' },
        { id: 'lnk-2', label: 'Anthropic Prompt Library', url: 'https://docs.anthropic.com/en/prompt-library/library' },
      ],
      isFavorite: false,
      usageCount: 6,
      position: 0,
    },
    {
      id: 'item-wel-3',
      workspaceId: 'ws-welcome',
      columnId: 'col-welcome-3',
      kind: 'snippet',
      title: 'Bloque anti-alucinación para análisis técnico',
      content:
        '- Separa explícitamente hechos observados, inferencias y puntos desconocidos.\n- Exige citar rutas de archivo o datos fuente.\n\nRegla estricta: Si un dato no aparece en el contexto entregado, indícalo como NO VERIFICADO en lugar de suponerlo.',
      systemNotes: 'Anexa este snippet al final de prompts de auditoría o investigación.',
      negativePrompt: '',
      tag: 'Sistema',
      targetModel: 'Claude',
      voiceId: 'voice-architect',
      links: [],
      isFavorite: true,
      usageCount: 15,
      position: 0,
    },

    // Dev
    {
      id: 'item-dev-1',
      workspaceId: 'ws-dev',
      columnId: 'col-dev-draft',
      kind: 'prompt',
      title: 'Revisión de código y seguridad en API REST',
      content:
        '- Detecta validación faltante, fugas de secretos y condiciones de carrera.\n- Propón parches mínimos sin reescribir módulos sanos.\n\nRevisa este endpoint en {{lenguaje}}:\n{{codigo}}\nLista hallazgos por severidad (Alta/Media/Baja) con el cambio sugerido.',
      systemNotes: 'Vincular siempre con la voz Arquitecto Full-Stack.',
      negativePrompt: '',
      tag: 'Seguridad',
      targetModel: 'Cursor',
      voiceId: 'voice-architect',
      links: [],
      isFavorite: true,
      usageCount: 11,
      position: 0,
    },
    {
      id: 'item-dev-2',
      workspaceId: 'ws-dev',
      columnId: 'col-dev-test',
      kind: 'snippet',
      title: 'Comando rápido: tests unitarios y chequeo TS',
      content:
        '- Ejecuta pruebas deterministas antes de abrir el navegador.\n\nnpx tsx --test src/**/*.test.ts && npm run lint',
      systemNotes: 'Snippet de terminal para verificación rápida.',
      negativePrompt: '',
      tag: 'CLI',
      targetModel: 'Cursor',
      voiceId: null,
      links: [],
      isFavorite: false,
      usageCount: 7,
      position: 0,
    },
    {
      id: 'item-dev-3',
      workspaceId: 'ws-dev',
      columnId: 'col-dev-prod',
      kind: 'prompt',
      title: 'Optimizador de consultas SQLite / Postgres',
      content:
        '- Analiza índices faltantes, N+1 y uso de memoria.\n\nOptimiza la siguiente consulta sobre el esquema {{esquema}}:\n{{consulta_sql}}\nExplica el plan de ejecución esperado y sugiere los índices exactos.',
      systemNotes: '',
      negativePrompt: '',
      tag: 'SQL',
      targetModel: 'Gemini',
      voiceId: 'voice-architect',
      links: [],
      isFavorite: false,
      usageCount: 5,
      position: 0,
    },

    // Visual
    {
      id: 'item-vis-1',
      workspaceId: 'ws-visual',
      columnId: 'col-vis-concept',
      kind: 'prompt',
      title: 'Fotografía de producto minimalista sobre piedra',
      content:
        '- Iluminación lateral suave de estudio con sombras largas naturales.\n- Superficie de travertino mate y profundidad de campo reducida.\n\nStudio product photography of {{objeto}} resting on neutral honed travertine stone, soft diffused window light from left, subtle natural shadows, 50mm lens, editorial minimalism.',
      systemNotes: 'Ideal para portadas de catálogo o hero banners.',
      negativePrompt: 'plastic texture, oversaturated colors, floating artifacts, text, watermark',
      tag: 'Producto',
      targetModel: 'Midjourney',
      voiceId: 'voice-art',
      links: [],
      isFavorite: true,
      usageCount: 16,
      position: 0,
    },
    {
      id: 'item-vis-2',
      workspaceId: 'ws-visual',
      columnId: 'col-vis-ready',
      kind: 'note',
      title: 'Parámetros de iluminación y lentes favoritos',
      content:
        '- 35mm Leica documentary: retratos y escenas editoriales con textura real.\n- 85mm f/1.8: retratos limpios sin distorsión.\n- Golden hour rim light: calidez sin quemar altas luces.',
      systemNotes: 'Referencia rápida para combinar con cualquier prompt visual.',
      negativePrompt: '',
      tag: 'Guía',
      targetModel: 'Midjourney',
      voiceId: null,
      links: [],
      isFavorite: false,
      usageCount: 4,
      position: 0,
    },
  ];

  const insertItem = db.prepare(`
    INSERT INTO items (
      id, workspace_id, column_id, kind, title, content, system_notes, negative_prompt,
      tag, target_model, voice_id, links_json, is_favorite, usage_count, position, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const item of items) {
    insertItem.run(
      item.id,
      item.workspaceId,
      item.columnId,
      item.kind,
      item.title,
      item.content,
      item.systemNotes,
      item.negativePrompt,
      item.tag,
      item.targetModel,
      item.voiceId,
      JSON.stringify(item.links),
      item.isFavorite ? 1 : 0,
      item.usageCount,
      item.position,
      t,
      t
    );
  }
  db.prepare("INSERT OR REPLACE INTO vault_meta (key, value) VALUES ('initialized', 'true')").run();
}

seedIfEmpty();

export function resetPromptVaultToEmpty(): VaultSnapshot {
  db.exec('BEGIN');
  try {
    db.exec(`
      DELETE FROM items;
      DELETE FROM columns;
      DELETE FROM workspaces;
      DELETE FROM voices;
    `);
    db.prepare("INSERT OR REPLACE INTO vault_meta (key, value) VALUES ('initialized', 'true')").run();
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return getVaultSnapshot();
}

function mapVoiceRow(r: Record<string, unknown>): BrandVoice {
  return {
    id: String(r.id),
    name: String(r.name),
    summary: String(r.summary ?? ''),
    audience: String(r.audience ?? ''),
    systemInstruction: String(r.system_instruction ?? ''),
    doRules: safeJsonArray<string>(r.do_rules_json),
    dontRules: safeJsonArray<string>(r.dont_rules_json),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapWorkspaceRow(r: Record<string, unknown>): PromptWorkspace {
  return {
    id: String(r.id),
    name: String(r.name),
    description: String(r.description ?? ''),
    defaultVoiceId: r.default_voice_id ? String(r.default_voice_id) : null,
    position: Number(r.position ?? 0),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapColumnRow(r: Record<string, unknown>): WorkspaceColumn {
  return {
    id: String(r.id),
    workspaceId: String(r.workspace_id),
    title: String(r.title),
    tone: (r.tone as StatusTone) || 'ideas',
    position: Number(r.position ?? 0),
  };
}

function mapItemRow(r: Record<string, unknown>): PromptItem {
  return {
    id: String(r.id),
    workspaceId: String(r.workspace_id),
    columnId: String(r.column_id),
    kind: (r.kind as ItemKind) || 'prompt',
    title: String(r.title),
    content: String(r.content ?? ''),
    systemNotes: String(r.system_notes ?? ''),
    negativePrompt: String(r.negative_prompt ?? ''),
    tag: String(r.tag ?? ''),
    targetModel: (r.target_model as TargetModel) || 'General',
    voiceId: r.voice_id ? String(r.voice_id) : null,
    links: safeJsonArray<ReferenceLink>(r.links_json),
    isFavorite: Number(r.is_favorite) === 1,
    usageCount: Number(r.usage_count ?? 0),
    position: Number(r.position ?? 0),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function getVaultSnapshot(): VaultSnapshot {
  const wsRows = db.prepare('SELECT * FROM workspaces ORDER BY position ASC, created_at ASC').all() as Array<Record<string, unknown>>;
  const colRows = db.prepare('SELECT * FROM columns ORDER BY position ASC').all() as Array<Record<string, unknown>>;
  const itemRows = db.prepare('SELECT * FROM items ORDER BY position ASC, updated_at DESC').all() as Array<Record<string, unknown>>;
  const voiceRows = db.prepare('SELECT * FROM voices ORDER BY created_at ASC').all() as Array<Record<string, unknown>>;

  return {
    workspaces: wsRows.map(mapWorkspaceRow),
    columns: colRows.map(mapColumnRow),
    items: itemRows.map(mapItemRow),
    voices: voiceRows.map(mapVoiceRow),
  };
}

export function createWorkspace(input: {
  name: string;
  description?: string;
  defaultVoiceId?: string | null;
}): PromptWorkspace {
  const id = `ws-${crypto.randomUUID().slice(0, 8)}`;
  const t = nowIso();
  const maxPosRow = db.prepare('SELECT COALESCE(MAX(position), -1) AS max_pos FROM workspaces').get() as { max_pos: number };
  const position = Number(maxPosRow.max_pos) + 1;

  db.prepare(`
    INSERT INTO workspaces (id, name, description, default_voice_id, position, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.name.trim(),
    (input.description ?? '').trim(),
    input.defaultVoiceId ?? null,
    position,
    t,
    t
  );

  // Create default Kanban columns for the new workspace
  const defaultCols: Array<{ title: string; tone: StatusTone }> = [
    { title: 'Ideas', tone: 'ideas' },
    { title: 'En pruebas', tone: 'research' },
    { title: 'Listos', tone: 'outline' },
  ];
  const insertCol = db.prepare(
    'INSERT INTO columns (id, workspace_id, title, tone, position) VALUES (?, ?, ?, ?, ?)'
  );
  defaultCols.forEach((col, idx) => {
    insertCol.run(`col-${crypto.randomUUID().slice(0, 8)}`, id, col.title, col.tone, idx);
  });

  const row = db.prepare('SELECT * FROM workspaces WHERE id = ?').get(id) as Record<string, unknown>;
  return mapWorkspaceRow(row);
}

export function updateWorkspace(
  id: string,
  patch: { name?: string; description?: string; defaultVoiceId?: string | null }
): PromptWorkspace | null {
  const existing = db.prepare('SELECT * FROM workspaces WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return null;
  const t = nowIso();
  db.prepare(`
    UPDATE workspaces
    SET name = ?, description = ?, default_voice_id = ?, updated_at = ?
    WHERE id = ?
  `).run(
    patch.name !== undefined ? patch.name.trim() : String(existing.name),
    patch.description !== undefined ? patch.description.trim() : String(existing.description ?? ''),
    patch.defaultVoiceId !== undefined ? patch.defaultVoiceId : (existing.default_voice_id as string | null),
    t,
    id
  );
  const row = db.prepare('SELECT * FROM workspaces WHERE id = ?').get(id) as Record<string, unknown>;
  return mapWorkspaceRow(row);
}

export function deleteWorkspace(id: string): boolean {
  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM workspaces').get() as { cnt: number };
  if (countRow.cnt <= 1) {
    throw new Error('Debe permanecer al menos un espacio de trabajo activo.');
  }
  const info = db.prepare('DELETE FROM workspaces WHERE id = ?').run(id);
  return Number(info.changes) > 0;
}

export function createColumn(input: {
  workspaceId: string;
  title: string;
  tone?: StatusTone;
}): WorkspaceColumn {
  const id = `col-${crypto.randomUUID().slice(0, 8)}`;
  const maxPos = db
    .prepare('SELECT COALESCE(MAX(position), -1) AS max_pos FROM columns WHERE workspace_id = ?')
    .get(input.workspaceId) as { max_pos: number };
  const position = Number(maxPos.max_pos) + 1;
  db.prepare(
    'INSERT INTO columns (id, workspace_id, title, tone, position) VALUES (?, ?, ?, ?, ?)'
  ).run(id, input.workspaceId, input.title.trim(), input.tone ?? 'ideas', position);
  const row = db.prepare('SELECT * FROM columns WHERE id = ?').get(id) as Record<string, unknown>;
  return mapColumnRow(row);
}

export function updateColumn(
  id: string,
  patch: { title?: string; tone?: StatusTone }
): WorkspaceColumn | null {
  const existing = db.prepare('SELECT * FROM columns WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return null;
  db.prepare('UPDATE columns SET title = ?, tone = ? WHERE id = ?').run(
    patch.title !== undefined ? patch.title.trim() : String(existing.title),
    patch.tone ?? String(existing.tone),
    id
  );
  const row = db.prepare('SELECT * FROM columns WHERE id = ?').get(id) as Record<string, unknown>;
  return mapColumnRow(row);
}

export function deleteColumn(id: string): boolean {
  const col = db.prepare('SELECT * FROM columns WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!col) return false;
  const siblingCount = db
    .prepare('SELECT COUNT(*) AS cnt FROM columns WHERE workspace_id = ?')
    .get(String(col.workspace_id)) as { cnt: number };
  if (siblingCount.cnt <= 1) {
    throw new Error('Cada espacio debe tener al menos una columna.');
  }
  const info = db.prepare('DELETE FROM columns WHERE id = ?').run(id);
  return Number(info.changes) > 0;
}

export function createItem(input: {
  workspaceId: string;
  columnId: string;
  kind?: ItemKind;
  title: string;
  content?: string;
  systemNotes?: string;
  negativePrompt?: string;
  tag?: string;
  targetModel?: TargetModel;
  voiceId?: string | null;
  links?: ReferenceLink[];
  isFavorite?: boolean;
}): PromptItem {
  const id = `item-${crypto.randomUUID().slice(0, 8)}`;
  const t = nowIso();
  const maxPos = db
    .prepare('SELECT COALESCE(MAX(position), -1) AS max_pos FROM items WHERE column_id = ?')
    .get(input.columnId) as { max_pos: number };
  const position = Number(maxPos.max_pos) + 1;

  db.prepare(`
    INSERT INTO items (
      id, workspace_id, column_id, kind, title, content, system_notes, negative_prompt,
      tag, target_model, voice_id, links_json, is_favorite, usage_count, position, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
  `).run(
    id,
    input.workspaceId,
    input.columnId,
    input.kind ?? 'prompt',
    input.title.trim(),
    input.content ?? '',
    input.systemNotes ?? '',
    input.negativePrompt ?? '',
    (input.tag ?? '').trim(),
    input.targetModel ?? 'General',
    input.voiceId ?? null,
    JSON.stringify(input.links ?? []),
    input.isFavorite ? 1 : 0,
    position,
    t,
    t
  );

  const row = db.prepare('SELECT * FROM items WHERE id = ?').get(id) as Record<string, unknown>;
  return mapItemRow(row);
}

export function updateItem(
  id: string,
  patch: Partial<{
    workspaceId: string;
    columnId: string;
    kind: ItemKind;
    title: string;
    content: string;
    systemNotes: string;
    negativePrompt: string;
    tag: string;
    targetModel: TargetModel;
    voiceId: string | null;
    links: ReferenceLink[];
    isFavorite: boolean;
    position: number;
  }>
): PromptItem | null {
  const existing = db.prepare('SELECT * FROM items WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return null;
  const t = nowIso();

  let nextWorkspaceId = patch.workspaceId ?? String(existing.workspace_id);
  let nextColumnId = patch.columnId ?? String(existing.column_id);

  // If workspace changed without an explicit valid column in that workspace, pick its first column
  if (patch.workspaceId && patch.workspaceId !== String(existing.workspace_id)) {
    const colInNewWs = db
      .prepare('SELECT id FROM columns WHERE workspace_id = ? ORDER BY position ASC LIMIT 1')
      .get(patch.workspaceId) as { id: string } | undefined;
    if (colInNewWs && (!patch.columnId || patch.columnId === String(existing.column_id))) {
      nextColumnId = colInNewWs.id;
    }
  } else if (patch.columnId) {
    const targetCol = db.prepare('SELECT workspace_id FROM columns WHERE id = ?').get(patch.columnId) as
      | { workspace_id: string }
      | undefined;
    if (targetCol) {
      nextWorkspaceId = targetCol.workspace_id;
    }
  }

  db.prepare(`
    UPDATE items
    SET workspace_id = ?, column_id = ?, kind = ?, title = ?, content = ?,
        system_notes = ?, negative_prompt = ?, tag = ?, target_model = ?,
        voice_id = ?, links_json = ?, is_favorite = ?, position = ?, updated_at = ?
    WHERE id = ?
  `).run(
    nextWorkspaceId,
    nextColumnId,
    patch.kind ?? String(existing.kind),
    patch.title !== undefined ? patch.title.trim() : String(existing.title),
    patch.content !== undefined ? patch.content : String(existing.content ?? ''),
    patch.systemNotes !== undefined ? patch.systemNotes : String(existing.system_notes ?? ''),
    patch.negativePrompt !== undefined ? patch.negativePrompt : String(existing.negative_prompt ?? ''),
    patch.tag !== undefined ? patch.tag.trim() : String(existing.tag ?? ''),
    patch.targetModel ?? String(existing.target_model),
    patch.voiceId !== undefined ? patch.voiceId : (existing.voice_id as string | null),
    patch.links !== undefined ? JSON.stringify(patch.links) : String(existing.links_json ?? '[]'),
    patch.isFavorite !== undefined ? (patch.isFavorite ? 1 : 0) : Number(existing.is_favorite ?? 0),
    patch.position !== undefined ? patch.position : Number(existing.position ?? 0),
    t,
    id
  );

  const row = db.prepare('SELECT * FROM items WHERE id = ?').get(id) as Record<string, unknown>;
  return mapItemRow(row);
}

export function moveItemToColumn(
  id: string,
  targetColumnId: string,
  targetPosition?: number
): PromptItem | null {
  const col = db.prepare('SELECT id, workspace_id FROM columns WHERE id = ?').get(targetColumnId) as
    | { id: string; workspace_id: string }
    | undefined;
  if (!col) return null;

  const existing = db.prepare('SELECT * FROM items WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return null;

  const siblings = db
    .prepare('SELECT id FROM items WHERE column_id = ? AND id != ? ORDER BY position ASC, updated_at DESC')
    .all(targetColumnId, id) as Array<{ id: string }>;

  const clampedPos =
    targetPosition !== undefined
      ? Math.max(0, Math.min(targetPosition, siblings.length))
      : siblings.length;

  const reorderedIds = siblings.map((s) => s.id);
  reorderedIds.splice(clampedPos, 0, id);

  const t = nowIso();
  db.prepare(
    'UPDATE items SET workspace_id = ?, column_id = ?, updated_at = ? WHERE id = ?'
  ).run(col.workspace_id, col.id, t, id);

  const updatePosStmt = db.prepare('UPDATE items SET position = ? WHERE id = ?');
  reorderedIds.forEach((itemId, idx) => {
    updatePosStmt.run(idx, itemId);
  });

  const row = db.prepare('SELECT * FROM items WHERE id = ?').get(id) as Record<string, unknown>;
  return mapItemRow(row);
}

export function incrementItemUsage(id: string): PromptItem | null {
  const existing = db.prepare('SELECT * FROM items WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return null;
  db.prepare('UPDATE items SET usage_count = usage_count + 1 WHERE id = ?').run(id);
  const row = db.prepare('SELECT * FROM items WHERE id = ?').get(id) as Record<string, unknown>;
  return mapItemRow(row);
}

export function duplicateItem(id: string): PromptItem | null {
  const existing = db.prepare('SELECT * FROM items WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return null;
  const item = mapItemRow(existing);
  return createItem({
    workspaceId: item.workspaceId,
    columnId: item.columnId,
    kind: item.kind,
    title: `${item.title} (Copia)`,
    content: item.content,
    systemNotes: item.systemNotes,
    negativePrompt: item.negativePrompt,
    tag: item.tag,
    targetModel: item.targetModel,
    voiceId: item.voiceId,
    links: item.links,
    isFavorite: item.isFavorite,
  });
}

export function deleteItem(id: string): boolean {
  const info = db.prepare('DELETE FROM items WHERE id = ?').run(id);
  return Number(info.changes) > 0;
}

export function createVoice(input: {
  name: string;
  summary?: string;
  audience?: string;
  systemInstruction?: string;
  doRules?: string[];
  dontRules?: string[];
}): BrandVoice {
  const id = `voice-${crypto.randomUUID().slice(0, 8)}`;
  const t = nowIso();
  db.prepare(`
    INSERT INTO voices (id, name, summary, audience, system_instruction, do_rules_json, dont_rules_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.name.trim(),
    (input.summary ?? '').trim(),
    (input.audience ?? '').trim(),
    (input.systemInstruction ?? '').trim(),
    JSON.stringify(input.doRules ?? []),
    JSON.stringify(input.dontRules ?? []),
    t,
    t
  );
  const row = db.prepare('SELECT * FROM voices WHERE id = ?').get(id) as Record<string, unknown>;
  return mapVoiceRow(row);
}

export function updateVoice(
  id: string,
  patch: Partial<{
    name: string;
    summary: string;
    audience: string;
    systemInstruction: string;
    doRules: string[];
    dontRules: string[];
  }>
): BrandVoice | null {
  const existing = db.prepare('SELECT * FROM voices WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) return null;
  const t = nowIso();
  db.prepare(`
    UPDATE voices
    SET name = ?, summary = ?, audience = ?, system_instruction = ?, do_rules_json = ?, dont_rules_json = ?, updated_at = ?
    WHERE id = ?
  `).run(
    patch.name !== undefined ? patch.name.trim() : String(existing.name),
    patch.summary !== undefined ? patch.summary.trim() : String(existing.summary ?? ''),
    patch.audience !== undefined ? patch.audience.trim() : String(existing.audience ?? ''),
    patch.systemInstruction !== undefined ? patch.systemInstruction : String(existing.system_instruction ?? ''),
    patch.doRules !== undefined ? JSON.stringify(patch.doRules) : String(existing.do_rules_json ?? '[]'),
    patch.dontRules !== undefined ? JSON.stringify(patch.dontRules) : String(existing.dont_rules_json ?? '[]'),
    t,
    id
  );
  const row = db.prepare('SELECT * FROM voices WHERE id = ?').get(id) as Record<string, unknown>;
  return mapVoiceRow(row);
}

export function deleteVoice(id: string): boolean {
  db.prepare('UPDATE workspaces SET default_voice_id = NULL WHERE default_voice_id = ?').run(id);
  db.prepare('UPDATE items SET voice_id = NULL WHERE voice_id = ?').run(id);
  const info = db.prepare('DELETE FROM voices WHERE id = ?').run(id);
  return Number(info.changes) > 0;
}

export function importVaultItems(payload: {
  workspaceId: string;
  columnId: string;
  items: Array<{
    title: string;
    content: string;
    kind?: ItemKind;
    tag?: string;
    targetModel?: TargetModel;
    systemNotes?: string;
  }>;
}): PromptItem[] {
  const created: PromptItem[] = [];
  for (const raw of payload.items) {
    if (!raw.title?.trim()) continue;
    created.push(
      createItem({
        workspaceId: payload.workspaceId,
        columnId: payload.columnId,
        kind: raw.kind ?? 'prompt',
        title: raw.title,
        content: raw.content ?? '',
        tag: raw.tag ?? '',
        targetModel: raw.targetModel ?? 'General',
        systemNotes: raw.systemNotes ?? '',
      })
    );
  }
  return created;
}
