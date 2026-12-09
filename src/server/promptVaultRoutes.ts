import type { Express, Request, Response } from 'express';
import {
  createColumn,
  createItem,
  createVoice,
  createWorkspace,
  deleteColumn,
  deleteItem,
  deleteVoice,
  deleteWorkspace,
  duplicateItem,
  getVaultSnapshot,
  importVaultItems,
  incrementItemUsage,
  moveItemToColumn,
  updateColumn,
  updateItem,
  updateVoice,
  updateWorkspace,
} from './promptVaultDb';

export function registerPromptVaultRoutes(app: Express): void {
  app.get('/api/vault', (_req: Request, res: Response) => {
    res.json(getVaultSnapshot());
  });

  app.post('/api/vault/workspaces', (req: Request, res: Response) => {
    const name = String(req.body?.name ?? '').trim();
    if (!name) {
      res.status(400).json({ error: 'El nombre del espacio es obligatorio.' });
      return;
    }
    const workspace = createWorkspace({
      name,
      description: req.body?.description ? String(req.body.description) : '',
      defaultVoiceId: req.body?.defaultVoiceId ? String(req.body.defaultVoiceId) : null,
    });
    res.status(201).json({ workspace, snapshot: getVaultSnapshot() });
  });

  app.patch('/api/vault/workspaces/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    if (req.body?.name !== undefined && !String(req.body.name).trim()) {
      res.status(400).json({ error: 'El nombre del espacio no puede estar vacío.' });
      return;
    }
    const updated = updateWorkspace(id, {
      name: req.body?.name !== undefined ? String(req.body.name) : undefined,
      description: req.body?.description !== undefined ? String(req.body.description) : undefined,
      defaultVoiceId:
        req.body?.defaultVoiceId !== undefined
          ? req.body.defaultVoiceId
            ? String(req.body.defaultVoiceId)
            : null
          : undefined,
    });
    if (!updated) {
      res.status(404).json({ error: 'Espacio no encontrado.' });
      return;
    }
    res.json({ workspace: updated, snapshot: getVaultSnapshot() });
  });

  app.delete('/api/vault/workspaces/:id', (req: Request, res: Response) => {
    try {
      const removed = deleteWorkspace(req.params.id);
      if (!removed) {
        res.status(404).json({ error: 'Espacio no encontrado.' });
        return;
      }
      res.json({ snapshot: getVaultSnapshot() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'No se pudo eliminar.' });
    }
  });

  app.post('/api/vault/columns', (req: Request, res: Response) => {
    const workspaceId = String(req.body?.workspaceId ?? '').trim();
    const title = String(req.body?.title ?? '').trim();
    if (!workspaceId || !title) {
      res.status(400).json({ error: 'Espacio y título de columna son obligatorios.' });
      return;
    }
    const column = createColumn({
      workspaceId,
      title,
      tone: req.body?.tone,
    });
    res.status(201).json({ column, snapshot: getVaultSnapshot() });
  });

  app.patch('/api/vault/columns/:id', (req: Request, res: Response) => {
    if (req.body?.title !== undefined && !String(req.body.title).trim()) {
      res.status(400).json({ error: 'El título de la columna no puede estar vacío.' });
      return;
    }
    const updated = updateColumn(req.params.id, {
      title: req.body?.title !== undefined ? String(req.body.title) : undefined,
      tone: req.body?.tone,
    });
    if (!updated) {
      res.status(404).json({ error: 'Columna no encontrada.' });
      return;
    }
    res.json({ column: updated, snapshot: getVaultSnapshot() });
  });

  app.delete('/api/vault/columns/:id', (req: Request, res: Response) => {
    try {
      const removed = deleteColumn(req.params.id);
      if (!removed) {
        res.status(404).json({ error: 'Columna no encontrada.' });
        return;
      }
      res.json({ snapshot: getVaultSnapshot() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'No se pudo eliminar la columna.' });
    }
  });

  app.post('/api/vault/items', (req: Request, res: Response) => {
    const workspaceId = String(req.body?.workspaceId ?? '').trim();
    const columnId = String(req.body?.columnId ?? '').trim();
    const title = String(req.body?.title ?? '').trim();
    if (!workspaceId || !columnId || !title) {
      res.status(400).json({ error: 'Título, espacio y columna son obligatorios.' });
      return;
    }
    const item = createItem({
      workspaceId,
      columnId,
      kind: req.body?.kind,
      title,
      content: req.body?.content !== undefined ? String(req.body.content) : '',
      systemNotes: req.body?.systemNotes !== undefined ? String(req.body.systemNotes) : '',
      negativePrompt: req.body?.negativePrompt !== undefined ? String(req.body.negativePrompt) : '',
      tag: req.body?.tag !== undefined ? String(req.body.tag) : '',
      targetModel: req.body?.targetModel,
      voiceId: req.body?.voiceId ? String(req.body.voiceId) : null,
      links: Array.isArray(req.body?.links) ? req.body.links : [],
      isFavorite: Boolean(req.body?.isFavorite),
    });
    res.status(201).json({ item, snapshot: getVaultSnapshot() });
  });

  app.patch('/api/vault/items/:id', (req: Request, res: Response) => {
    if (req.body?.title !== undefined && !String(req.body.title).trim()) {
      res.status(400).json({ error: 'El título no puede estar vacío.' });
      return;
    }
    const updated = updateItem(req.params.id, req.body ?? {});
    if (!updated) {
      res.status(404).json({ error: 'Elemento no encontrado.' });
      return;
    }
    res.json({ item: updated, snapshot: getVaultSnapshot() });
  });

  app.post('/api/vault/items/:id/move', (req: Request, res: Response) => {
    const targetColumnId = String(req.body?.columnId ?? '').trim();
    if (!targetColumnId) {
      res.status(400).json({ error: 'Columna destino obligatoria.' });
      return;
    }
    const position =
      typeof req.body?.position === 'number' ? req.body.position : undefined;
    const moved = moveItemToColumn(req.params.id, targetColumnId, position);
    if (!moved) {
      res.status(404).json({ error: 'Elemento o columna no encontrada.' });
      return;
    }
    res.json({ item: moved, snapshot: getVaultSnapshot() });
  });

  app.post('/api/vault/items/:id/use', (req: Request, res: Response) => {
    const updated = incrementItemUsage(req.params.id);
    if (!updated) {
      res.status(404).json({ error: 'Elemento no encontrado.' });
      return;
    }
    res.json({ item: updated, snapshot: getVaultSnapshot() });
  });

  app.post('/api/vault/items/:id/duplicate', (req: Request, res: Response) => {
    const copy = duplicateItem(req.params.id);
    if (!copy) {
      res.status(404).json({ error: 'Elemento no encontrado.' });
      return;
    }
    res.status(201).json({ item: copy, snapshot: getVaultSnapshot() });
  });

  app.delete('/api/vault/items/:id', (req: Request, res: Response) => {
    const removed = deleteItem(req.params.id);
    if (!removed) {
      res.status(404).json({ error: 'Elemento no encontrado.' });
      return;
    }
    res.json({ snapshot: getVaultSnapshot() });
  });

  app.post('/api/vault/voices', (req: Request, res: Response) => {
    const name = String(req.body?.name ?? '').trim();
    if (!name) {
      res.status(400).json({ error: 'El nombre de la voz es obligatorio.' });
      return;
    }
    const voice = createVoice({
      name,
      summary: req.body?.summary ? String(req.body.summary) : '',
      audience: req.body?.audience ? String(req.body.audience) : '',
      systemInstruction: req.body?.systemInstruction ? String(req.body.systemInstruction) : '',
      doRules: Array.isArray(req.body?.doRules) ? req.body.doRules.map(String) : [],
      dontRules: Array.isArray(req.body?.dontRules) ? req.body.dontRules.map(String) : [],
    });
    res.status(201).json({ voice, snapshot: getVaultSnapshot() });
  });

  app.patch('/api/vault/voices/:id', (req: Request, res: Response) => {
    if (req.body?.name !== undefined && !String(req.body.name).trim()) {
      res.status(400).json({ error: 'El nombre de la voz no puede estar vacío.' });
      return;
    }
    const updated = updateVoice(req.params.id, req.body ?? {});
    if (!updated) {
      res.status(404).json({ error: 'Voz no encontrada.' });
      return;
    }
    res.json({ voice: updated, snapshot: getVaultSnapshot() });
  });

  app.delete('/api/vault/voices/:id', (req: Request, res: Response) => {
    const removed = deleteVoice(req.params.id);
    if (!removed) {
      res.status(404).json({ error: 'Voz no encontrada.' });
      return;
    }
    res.json({ snapshot: getVaultSnapshot() });
  });

  app.post('/api/vault/import', (req: Request, res: Response) => {
    const workspaceId = String(req.body?.workspaceId ?? '').trim();
    const columnId = String(req.body?.columnId ?? '').trim();
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!workspaceId || !columnId || items.length === 0) {
      res.status(400).json({ error: 'Se requiere espacio, columna y al menos un elemento.' });
      return;
    }
    const created = importVaultItems({ workspaceId, columnId, items });
    res.status(201).json({ count: created.length, snapshot: getVaultSnapshot() });
  });
}
