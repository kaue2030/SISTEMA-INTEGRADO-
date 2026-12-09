export type PreviewKind = 'image' | 'video' | 'audio' | 'pdf' | 'docx' | 'text' | 'binary';

const TEXT_EXTENSIONS = new Set([
  '.txt',
  '.md',
  '.log',
  '.csv',
  '.json',
  '.xml',
  '.yaml',
  '.yml',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.py',
  '.sql',
  '.ini',
  '.env',
  '.css',
  '.html',
  '.sh',
  '.conf',
]);

export function classifyPreviewKind(filePath: string, contentType?: string): PreviewKind {
  const mime = (contentType || '').toLowerCase();
  const lower = filePath.toLowerCase();
  const dot = lower.lastIndexOf('.');
  const ext = dot >= 0 ? lower.slice(dot) : '';

  if (
    mime.startsWith('image/') ||
    ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp', '.avif'].includes(ext)
  ) {
    return 'image';
  }
  if (mime.startsWith('video/') || ['.mp4', '.m4v', '.webm', '.mov', '.mkv'].includes(ext)) {
    return 'video';
  }
  if (mime.startsWith('audio/') || ['.mp3', '.wav', '.ogg', '.m4a', '.flac'].includes(ext)) {
    return 'audio';
  }
  if (mime.includes('application/pdf') || ext === '.pdf') {
    return 'pdf';
  }
  if (
    mime.includes('wordprocessingml.document') ||
    ext === '.docx'
  ) {
    return 'docx';
  }
  if (
    mime.startsWith('text/') ||
    mime.includes('application/json') ||
    mime.includes('application/xml') ||
    TEXT_EXTENSIONS.has(ext)
  ) {
    return 'text';
  }
  return 'binary';
}

function escapeHtmlText(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function buildDocxPreviewDocument(title: string, bodyHtml: string): string {
  const safeTitle = escapeHtmlText(title);
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle}</title>
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #e4e4e7;
      color: #18181b;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      line-height: 1.6;
      font-size: 14.5px;
      min-width: 790px;
    }
    .page {
      width: 760px;
      min-height: 1020px;
      margin: 20px auto;
      padding: 48px 56px;
      background: #ffffff;
      border-radius: 4px;
      box-shadow: 0 2px 14px rgba(0, 0, 0, 0.14);
      overflow-wrap: anywhere;
    }
    h1, h2, h3, h4 {
      color: #09090b;
      margin-top: 1.25em;
      margin-bottom: 0.45em;
      line-height: 1.3;
    }
    h1 { font-size: 1.6em; margin-top: 0; }
    h2 { font-size: 1.3em; }
    h3 { font-size: 1.1em; }
    p { margin: 0.65em 0; }
    ul, ol { padding-left: 1.5em; margin: 0.65em 0; }
    li { margin: 0.25em 0; }
    img { max-width: 100%; height: auto; }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 1.1em 0;
      font-size: 13.5px;
    }
    th, td {
      border: 1px solid #d4d4d8;
      padding: 8px 10px;
      text-align: left;
      vertical-align: top;
    }
    th { background: #f4f4f5; font-weight: 600; }
    blockquote {
      border-left: 3px solid #d4d4d8;
      margin: 1em 0;
      padding-left: 14px;
      color: #52525b;
    }
    a { color: #2563eb; }
  </style>
</head>
<body>
  <article class="page">${bodyHtml}</article>
</body>
</html>`;
}

export function shouldAutoPreviewThumbnail(kind: PreviewKind, sizeBytes: number): boolean {
  if (sizeBytes <= 0) return false;
  switch (kind) {
    case 'text':
      // Only fetches first ~1 KB via HTTP Range
      return true;
    case 'image':
      return sizeBytes <= 15 * 1024 * 1024;
    case 'pdf':
      return sizeBytes <= 15 * 1024 * 1024;
    case 'docx':
      return sizeBytes <= 10 * 1024 * 1024;
    case 'video':
      // Uses preload="metadata" / byte-range
      return true;
    default:
      return false;
  }
}

export function formatTextThumbnailLines(
  rawText: string,
  maxLines = 6,
  maxCharsPerLine = 42
): string[] {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\t/g, '  ');
  const rawLines = normalized.split('\n');
  const out: string[] = [];

  for (const raw of rawLines) {
    const line = raw.trimEnd();
    if (line.trim().length === 0 && out.length === 0) continue;
    if (line.trim().length === 0 && out[out.length - 1] === '') continue;
    const clipped =
      line.length > maxCharsPerLine ? `${line.slice(0, maxCharsPerLine - 1)}…` : line;
    out.push(clipped);
    if (out.length >= maxLines) break;
  }

  return out;
}

export function extractPlainTextSnippet(html: string, maxChars = 420): string {
  const withBreaks = html
    .replace(/<\/(p|h[1-6]|li|div|tr|blockquote)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const decoded = withBreaks
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'");

  const cleaned = decoded
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line, idx, arr) => line.length > 0 || (idx > 0 && arr[idx - 1].length > 0))
    .join('\n')
    .trim();

  if (cleaned.length <= maxChars) return cleaned;
  return `${cleaned.slice(0, maxChars - 1).trimEnd()}…`;
}

