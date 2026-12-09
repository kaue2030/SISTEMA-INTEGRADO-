export type ItemKind = 'prompt' | 'note' | 'snippet' | 'resource';

export type TargetModel =
  | 'General'
  | 'Gemini'
  | 'Claude'
  | 'GPT'
  | 'Midjourney'
  | 'Cursor';

export type StatusTone = 'ideas' | 'research' | 'outline' | 'done';

export type WorkspaceViewMode = 'board' | 'grid' | 'list';

export interface WorkspaceColumn {
  id: string;
  workspaceId: string;
  title: string;
  tone: StatusTone;
  position: number;
}

export interface ReferenceLink {
  id: string;
  label: string;
  url: string;
}

export interface PromptItem {
  id: string;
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
  usageCount: number;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface BrandVoice {
  id: string;
  name: string;
  summary: string;
  audience: string;
  systemInstruction: string;
  doRules: string[];
  dontRules: string[];
  createdAt: string;
  updatedAt: string;
}

export interface PromptWorkspace {
  id: string;
  name: string;
  description: string;
  defaultVoiceId: string | null;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface VaultSnapshot {
  workspaces: PromptWorkspace[];
  columns: WorkspaceColumn[];
  items: PromptItem[];
  voices: BrandVoice[];
}

export interface SearchFilter {
  query: string;
  kind: ItemKind | 'all';
  model: TargetModel | 'all';
  workspaceId: string | 'all';
  onlyFavorites: boolean;
}
