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

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : `Error HTTP ${res.status}`);
  }
  return data as T;
}

export const vaultApi = {
  getSnapshot: () => requestJson<VaultSnapshot>('/api/vault'),

  createWorkspace: (payload: {
    name: string;
    description?: string;
    defaultVoiceId?: string | null;
  }) =>
    requestJson<{ workspace: PromptWorkspace; snapshot: VaultSnapshot }>('/api/vault/workspaces', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateWorkspace: (
    id: string,
    patch: { name?: string; description?: string; defaultVoiceId?: string | null }
  ) =>
    requestJson<{ workspace: PromptWorkspace; snapshot: VaultSnapshot }>(
      `/api/vault/workspaces/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(patch) }
    ),

  deleteWorkspace: (id: string) =>
    requestJson<{ snapshot: VaultSnapshot }>(`/api/vault/workspaces/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  createColumn: (payload: { workspaceId: string; title: string; tone?: StatusTone }) =>
    requestJson<{ column: WorkspaceColumn; snapshot: VaultSnapshot }>('/api/vault/columns', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateColumn: (id: string, patch: { title?: string; tone?: StatusTone }) =>
    requestJson<{ column: WorkspaceColumn; snapshot: VaultSnapshot }>(
      `/api/vault/columns/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(patch) }
    ),

  deleteColumn: (id: string) =>
    requestJson<{ snapshot: VaultSnapshot }>(`/api/vault/columns/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  createItem: (payload: {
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
  }) =>
    requestJson<{ item: PromptItem; snapshot: VaultSnapshot }>('/api/vault/items', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateItem: (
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
    }>
  ) =>
    requestJson<{ item: PromptItem; snapshot: VaultSnapshot }>(
      `/api/vault/items/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(patch) }
    ),

  moveItem: (id: string, columnId: string, position?: number) =>
    requestJson<{ item: PromptItem; snapshot: VaultSnapshot }>(
      `/api/vault/items/${encodeURIComponent(id)}/move`,
      { method: 'POST', body: JSON.stringify({ columnId, position }) }
    ),

  incrementUsage: (id: string) =>
    requestJson<{ item: PromptItem; snapshot: VaultSnapshot }>(
      `/api/vault/items/${encodeURIComponent(id)}/use`,
      { method: 'POST' }
    ),

  duplicateItem: (id: string) =>
    requestJson<{ item: PromptItem; snapshot: VaultSnapshot }>(
      `/api/vault/items/${encodeURIComponent(id)}/duplicate`,
      { method: 'POST' }
    ),

  deleteItem: (id: string) =>
    requestJson<{ snapshot: VaultSnapshot }>(`/api/vault/items/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  createVoice: (payload: {
    name: string;
    summary?: string;
    audience?: string;
    systemInstruction?: string;
    doRules?: string[];
    dontRules?: string[];
  }) =>
    requestJson<{ voice: BrandVoice; snapshot: VaultSnapshot }>('/api/vault/voices', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateVoice: (
    id: string,
    patch: Partial<{
      name: string;
      summary: string;
      audience: string;
      systemInstruction: string;
      doRules: string[];
      dontRules: string[];
    }>
  ) =>
    requestJson<{ voice: BrandVoice; snapshot: VaultSnapshot }>(
      `/api/vault/voices/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(patch) }
    ),

  deleteVoice: (id: string) =>
    requestJson<{ snapshot: VaultSnapshot }>(`/api/vault/voices/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  importItems: (payload: {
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
  }) =>
    requestJson<{ count: number; snapshot: VaultSnapshot }>('/api/vault/import', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
