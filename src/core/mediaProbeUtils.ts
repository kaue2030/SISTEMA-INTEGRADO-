export const BROWSER_NATIVE_AUDIO_CODECS = new Set([
  'aac',
  'mp3',
  'opus',
  'vorbis',
  'flac',
  'mp2',
]);

export const BROWSER_COPY_SAFE_VIDEO_CODECS = new Set([
  'h264',
  'avc1',
  'vp8',
  'vp9',
  'av1',
  'hevc',
  'h265',
]);

export interface ProbeAudioTrack {
  audioIndex: number;
  streamIndex: number;
  codec: string;
  channels: number;
  channelLayout?: string;
  language?: string;
  title?: string;
  browserSupported: boolean;
}

export interface MediaProbeResult {
  durationSeconds: number;
  formatName: string;
  videoCodec: string | null;
  videoProfile?: string | null;
  videoPixFmt?: string | null;
  width: number | null;
  height: number | null;
  audioTracks: ProbeAudioTrack[];
  needsAudioTranscode: boolean;
  needsVideoTranscode?: boolean;
  ffmpegAvailable: boolean;
}

export function isAudioCodecBrowserSupported(codecName: string | undefined | null): boolean {
  if (!codecName) return true;
  return BROWSER_NATIVE_AUDIO_CODECS.has(codecName.trim().toLowerCase());
}

export function isVideoCodecCopySafe(
  codecName: string | undefined | null,
  pixFmt?: string | null,
  profile?: string | null
): boolean {
  if (pixFmt && /(?:10|12|16)(?:le|be)?$/i.test(pixFmt.trim())) {
    return false;
  }
  if (profile && /10/i.test(profile)) {
    return false;
  }
  if (!codecName) return true;
  return BROWSER_COPY_SAFE_VIDEO_CODECS.has(codecName.trim().toLowerCase());
}

export function looksLikeIncompatibleAudioMedia(fileName: string, contentType?: string): boolean {
  const name = (fileName || '').toLowerCase();
  const mime = (contentType || '').toLowerCase();
  if (
    name.endsWith('.mkv') ||
    name.endsWith('.avi') ||
    name.endsWith('.ts') ||
    name.endsWith('.m2ts') ||
    name.endsWith('.vob') ||
    name.endsWith('.wmv') ||
    name.endsWith('.flv') ||
    mime.includes('matroska') ||
    mime.includes('x-msvideo')
  ) {
    return true;
  }
  return /\b(ac3|eac3|e-ac3|ddp|dts|truehd|atmos|5\.1|7\.1|dual)\b/i.test(name);
}

interface RawFfprobeStream {
  index?: number;
  codec_type?: string;
  codec_name?: string;
  profile?: string;
  pix_fmt?: string;
  width?: number;
  height?: number;
  channels?: number;
  channel_layout?: string;
  disposition?: {
    attached_pic?: number;
  };
  tags?: Record<string, string | undefined>;
}

interface RawFfprobePayload {
  format?: {
    duration?: string | number;
    format_name?: string;
  };
  streams?: RawFfprobeStream[];
}

