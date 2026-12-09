import crypto from 'node:crypto';
import {
  QueueSnapshot,
  TransferDirection,
  TransferJob,
  TransferStatus,
} from './types';

export class TransferQueueEngine {
  private readonly jobs = new Map<string, TransferJob>();
  private isPaused = false;
  private floodWaitUntilUtc: string | null = null;

  constructor(seedDemoJobs = false) {
    if (seedDemoJobs) {
      const now = new Date().toISOString();
      this.jobs.set('demo-job-1', {
        id: 'demo-job-1',
        fileId: 'demo-file-1',
        virtualPath: '/Projetos/Backup-Fotos-2026.zip',
        direction: TransferDirection.Upload,
        totalBytes: 2_254_857_830,
        transferredBytes: 1_395_864_371,
        status: TransferStatus.InProgress,
        currentChunkIndex: 1,
        totalChunks: 2,
        createdAtUtc: now,
        updatedAtUtc: now,
      });
      this.jobs.set('demo-job-2', {
        id: 'demo-job-2',
        fileId: 'demo-file-2',
        virtualPath: '/Cursos-e-Videos/Aula-07-Edicao-Video.mp4',
        direction: TransferDirection.Upload,
        totalBytes: 1_027_604_480,
        transferredBytes: 432_013_312,
        status: TransferStatus.InProgress,
        currentChunkIndex: 0,
        totalChunks: 1,
        createdAtUtc: now,
        updatedAtUtc: now,
      });
    }
  }

  enqueueUpload(
    fileId: string,
    virtualPath: string,
    totalBytes: number,
    totalChunks = 1,
    completedImmediately = false
  ): TransferJob {
    const now = new Date().toISOString();
    const job: TransferJob = {
      id: crypto.randomUUID().replace(/-/g, ''),
      fileId,
      virtualPath,
      direction: TransferDirection.Upload,
      totalBytes,
      transferredBytes: completedImmediately ? totalBytes : 0,
      status: completedImmediately ? TransferStatus.Completed : TransferStatus.Queued,
      currentChunkIndex: completedImmediately ? totalChunks : 0,
      totalChunks: Math.max(1, totalChunks),
      createdAtUtc: now,
      updatedAtUtc: now,
    };
    this.jobs.set(job.id, job);
    return structuredClone(job);
  }

  updateProgress(jobId: string, transferredBytes: number, currentChunkIndex: number, status?: TransferStatus): void {
    const job = this.jobs.get(jobId);
    if (!job) return;
    job.transferredBytes = Math.min(job.totalBytes, Math.max(0, transferredBytes));
    job.currentChunkIndex = currentChunkIndex;
    if (status) {
      job.status = status;
    }
    job.updatedAtUtc = new Date().toISOString();
  }

  pause(): void {
    this.isPaused = true;
    const now = new Date().toISOString();
    for (const job of this.jobs.values()) {
      if (job.status === TransferStatus.InProgress) {
        job.status = TransferStatus.Queued;
        job.updatedAtUtc = now;
      }
    }
  }

  resume(): void {
    this.isPaused = false;
    this.floodWaitUntilUtc = null;
    const now = new Date().toISOString();
    for (const job of this.jobs.values()) {
      if (job.status === TransferStatus.PausedFloodWait || (job.status === TransferStatus.Queued && job.transferredBytes < job.totalBytes)) {
        job.status = TransferStatus.InProgress;
        job.errorMessage = undefined;
        job.updatedAtUtc = now;
      }
    }
  }

  triggerFloodWait(seconds: number): void {
    const until = new Date(Date.now() + Math.max(1, seconds) * 1000).toISOString();
    this.floodWaitUntilUtc = until;
    const now = new Date().toISOString();
    for (const job of this.jobs.values()) {
      if (job.status === TransferStatus.InProgress || job.status === TransferStatus.Queued) {
        job.status = TransferStatus.PausedFloodWait;
        job.errorMessage = `FLOOD_WAIT: aguardando ${seconds}s`;
        job.updatedAtUtc = now;
      }
    }
  }

  tickDemoTransfers(): void {
    if (this.isPaused) return;
    if (this.floodWaitUntilUtc) {
      if (Date.now() < new Date(this.floodWaitUntilUtc).getTime()) {
        return;
      }
      this.resume();
    }

    const now = new Date().toISOString();
    for (const job of this.jobs.values()) {
      if (job.status === TransferStatus.InProgress && job.transferredBytes < job.totalBytes) {
        const step = Math.max(1, Math.round(job.totalBytes * 0.04));
        job.transferredBytes = Math.min(job.totalBytes, job.transferredBytes + step);
        if (job.transferredBytes >= job.totalBytes) {
          job.status = TransferStatus.Completed;
          job.currentChunkIndex = job.totalChunks;
        }
        job.updatedAtUtc = now;
      }
    }
  }

  getSnapshot(): QueueSnapshot {
    const all = Array.from(this.jobs.values()).sort(
      (a, b) => new Date(b.createdAtUtc).getTime() - new Date(a.createdAtUtc).getTime()
    );
    return {
      isPaused: this.isPaused,
      floodWaitUntilUtc: this.floodWaitUntilUtc,
      activeCount: all.filter((j) => j.status === TransferStatus.InProgress).length,
      queuedCount: all.filter((j) => j.status === TransferStatus.Queued || j.status === TransferStatus.PausedFloodWait).length,
      completedCount: all.filter((j) => j.status === TransferStatus.Completed).length,
      failedCount: all.filter((j) => j.status === TransferStatus.Failed).length,
      jobs: structuredClone(all),
    };
  }

  clearAll(): void {
    this.jobs.clear();
    this.isPaused = false;
    this.floodWaitUntilUtc = null;
  }
}
