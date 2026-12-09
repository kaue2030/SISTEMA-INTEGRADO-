import { VirtualFile, VirtualFolder } from './types';
import { getName, ONE_PEBIBYTE_BYTES } from './virtualIndex';

export interface WebDavResourceInfo {
  path: string;
  isCollection: boolean;
  contentLength: number;
  contentType: string;
  createdUtc: string;
  modifiedUtc: string;
  etag: string;
  quotaUsedBytes?: number;
  quotaAvailableBytes?: number;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function encodeWebDavHref(normalizedPath: string, isCollection: boolean, prefix = '/webdav'): string {
  const cleanPrefix = prefix.endsWith('/') ? prefix.slice(0, -1) : prefix;
  if (normalizedPath === '/') {
    return `${cleanPrefix}/`;
  }
  const segments = normalizedPath.split('/').filter(Boolean).map(encodeURIComponent);
  const encoded = `${cleanPrefix}/${segments.join('/')}`;
  return isCollection ? `${encoded}/` : encoded;
}

export function resourceFromFolder(
  folder: VirtualFolder,
  quotaUsedBytes?: number
): WebDavResourceInfo {
  const used = quotaUsedBytes !== undefined ? Math.max(0, quotaUsedBytes) : undefined;
  const avail = used !== undefined ? Math.max(0, ONE_PEBIBYTE_BYTES - used) : undefined;
  return {
    path: folder.path,
    isCollection: true,
    contentLength: 0,
    contentType: 'httpd/unix-directory',
    createdUtc: folder.createdUtc,
    modifiedUtc: folder.modifiedUtc,
    etag: `"dir-${new Date(folder.modifiedUtc).getTime()}"`,
    quotaUsedBytes: used,
    quotaAvailableBytes: avail,
  };
}

export function resourceFromFile(file: VirtualFile): WebDavResourceInfo {
  return {
    path: file.path,
    isCollection: false,
    contentLength: file.size,
    contentType: file.contentType || 'application/octet-stream',
    createdUtc: file.createdUtc,
    modifiedUtc: file.modifiedUtc,
    etag: `"${file.etag}"`,
  };
}

export function buildPropFindResponse(resources: WebDavResourceInfo[], prefix = '/webdav'): string {
  const responses = resources
    .map((res) => {
      const href = encodeWebDavHref(res.path, res.isCollection, prefix);
      const displayName = res.path === '/' ? '' : getName(res.path);
      const creationDate = new Date(res.createdUtc).toISOString().replace(/\.\d{3}Z$/, 'Z');
      const lastModified = new Date(res.modifiedUtc).toUTCString();

      let extraProps = '';
      if (res.isCollection) {
        extraProps = `<D:resourcetype><D:collection/></D:resourcetype>`;
        if (res.quotaUsedBytes !== undefined && res.quotaAvailableBytes !== undefined) {
          extraProps += `<D:quota-used-bytes>${res.quotaUsedBytes}</D:quota-used-bytes><D:quota-available-bytes>${res.quotaAvailableBytes}</D:quota-available-bytes>`;
        }
      } else {
        extraProps = `<D:resourcetype/><D:getcontentlength>${res.contentLength}</D:getcontentlength><D:getcontenttype>${escapeXml(res.contentType)}</D:getcontenttype>`;
      }

      return `<D:response><D:href>${escapeXml(href)}</D:href><D:propstat><D:prop><D:displayname>${escapeXml(displayName)}</D:displayname><D:creationdate>${creationDate}</D:creationdate><D:getlastmodified>${lastModified}</D:getlastmodified><D:getetag>${escapeXml(res.etag)}</D:getetag>${extraProps}</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="utf-8"?><D:multistatus xmlns:D="DAV:">${responses}</D:multistatus>`;
}

export function buildLockResponse(lockToken: string, owner = 'teledisco', timeoutSeconds = 3600): string {
  return `<?xml version="1.0" encoding="utf-8"?><D:prop xmlns:D="DAV:"><D:lockdiscovery><D:activelock><D:locktype><D:write/></D:locktype><D:lockscope><D:exclusive/></D:lockscope><D:depth>0</D:depth><D:owner>${escapeXml(owner)}</D:owner><D:timeout>Second-${timeoutSeconds}</D:timeout><D:locktoken><D:href>opaquelocktoken:${escapeXml(lockToken)}</D:href></D:locktoken></D:activelock></D:lockdiscovery></D:prop>`;
}

export function buildPropPatchResponse(normalizedPath: string, isCollection: boolean, prefix = '/webdav'): string {
  const href = encodeWebDavHref(normalizedPath, isCollection, prefix);
  return `<?xml version="1.0" encoding="utf-8"?><D:multistatus xmlns:D="DAV:"><D:response><D:href>${escapeXml(href)}</D:href><D:propstat><D:prop/><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response></D:multistatus>`;
}
