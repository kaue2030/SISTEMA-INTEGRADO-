import type {
  BrandVoice,
  PromptItem,
  PromptWorkspace,
  SearchFilter,
  WorkspaceColumn,
} from './promptVaultTypes';

const VAR_REGEX = /\{\{\s*([a-zA-Z0-9_\-áéíóúñÁÉÍÓÚÑ ]+?)\s*\}\}/g;

export function extractPromptVariables(template: string): string[] {
  if (!template) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  let match: RegExpExecArray | null;
  VAR_REGEX.lastIndex = 0;
  while ((match = VAR_REGEX.exec(template)) !== null) {
    const key = match[1].trim();
    if (key && !seen.has(key)) {
      seen.add(key);
      result.push(key);
    }
  }
  return result;
}

export function compilePromptTemplate(
  template: string,
  values: Record<string, string>,
  voice?: BrandVoice | null,
  includeVoice = false
): string {
  const filled = template.replace(VAR_REGEX, (fullMatch, rawKey: string) => {
    const key = rawKey.trim();
    const val = values[key];
    return val !== undefined && val.trim().length > 0 ? val : fullMatch;
  });

  if (includeVoice && voice) {
    const parts: string[] = [`[Contexto / Voz: ${voice.name}]`];
    if (voice.systemInstruction.trim()) {
      parts.push(voice.systemInstruction.trim());
    }
    if (voice.doRules.length > 0) {
      parts.push(`Reglas: ${voice.doRules.join(' · ')}`);
    }
    if (voice.dontRules.length > 0) {
      parts.push(`Evitar: ${voice.dontRules.join(' · ')}`);
    }
    parts.push('---');
    parts.push(filled);
    return parts.join('\n');
  }

  return filled;
}

export interface ParsedCardPreview {
  bullets: string[];
  paragraphs: string[];
}

export function parseBodyPreview(content: string): ParsedCardPreview {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const bullets: string[] = [];
  const paragraphs: string[] = [];

  for (const line of lines) {
    if (/^([-*•]|\d+\.)\s+/.test(line)) {
      if (bullets.length < 2) {
        bullets.push(line.replace(/^([-*•]|\d+\.)\s+/, '').trim());
      }
    } else if (!line.startsWith('```') && !line.startsWith('#')) {
      if (paragraphs.length < 2) {
        paragraphs.push(line);
      }
    } else if (line.startsWith('#')) {
      const headingText = line.replace(/^#+\s*/, '').trim();
      if (headingText && paragraphs.length < 2) {
        paragraphs.push(headingText);
      }
    }
    if (bullets.length >= 2 && paragraphs.length >= 2) break;
  }

  return { bullets, paragraphs };
}

export function filterPromptItems(
  items: PromptItem[],
  filter: SearchFilter
): PromptItem[] {
  const q = filter.query.trim().toLowerCase();
  return items.filter((item) => {
    if (filter.onlyFavorites && !item.isFavorite) return false;
    if (filter.kind !== 'all' && item.kind !== filter.kind) return false;
    if (filter.model !== 'all' && item.targetModel !== filter.model) return false;
    if (filter.workspaceId !== 'all' && item.workspaceId !== filter.workspaceId) {
      return false;
    }
    if (!q) return true;
    const haystack = [
      item.title,
      item.content,
      item.systemNotes,
      item.tag,
      item.targetModel,
      ...item.links.map((l) => `${l.label} ${l.url}`),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function buildWorkspaceMarkdownExport(
  workspace: PromptWorkspace,
  columns: WorkspaceColumn[],
  items: PromptItem[],
  voices: BrandVoice[]
): string {
  const voiceMap = new Map(voices.map((v) => [v.id, v]));
  const sortedCols = [...columns]
    .filter((c) => c.workspaceId === workspace.id)
    .sort((a, b) => a.position - b.position);

  const lines: string[] = [`# ${workspace.name}`];
  if (workspace.description) {
    lines.push('', workspace.description);
  }

  for (const col of sortedCols) {
    const colItems = items
      .filter((i) => i.workspaceId === workspace.id && i.columnId === col.id)
      .sort((a, b) => a.position - b.position);
    lines.push('', `## ${col.title} (${colItems.length})`);
    for (const item of colItems) {
      lines.push('', `### ${item.title}`);
      lines.push(
        `Tipo: ${item.kind} | Modelo: ${item.targetModel}${item.tag ? ` | Etiqueta: ${item.tag}` : ''}`
      );
      const v = item.voiceId ? voiceMap.get(item.voiceId) : undefined;
      if (v) {
        lines.push(`Voz: ${v.name}`);
      }
      lines.push('', item.content);
      if (item.systemNotes.trim()) {
        lines.push('', `**Notas / Contexto:** ${item.systemNotes.trim()}`);
      }
      if (item.links.length > 0) {
        lines.push('', '**Referencias:**');
        for (const link of item.links) {
          lines.push(`- ${link.label}: ${link.url}`);
        }
      }
    }
  }

  return lines.join('\n');
}