export function parseFfprobeJson(rawJson: string, ffmpegAvailable = true): MediaProbeResult {
  let parsed: RawFfprobePayload;
  try {
    parsed = JSON.parse(rawJson) as RawFfprobePayload;
  } catch {
    throw new Error('Falha ao interpretar metadados de mídia do ffprobe.');
  }

  const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
  const rawDuration = Number(parsed.format?.duration ?? 0);
  const durationSeconds = Number.isFinite(rawDuration) && rawDuration > 0 ? Math.round(rawDuration) : 0;
  const formatName = String(parsed.format?.format_name || '');

  let videoCodec: string | null = null;
  let videoProfile: string | null = null;
  let videoPixFmt: string | null = null;
  let width: number | null = null;
  let height: number | null = null;
  const audioTracks: ProbeAudioTrack[] = [];

  for (const stream of streams) {
    if (
      stream.codec_type === 'video' &&
      stream.disposition?.attached_pic !== 1 &&
      videoCodec === null
    ) {
      videoCodec = stream.codec_name ? String(stream.codec_name).toLowerCase() : null;
      videoProfile = stream.profile ? String(stream.profile) : null;
      videoPixFmt = stream.pix_fmt ? String(stream.pix_fmt).toLowerCase() : null;
      width = typeof stream.width === 'number' && stream.width > 0 ? stream.width : null;
      height = typeof stream.height === 'number' && stream.height > 0 ? stream.height : null;
      continue;
    }

    if (stream.codec_type === 'audio') {
      const codec = String(stream.codec_name || 'unknown').toLowerCase();
      const channels = typeof stream.channels === 'number' && stream.channels > 0 ? stream.channels : 2;
      const language = stream.tags?.language || stream.tags?.LANGUAGE;
      const title = stream.tags?.title || stream.tags?.TITLE;
      audioTracks.push({
        audioIndex: audioTracks.length,
        streamIndex: typeof stream.index === 'number' ? stream.index : audioTracks.length,
        codec,
        channels,
        channelLayout: stream.channel_layout ? String(stream.channel_layout) : undefined,
        language: language ? String(language) : undefined,
        title: title ? String(title) : undefined,
        browserSupported: isAudioCodecBrowserSupported(codec),
      });
    }
  }

  const containerIsMkvLike = formatName.includes('matroska') || formatName.includes('avi');
  const firstTrackUnsupported = audioTracks.length > 0 && !audioTracks[0].browserSupported;
  const anyUnsupported = audioTracks.some((t) => !t.browserSupported);
  const needsVideoTranscode = Boolean(
    videoCodec && !isVideoCodecCopySafe(videoCodec, videoPixFmt, videoProfile)
  );

  return {
    durationSeconds,
    formatName,
    videoCodec,
    videoProfile,
    videoPixFmt,
    width,
    height,
    audioTracks,
    needsAudioTranscode: firstTrackUnsupported || (containerIsMkvLike && anyUnsupported),
    needsVideoTranscode,
    ffmpegAvailable,
  };
}

export function formatAudioTrackLabel(track: ProbeAudioTrack): string {
  const num = track.audioIndex + 1;
  const langMap: Record<string, string> = {
    por: 'Português',
    pt: 'Português',
    'pt-br': 'Português',
    eng: 'Inglês',
    en: 'Inglês',
    spa: 'Espanhol',
    es: 'Espanhol',
    jpn: 'Japonês',
    ja: 'Japonês',
    fre: 'Francês',
    fra: 'Francês',
    ger: 'Alemão',
    deu: 'Alemão',
    ita: 'Italiano',
  };
  const rawLang = (track.language || '').trim().toLowerCase();
  const langLabel = langMap[rawLang] || (rawLang ? rawLang.toUpperCase() : '');
  const titleClean = (track.title || '').trim();
  const descriptor =
    titleClean && langLabel && !titleClean.toLowerCase().includes(langLabel.toLowerCase())
      ? `${langLabel} · ${titleClean}`
      : titleClean || langLabel || 'Áudio';
  const chLabel = track.channels >= 6 ? '5.1' : track.channels === 2 ? '2.0' : `${track.channels}ch`;
  return `Faixa ${num} · ${descriptor} (${track.codec.toUpperCase()} ${chLabel})`;
}

export function buildFfmpegCompatArgs(options: {
  inputUrl: string;
  audioTrackIndex: number;
  startSeconds: number;
  videoCodec: string | null;
  videoPixFmt?: string | null;
  videoProfile?: string | null;
  forceVideoTranscode?: boolean;
}): string[] {
  const safeTrack = Math.max(0, Math.floor(options.audioTrackIndex || 0));
  const safeStart = Math.max(0, Math.floor(options.startSeconds || 0));

  const args: string[] = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-fflags',
    '+genpts+discardcorrupt',
  ];
  if (safeStart > 0) {
    args.push('-ss', String(safeStart));
  }

  if (/^https?:\/\//i.test(options.inputUrl)) {
    args.push('-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '2');
  }

  args.push('-i', options.inputUrl);
  args.push('-map', '0:V:0', '-map', `0:a:${safeTrack}?`);

  const copyVideo =
    !options.forceVideoTranscode &&
    isVideoCodecCopySafe(options.videoCodec, options.videoPixFmt, options.videoProfile);

  if (copyVideo) {
    args.push('-c:v', 'copy');
    const normalizedCodec = (options.videoCodec || '').trim().toLowerCase();
    if (normalizedCodec === 'hevc' || normalizedCodec === 'h265') {
      args.push('-tag:v', 'hvc1');
    }
  } else {
    args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23', '-pix_fmt', 'yuv420p');
  }

  args.push(
    '-c:a',
    'aac',
    '-ac',
    '2',
    '-b:a',
    '192k',
    '-avoid_negative_ts',
    'make_zero',
    '-max_muxing_queue_size',
    '2048',
    '-f',
    'mp4',
    '-movflags',
    'frag_keyframe+empty_moov+default_base_moof',
    'pipe:1'
  );

  return args;
}
