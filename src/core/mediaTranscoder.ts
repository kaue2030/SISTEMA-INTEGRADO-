import { ChildProcess, execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import {
  buildFfmpegCompatArgs,
  MediaProbeResult,
  parseFfprobeJson,
} from './mediaProbeUtils';

export * from './mediaProbeUtils';

const execFileAsync = promisify(execFile);

let cachedBinarySupport: Promise<boolean> | null = null;

export async function isFfmpegAvailable(): Promise<boolean> {
  if (!cachedBinarySupport) {
    cachedBinarySupport = Promise.all([
      execFileAsync('ffmpeg', ['-version'], { timeout: 3000 }),
      execFileAsync('ffprobe', ['-version'], { timeout: 3000 }),
    ])
      .then(() => true)
      .catch(() => false);
  }
  return cachedBinarySupport;
}

export async function probeMediaFromUrl(inputUrl: string): Promise<MediaProbeResult> {
  const available = await isFfmpegAvailable();
  if (!available) {
    return {
      durationSeconds: 0,
      formatName: '',
      videoCodec: null,
      width: null,
      height: null,
      audioTracks: [],
      needsAudioTranscode: false,
      ffmpegAvailable: false,
    };
  }

  const { stdout } = await execFileAsync(
    'ffprobe',
    [
      '-v',
      'quiet',
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      '-analyzeduration',
      '8000000',
      '-probesize',
      '8000000',
      inputUrl,
    ],
    { timeout: 25_000, maxBuffer: 2 * 1024 * 1024 }
  );

  return parseFfprobeJson(stdout, true);
}

export function spawnFfmpegCompatStream(options: {
  inputUrl: string;
  audioTrackIndex: number;
  startSeconds: number;
  videoCodec: string | null;
  videoPixFmt?: string | null;
  videoProfile?: string | null;
  forceVideoTranscode?: boolean;
}): ChildProcess {
  const args = buildFfmpegCompatArgs(options);
  return spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
}
