import test from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeLog } from './logSanitizer';
import { obscureRclonePassword, revealRclonePassword } from './rcloneObscure';
import {
  InMemoryChunkStorage,
  VirtualIndexEngine,
  normalizePath,
  parseSingleByteRange,
  getParentPath,
  getName,
} from './virtualIndex';
import { TransferQueueEngine } from './transferQueue';
import { buildPropFindResponse, resourceFromFile, resourceFromFolder } from './webDavXml';
import { TransferStatus } from './types';

test('LogSanitizer masks Authorization headers, tokens, hashes, emails, and phones', () => {
  const raw =
    'Authorization: Basic dGVsZWRpc2NvOnNlY3JldA== tg://login?token=AbC123_xyz api_hash=0123456789abcdef0123456789abcdef user@example.com +55 11 98765-4321 otp=123456';
  const clean = sanitizeLog(raw);

  assert.equal(clean.includes('dGVsZWRpc2NvOnNlY3JldA=='), false);
  assert.equal(clean.includes('AbC123_xyz'), false);
  assert.equal(clean.includes('0123456789abcdef0123456789abcdef'), false);
  assert.equal(clean.includes('user@example.com'), false);
  assert.equal(clean.includes('98765-4321'), false);
  assert.equal(clean.includes('123456'), false);
  assert.ok(clean.includes('Basic [REDACTED]'));
  assert.ok(clean.includes('tg://login?token=[REDACTED]'));
  assert.ok(clean.includes('u***@example.com'));
  assert.ok(clean.includes('+55******4321'));
});

test('RcloneObscure round-trips plaintext via AES-256-CTR + base64url', () => {
  const secret = 'ephemeral-256bit-secret-value-!@#';
  const obscured = obscureRclonePassword(secret);
  assert.notEqual(obscured, secret);
  assert.equal(obscured.includes('='), false);
  assert.equal(revealRclonePassword(obscured), secret);
});

test('VirtualIndexEngine blocks path traversal and normalizes paths', () => {
  assert.equal(normalizePath('docs/readme.txt'), '/docs/readme.txt');
  assert.equal(normalizePath('/'), '/');
  assert.throws(() => normalizePath('/../etc/passwd'));
  assert.throws(() => normalizePath('/docs/./secret'));
  assert.throws(() => normalizePath('\\windows\\system32'));
  assert.equal(getParentPath('/a/b/c.txt'), '/a/b');
  assert.equal(getName('/a/b/c.txt'), 'c.txt');
});

test('VirtualIndexEngine splits large payloads into chunks and reads cross-chunk byte ranges', () => {
  const storage = new InMemoryChunkStorage();
  const engine = new VirtualIndexEngine(storage);

  const payload = Buffer.alloc(3500);
  for (let i = 0; i < payload.length; i++) {
    payload[i] = i % 251;
  }

  const file = engine.putFileFromBuffer('/Backups/multi.bin', payload, 'application/octet-stream', 1024);
  assert.equal(file.chunks.length, 4);
  assert.equal(file.size, 3500);

  // Range spanning chunk 0 -> chunk 2 (bytes 900 to 2200)
  const slice = engine.readFileRange(file, 900, 2200);
  assert.equal(slice.length, 1301);
  assert.deepEqual(slice, payload.subarray(900, 2201));
});

test('VirtualIndexEngine moves deleted items to Safe Trash and restores them cleanly', () => {
  const storage = new InMemoryChunkStorage();
  const engine = new VirtualIndexEngine(storage);
  engine.createFolder('/Fotos');
  engine.putFileFromBuffer('/Fotos/ferias.jpg', Buffer.from('jpeg-data'), 'image/jpeg');

  const trashEntry = engine.deleteToTrash('/Fotos/ferias.jpg');
  assert.equal(engine.getFile('/Fotos/ferias.jpg'), null);
  assert.equal(engine.getTrashEntries().length, 1);

  const restored = engine.restoreFromTrash(trashEntry.id);
  assert.equal(restored, true);
  assert.ok(engine.getFile('/Fotos/ferias.jpg'));
  assert.equal(engine.getTrashEntries().length, 0);

  engine.deleteToTrash('/Fotos');
  assert.equal(engine.getFolder('/Fotos'), null);
  assert.equal(engine.getTrashEntries().length, 1);
  assert.equal(engine.emptyTrash(), 1);
  assert.equal(engine.getTrashEntries().length, 0);
});

test('parseSingleByteRange handles open, bounded, suffix, and invalid ranges', () => {
  assert.deepEqual(parseSingleByteRange('bytes=0-99', 1000), { start: 0, end: 99 });
  assert.deepEqual(parseSingleByteRange('bytes=500-', 1000), { start: 500, end: 999 });
  assert.deepEqual(parseSingleByteRange('bytes=-200', 1000), { start: 800, end: 999 });
  assert.deepEqual(parseSingleByteRange('bytes=900-5000', 1000), { start: 900, end: 999 });
  assert.equal(parseSingleByteRange('bytes=1000-1005', 1000), null);
  assert.equal(parseSingleByteRange('bytes=0-1,2-3', 1000), null);
});

test('TransferQueueEngine supports pause, resume, and FLOOD_WAIT state transitions', () => {
  const queue = new TransferQueueEngine(false);
  const job = queue.enqueueUpload('f1', '/Dados/dump.sql', 10000, 2, false);
  queue.resume();
  let snap = queue.getSnapshot();
  assert.equal(snap.activeCount, 1);
  assert.equal(snap.jobs[0].status, TransferStatus.InProgress);

  queue.pause();
  snap = queue.getSnapshot();
  assert.equal(snap.isPaused, true);
  assert.equal(snap.activeCount, 0);

  queue.triggerFloodWait(15);
  snap = queue.getSnapshot();
  assert.ok(snap.floodWaitUntilUtc);
  assert.equal(snap.jobs[0].status, TransferStatus.PausedFloodWait);
  assert.ok(snap.jobs[0].errorMessage?.includes('FLOOD_WAIT'));
});

test('WebDavXml builds valid 207 multistatus PROPFIND XML', () => {
  const storage = new InMemoryChunkStorage();
  const engine = new VirtualIndexEngine(storage);
  const folder = engine.getFolder('/')!;
  const file = engine.putFileFromBuffer('/teste.txt', Buffer.from('hello'), 'text/plain');
  const xml = buildPropFindResponse([resourceFromFolder(folder, 5), resourceFromFile(file)]);

  assert.ok(xml.includes('<D:multistatus xmlns:D="DAV:">'));
  assert.ok(xml.includes('<D:href>/webdav/</D:href>'));
  assert.ok(xml.includes('<D:href>/webdav/teste.txt</D:href>'));
  assert.ok(xml.includes('<D:getcontentlength>5</D:getcontentlength>'));
});

test('VirtualIndexEngine registers external Telegram chunks and replaces index cleanly', () => {
  const storage = new InMemoryChunkStorage();
  const engine = new VirtualIndexEngine(storage);
  const created = engine.registerExternalFile(
    '/Videos/demo.mp4',
    4096,
    'video/mp4',
    [
      {
        index: 0,
        channelId: 12345,
        messageId: 77,
        documentId: 99,
        offset: 0,
        length: 4096,
      },
    ],
    'file-ext-1'
  );
  assert.equal(created.id, 'file-ext-1');
  assert.ok(engine.getFolder('/Videos'));
  assert.equal(engine.getFile('/Videos/demo.mp4')?.chunks[0].messageId, 77);

  const snap = engine.getSnapshot();
  const engine2 = new VirtualIndexEngine(storage);
  engine2.replaceIndex(snap);
  assert.equal(engine2.getFile('/Videos/demo.mp4')?.size, 4096);
});

test('translateTelegramError maps Telegram RPC codes cleanly without leaking secrets', async () => {
  const { translateTelegramError } = await import('./telegramBridge');
  assert.ok(translateTelegramError({ errorMessage: 'API_ID_INVALID' }).includes('my.telegram.org'));
  assert.ok(translateTelegramError({ errorMessage: 'PHONE_CODE_INVALID' }).includes('Código de verificação inválido'));
  assert.ok(translateTelegramError({ errorMessage: 'FLOOD_WAIT_12' }).includes('12s'));
  assert.ok(translateTelegramError({ errorMessage: 'FLOOD', seconds: 25 }).includes('25s'));
  assert.ok(translateTelegramError({ errorMessage: 'AUTH_TOKEN_EXPIRED' }).includes('QR Code expirado'));
});

test('inferContentType detects media, PDF, and text MIME types from extensions', async () => {
  const { inferContentType } = await import('./virtualIndex');
  assert.equal(inferContentType('/foto.PNG', 'application/octet-stream'), 'image/png');
  assert.equal(inferContentType('/video.mp4', 'application/octet-stream'), 'video/mp4');
  assert.equal(inferContentType('/doc.pdf', 'application/octet-stream'), 'application/pdf');
  assert.equal(inferContentType('/notas.md', 'application/octet-stream'), 'text/markdown; charset=utf-8');
  assert.equal(inferContentType('/custom.bin', 'application/x-custom'), 'application/x-custom');
});

test('VirtualIndexEngine resolves dedicated folder channels for nested files and folders', () => {
  const storage = new InMemoryChunkStorage();
  const engine = new VirtualIndexEngine(storage);
  engine.createFolder('/Privado', 990011);
  engine.createFolder('/Privado/Subpasta');
  engine.createFolder('/Comum');

  assert.equal(engine.resolveChannelForPath('/Privado/Subpasta/foto.png'), 990011);
  assert.equal(engine.resolveChannelForPath('/Comum/nota.txt'), engine.getSnapshot().primaryChannelId);

  const uploaded = engine.putFileFromBuffer('/Privado/Subpasta/segredo.txt', Buffer.from('ok'), 'text/plain');
  assert.equal(uploaded.chunks[0].channelId, 990011);

  const allPaths = engine.getAllFolders().map((f) => f.path);
  assert.ok(allPaths.includes('/Privado/Subpasta'));
  assert.ok(allPaths.includes('/Comum'));
});

test('VirtualIndexEngine.searchItems filters by query, date range, file type, and folder scope', () => {
  const storage = new InMemoryChunkStorage();
  const engine = new VirtualIndexEngine(storage);
  engine.createFolder('/Trabalho/Relatorios');
  engine.createFolder('/Pessoal/Fotos');

  const doc = engine.putFileFromBuffer('/Trabalho/Relatorios/balanco-2026.pdf', Buffer.from('pdf'), 'application/pdf');
  const img = engine.putFileFromBuffer('/Pessoal/Fotos/praia.jpg', Buffer.from('jpg'), 'image/jpeg');
  assert.ok(doc && img);

  // Adjust modifiedUtc on snapshot to simulate historical vs today dates
  const snap = engine.getSnapshot();
  snap.files['/trabalho/relatorios/balanco-2026.pdf'].modifiedUtc = '2025-01-15T12:00:00.000Z';
  snap.files['/pessoal/fotos/praia.jpg'].modifiedUtc = '2026-12-05T12:00:00.000Z';
  engine.replaceIndex(snap);

  // Filter by date range (only 2026)
  const only2026 = engine.searchItems({
    basePath: '/',
    scope: 'all',
    dateFrom: '2026-01-01',
    dateTo: '2026-12-31',
    type: 'all',
  });
  assert.equal(only2026.files.length, 1);
  assert.equal(only2026.files[0].path, '/Pessoal/Fotos/praia.jpg');

  // Filter by type 'documents' across all
  const docsOnly = engine.searchItems({
    basePath: '/',
    scope: 'all',
    type: 'documents',
  });
  assert.equal(docsOnly.folders.length, 0);
  assert.equal(docsOnly.files.length, 1);
  assert.equal(docsOnly.files[0].path, '/Trabalho/Relatorios/balanco-2026.pdf');

  // Filter by scope 'folder' + query
  const scoped = engine.searchItems({
    basePath: '/Pessoal',
    scope: 'folder',
    query: 'balanco',
  });
  assert.equal(scoped.files.length, 0);

  const scopedHit = engine.searchItems({
    basePath: '/Pessoal',
    scope: 'folder',
    query: 'praia',
  });
  assert.equal(scopedHit.files.length, 1);
});

test('VirtualIndexEngine.deletePermanently removes files/folders without trashing and returns chunks', () => {
  const storage = new InMemoryChunkStorage();
  const engine = new VirtualIndexEngine(storage);
  engine.createFolder('/Privado', 991122);
  const f1 = engine.putFileFromBuffer('/Privado/doc.txt', Buffer.from('abc'), 'text/plain');
  const f2 = engine.putFileFromBuffer('/Privado/Sub/img.png', Buffer.alloc(2048, 7), 'image/png', 1024);

  const resFile = engine.deletePermanently('/Privado/doc.txt');
  assert.equal(resFile.removedPath, '/Privado/doc.txt');
  assert.equal(resFile.chunks.length, f1.chunks.length);
  assert.equal(engine.getFile('/Privado/doc.txt'), null);
  assert.equal(engine.getTrashEntries().length, 0);

  const resFolder = engine.deletePermanently('/Privado');
  assert.equal(resFolder.removedPath, '/Privado');
  assert.equal(resFolder.chunks.length, f2.chunks.length);
  assert.equal(engine.getFolder('/Privado'), null);
  assert.equal(engine.getFile('/Privado/Sub/img.png'), null);
  assert.equal(engine.getTrashEntries().length, 0);
});

test('VirtualIndexEngine.removeTrashEntry and groupChunkMessagesByChannel group deduplicated message IDs', async () => {
  const { groupChunkMessagesByChannel } = await import('./telegramBridge');
  const storage = new InMemoryChunkStorage();
  const engine = new VirtualIndexEngine(storage);
  engine.createFolder('/CanalExtra', 880011);
  const a = engine.putFileFromBuffer('/CanalExtra/a.bin', Buffer.alloc(3000, 1), 'application/octet-stream', 1024);
  const b = engine.putFileFromBuffer('/b.txt', Buffer.from('hello'), 'text/plain');

  const trashA = engine.deleteToTrash('/CanalExtra/a.bin');
  const trashB = engine.deleteToTrash('/b.txt');
  assert.equal(engine.getTrashEntries().length, 2);

  const allChunks = engine.collectAllTrashChunks();
  assert.equal(allChunks.length, a.chunks.length + b.chunks.length);

  const grouped = groupChunkMessagesByChannel([
    ...allChunks,
    a.chunks[0], // duplicate messageId should be deduplicated
  ]);
  assert.equal(grouped.get(880011)?.length, a.chunks.length);
  assert.equal(grouped.get(engine.getSnapshot().primaryChannelId)?.length, b.chunks.length);

  const removedA = engine.removeTrashEntry(trashA.id);
  assert.ok(removedA);
  assert.equal(removedA.chunks.length, a.chunks.length);
  assert.equal(engine.getTrashEntries().length, 1);
  assert.equal(engine.getTrashEntries()[0].id, trashB.id);
});

test('streamingCatalog parses video filenames, structured captions, channel cards, multi-tags, years, and grouping', async () => {
  const {
    parseVideoTitleAndMetadata,
    pickBestStreamingCaption,
    formatDurationCompact,
    filterStreamingItems,
    getStreamingCategories,
    getStreamingYears,
    groupStreamingItemsByCategory,
    createDemoStreamingData,
    isVideoFilename,
  } = await import('./streamingCatalog');

  assert.equal(isVideoFilename('Filme.4K.mkv'), true);
  assert.equal(isVideoFilename('documento.pdf', 'application/pdf'), false);

  const parsedFromFile = parseVideoTitleAndMetadata('Blade.Runner.2049.2017.2160p.WEB-DL.mp4');
  assert.equal(parsedFromFile.title, 'Blade Runner 2049');
  assert.equal(parsedFromFile.year, 2017);
  assert.equal(parsedFromFile.resolution, '4K');

  const parsedFromCaption = parseVideoTitleAndMetadata(
    'movie.mp4',
    'Interestelar (2014) | Ficção Científica, Aventura | Viagem através de um buraco de minhoca.'
  );
  assert.equal(parsedFromCaption.title, 'Interestelar');
  assert.equal(parsedFromCaption.category, 'Ficção Científica');
  assert.deepEqual(parsedFromCaption.categories, ['Ficção Científica', 'Aventura']);
  assert.equal(parsedFromCaption.year, 2014);
  assert.ok(parsedFromCaption.synopsis.includes('buraco de minhoca'));

  const channelCardCaption = [
    'A Lagoa Azul (1980)',
    'Categoria: #Romance #Aventura',
    '',
    'Sinopse: Duas crianças e o cozinheiro de um navio vão parar em uma ilha deserta do Pacífico após um naufrágio.',
    '',
    '@RomancesBrasil',
  ].join('\n');
  const chosenCaption = pickBestStreamingCaption('', channelCardCaption);
  const parsedFromCard = parseVideoTitleAndMetadata('video-991.mp4', chosenCaption);
  assert.equal(parsedFromCard.title, 'A Lagoa Azul');
  assert.equal(parsedFromCard.year, 1980);
  assert.equal(parsedFromCard.category, 'Romance');
  assert.deepEqual(parsedFromCard.categories, ['Romance', 'Aventura']);
  assert.ok(parsedFromCard.synopsis.startsWith('Duas crianças'));
  assert.equal(parsedFromCard.synopsis.includes('@RomancesBrasil'), false);

  assert.equal(formatDurationCompact(8280), '2h 18min');
  assert.equal(formatDurationCompact(185), '3min 05s');

  const { items } = createDemoStreamingData();
  const cats = getStreamingCategories(items);
  assert.equal(cats[0], 'Todos');
  assert.ok(cats.includes('Ficção Científica'));
  assert.ok(cats.includes('Aventura'));

  const years = getStreamingYears(items);
  assert.deepEqual(years, [2026, 2025, 2024]);

  const ch1Only = filterStreamingItems(items, {
    selectedChannelId: 8800101,
    category: 'Todos',
    year: 'all',
    query: '',
  });
  assert.equal(ch1Only.length, 8);

  const adventure2026 = filterStreamingItems(items, {
    selectedChannelId: 8800101,
    category: 'Aventura',
    year: 2026,
    query: '',
  });
  assert.equal(adventure2026.length, 2);

  const grouped = groupStreamingItemsByCategory(ch1Only);
  const adventureGroup = grouped.find((g) => g.category === 'Aventura');
  assert.ok(adventureGroup);
  assert.equal(adventureGroup.items.length, 2);
});

test('tmdbClient maps movie/tv search results, image URLs, and detects items missing covers', async () => {
  const {
    isTmdbConfigured,
    buildTmdbImageUrl,
    mapTmdbSearchResultToMatch,
    isGenericStreamingSynopsis,
    needsTmdbEnrichment,
  } = await import('./tmdbClient');

  assert.equal(isTmdbConfigured(''), false);
  assert.equal(isTmdbConfigured('MY_TMDB_API_KEY'), false);
  assert.equal(isTmdbConfigured('a1b2c3d4e5f6g7h8i9j0'), true);

  assert.equal(
    buildTmdbImageUrl('/abc123.jpg', 'w500'),
    'https://image.tmdb.org/t/p/w500/abc123.jpg'
  );
  assert.equal(buildTmdbImageUrl(null, 'w500'), null);

  const mapped = mapTmdbSearchResultToMatch({
    id: 11688,
    media_type: 'movie',
    title: 'A Lagoa Azul',
    release_date: '1980-07-05',
    genre_ids: [10749, 12],
    overview: 'Dois jovens sobrevivem em uma ilha deserta.',
    poster_path: '/lagoa.jpg',
    backdrop_path: '/lagoa_bg.jpg',
  });
  assert.ok(mapped);
  assert.equal(mapped.title, 'A Lagoa Azul');
  assert.equal(mapped.year, 1980);
  assert.deepEqual(mapped.genres, ['Romance', 'Aventura']);
  assert.equal(mapped.posterUrl, 'https://image.tmdb.org/t/p/w500/lagoa.jpg');
  assert.equal(mapped.backdropUrl, 'https://image.tmdb.org/t/p/w1280/lagoa_bg.jpg');

  assert.equal(
    isGenericStreamingSynopsis('Reprodução direta sob demanda via streaming HTTP Range a partir do canal no Telegram.'),
    true
  );
  assert.equal(isGenericStreamingSynopsis('História real de um filme.'), false);

  assert.equal(
    needsTmdbEnrichment({
      id: 'tg-1-2',
      channelId: 1,
      channelTitle: 'Canal',
      messageId: 2,
      title: 'Matrix',
      fileName: 'Matrix.1999.mp4',
      synopsis: 'Descrição real.',
      category: 'Ficção Científica',
      year: 1999,
      durationSeconds: 7000,
      sizeBytes: 1000,
      contentType: 'video/mp4',
      coverUrl: null,
      backdropUrl: null,
      addedAtUtc: new Date().toISOString(),
      source: 'telegram',
    }),
    true
  );
});

test('previewClassifier detects docx, pdf, video, text, and binary formats and builds safe document HTML', async () => {
  const { classifyPreviewKind, buildDocxPreviewDocument } = await import('./previewClassifier');
  const { inferContentType } = await import('./virtualIndex');

  assert.equal(
    inferContentType('/DOCS/Contrato.docx'),
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  );
  assert.equal(classifyPreviewKind('/DOCS/Contrato.docx'), 'docx');
  assert.equal(
    classifyPreviewKind(
      '/DOCS/sem-extensao',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ),
    'docx'
  );
  assert.equal(classifyPreviewKind('/DOCS/Ficha.pdf'), 'pdf');
  assert.equal(classifyPreviewKind('/DOCS/Notas.md'), 'text');
  assert.equal(classifyPreviewKind('/DOCS/Arquivo.zip'), 'binary');

  const doc = buildDocxPreviewDocument('Contrato <Teste>', '<h1>Título</h1><p>Conteúdo</p>');
  assert.ok(doc.includes('<title>Contrato &lt;Teste&gt;</title>'));
  assert.ok(doc.includes('<article class="page"><h1>Título</h1><p>Conteúdo</p></article>'));
  assert.ok(doc.includes('width: 760px;'));
  assert.equal(doc.includes('@media'), false);
});

test('MobilePairingStore generates single-use links/codes, validates device sessions, and enforces revocation', async () => {
  const {
    MobilePairingStore,
    sanitizeBaseUrl,
    buildMobilePairUrl,
    parseDeviceLabel,
  } = await import('./mobilePairing');

  assert.equal(sanitizeBaseUrl('https://app.example.com/path/?a=1#h'), 'https://app.example.com/path');
  assert.throws(() => sanitizeBaseUrl('javascript:alert(1)'));
  assert.throws(() => sanitizeBaseUrl('file:///etc/passwd'));
  assert.equal(
    buildMobilePairUrl('https://app.example.com', 'tok123'),
    'https://app.example.com/?pair=tok123'
  );
  assert.equal(
    parseDeviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'),
    'iPhone · Safari'
  );
  assert.equal(
    parseDeviceLabel('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/122.0.0.0 Mobile Safari/537.36'),
    'Android · Chrome'
  );

  const store = new MobilePairingStore();
  const link1 = store.createPairingLink('https://teledisco.example.com');
  assert.match(link1.pairCode, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.ok(link1.mobileUrl.includes(`?pair=${encodeURIComponent(link1.token)}`));

  // Redeem by token (single-use)
  const paired1 = store.redeemPairing({
    token: link1.token,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1',
  });
  assert.equal(paired1.device.deviceName, 'iPhone · Safari');
  assert.ok(store.validateDeviceSession(paired1.sessionToken));
  assert.equal(store.listDevices().length, 1);

  // Reusing the same token must fail
  assert.throws(() => store.redeemPairing({ token: link1.token }));

  // Redeem by formatted/unformatted pairCode
  const link2 = store.createPairingLink('https://teledisco.example.com');
  const paired2 = store.redeemPairing({
    code: link2.pairCode.replace('-', '').toLowerCase(),
    userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/122.0.0.0',
  });
  assert.equal(paired2.device.deviceName, 'Android · Chrome');
  assert.equal(store.listDevices().length, 2);

  // Reusing consumed code fails
  assert.throws(() => store.redeemPairing({ code: link2.pairCode }));

  // Revocation invalidates session immediately
  assert.equal(store.revokeDevice(paired1.device.id), true);
  assert.equal(store.validateDeviceSession(paired1.sessionToken), null);
  assert.equal(store.listDevices().length, 1);

  // Expired link rejects redemption
  const expiredLink = store.createPairingLink('https://teledisco.example.com', 30_000);
  // Wait? Instead of sleeping 30s, verify clearAll cleans pending links & devices
  assert.ok(expiredLink.token.length > 10);
  store.clearAll();
  assert.equal(store.listDevices().length, 0);
  assert.throws(() => store.redeemPairing({ token: expiredLink.token }));
});

test('pickLatestIndexMessage prefers newest TDINDEX1 message across pinned and recent candidates', async () => {
  const { pickLatestIndexMessage, resolveDedicatedFolderPath } = await import('./telegramBridge');

  const olderPinned = { id: 120, message: 'TDINDEX1|rev=10|files=12', fileName: 'teledisco-index.json.gz' };
  const newerRecent = { id: 185, message: 'TDINDEX1|rev=22|files=18', fileName: 'teledisco-index.json.gz' };
  const unrelatedDoc = { id: 200, message: 'TD1|id=abc|idx=0|tot=1|off=0|len=100|path=/a.txt', fileName: 'a.txt' };

  const picked = pickLatestIndexMessage([olderPinned, newerRecent, unrelatedDoc]);
  assert.equal(picked?.id, 185);

  assert.equal(
    resolveDedicatedFolderPath('TeleDisco · LIBROS', 'TeleDisco — Canal dedicado da pasta /LIBROS'),
    '/LIBROS'
  );
  assert.equal(
    resolveDedicatedFolderPath('TeleDisco · Contratos', 'TeleDisco — Canal dedicado da pasta /Docs/Contratos'),
    '/Docs/Contratos'
  );
  assert.equal(
    resolveDedicatedFolderPath('TeleDisco · GESTION ADMINISTRATIVA'),
    '/GESTION ADMINISTRATIVA'
  );
  assert.equal(resolveDedicatedFolderPath('Canal Aleatorio'), null);
});

test('VirtualIndexEngine.reconcileDedicatedChannels restores missing TeleDisco channels and respects trash/permanent deletion', () => {
  const storage = new InMemoryChunkStorage();
  const engine = new VirtualIndexEngine(storage);
  engine.createFolder('/DOCUMENTACION'); // exists without linkedChannelId

  const firstPass = engine.reconcileDedicatedChannels([
    { channelId: 9001, folderPath: '/DOCUMENTACION' },
    { channelId: 9002, folderPath: '/GESTION ADMINISTRACION' },
    { channelId: 9003, folderPath: '/GESTION ADMINISTRATIVA' },
    { channelId: 9004, folderPath: '/LIBROS' },
  ]);

  assert.deepEqual(firstPass.updatedPaths, ['/DOCUMENTACION']);
  assert.deepEqual(firstPass.addedPaths, [
    '/GESTION ADMINISTRACION',
    '/GESTION ADMINISTRATIVA',
    '/LIBROS',
  ]);
  assert.equal(engine.getFolder('/DOCUMENTACION')?.linkedChannelId, 9001);
  assert.equal(engine.getFolder('/LIBROS')?.linkedChannelId, 9004);

  // Move /LIBROS to trash -> should NOT be resurrected on sync
  const trashEntry = engine.deleteToTrash('/LIBROS');
  const whileTrashed = engine.reconcileDedicatedChannels([
    { channelId: 9004, folderPath: '/LIBROS' },
  ]);
  assert.deepEqual(whileTrashed.addedPaths, []);
  assert.equal(engine.getFolder('/LIBROS'), null);

  // Restore from trash -> works again
  assert.equal(engine.restoreFromTrash(trashEntry.id), true);
  assert.equal(engine.getFolder('/LIBROS')?.linkedChannelId, 9004);

  // Permanently delete /GESTION ADMINISTRACION -> ignoredChannelIds prevents resurrection
  engine.deletePermanently('/GESTION ADMINISTRACION');
  const afterPermDelete = engine.reconcileDedicatedChannels([
    { channelId: 9002, folderPath: '/GESTION ADMINISTRACION' },
  ]);
  assert.deepEqual(afterPermDelete.addedPaths, []);
  assert.equal(engine.getFolder('/GESTION ADMINISTRACION'), null);
});

test('chunkedUpload computes 8 MiB HTTP slices and multi-GB Telegram chunk plans cleanly', async () => {
  const {
    DEFAULT_HTTP_SLICE_BYTES,
    TELEGRAM_SAFE_CHUNK_BYTES,
    computeUploadSlices,
    computeTelegramChunkPlan,
    getEffectiveTelegramChunkSize,
    validateStreamingVideoSize,
  } = await import('./chunkedUpload');

  assert.equal(DEFAULT_HTTP_SLICE_BYTES, 8 * 1024 * 1024);
  assert.deepEqual(computeUploadSlices(0), []);

  // 20 MiB -> 3 HTTP slices (8 + 8 + 4) so no slice exceeds proxy 32 MB HTTP limit
  const slices = computeUploadSlices(20 * 1024 * 1024);
  assert.equal(slices.length, 3);
  assert.deepEqual(slices[0], { index: 0, offset: 0, length: 8 * 1024 * 1024 });
  assert.deepEqual(slices[1], { index: 1, offset: 8 * 1024 * 1024, length: 8 * 1024 * 1024 });
  assert.deepEqual(slices[2], { index: 2, offset: 16 * 1024 * 1024, length: 4 * 1024 * 1024 });

  // 512 KB demo chunk size must NOT force tiny 1 MB chunks on Telegram
  assert.equal(getEffectiveTelegramChunkSize(512 * 1024), TELEGRAM_SAFE_CHUNK_BYTES);
  assert.equal(getEffectiveTelegramChunkSize(1024 * 1024 * 1024), 1024 * 1024 * 1024);

  // 4.5 GiB file -> split cleanly into 3 chunks <= 1900 MiB each
  const size45Gb = Math.floor(4.5 * 1024 * 1024 * 1024);
  const tgPlan = computeTelegramChunkPlan(size45Gb, 'Backup-Grande.iso');
  assert.equal(tgPlan.length, 3);
  assert.equal(tgPlan[0].chunkName, 'Backup-Grande.iso.part001of003');
  assert.equal(tgPlan[2].chunkName, 'Backup-Grande.iso.part003of003');
  assert.equal(tgPlan.reduce((sum, p) => sum + p.length, 0), size45Gb);
  for (const part of tgPlan) {
    assert.ok(part.length <= TELEGRAM_SAFE_CHUNK_BYTES);
  }

  // Streaming single-message video size limits
  assert.equal(validateStreamingVideoSize(1.5 * 1024 * 1024 * 1024, false).ok, true);
  assert.equal(validateStreamingVideoSize(2.5 * 1024 * 1024 * 1024, false).ok, false);
  assert.equal(validateStreamingVideoSize(2.5 * 1024 * 1024 * 1024, true).ok, true);
  assert.equal(validateStreamingVideoSize(4.5 * 1024 * 1024 * 1024, true).ok, false);
});

test('HybridChunkStorage stores file slices on disk, reads byte ranges, and cleans up files', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { HybridChunkStorage } = await import('./virtualIndex');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'td-hybrid-test-'));
  const srcFile = path.join(tmpDir, 'source.bin');
  const payload = Buffer.from('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ');
  fs.writeFileSync(srcFile, payload);

  const storage = new HybridChunkStorage(path.join(tmpDir, 'chunks'));
  const chunk0 = await storage.storeChunkFromFileSlice(1, 0, srcFile, 0, 10);
  const chunk1 = await storage.storeChunkFromFileSlice(1, 1, srcFile, 10, payload.length - 10);

  assert.equal(chunk0.offset, 0);
  assert.equal(chunk0.length, 10);
  assert.equal(chunk1.offset, 10);
  assert.equal(storage.readChunkSlice(chunk0, 2, 4).toString(), '2345');
  assert.equal(storage.readChunkSlice(chunk1, 0, 5).toString(), 'ABCDE');

  storage.deleteChunks([chunk0, chunk1]);
  assert.equal(fs.readdirSync(path.join(tmpDir, 'chunks')).length, 0);
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('computeDownloadRanges splits large files into <= 8 MiB inclusive byte ranges', async () => {
  const {
    DEFAULT_DOWNLOAD_SLICE_BYTES,
    computeDownloadRanges,
  } = await import('./chunkedUpload');

  assert.equal(DEFAULT_DOWNLOAD_SLICE_BYTES, 8 * 1024 * 1024);
  assert.deepEqual(computeDownloadRanges(0), []);

  // Exact 8 MiB single range
  const exact = computeDownloadRanges(8 * 1024 * 1024);
  assert.deepEqual(exact, [
    { index: 0, start: 0, endInclusive: 8 * 1024 * 1024 - 1, length: 8 * 1024 * 1024 },
  ]);

  // 33 MiB (> 32 MiB proxy cap) -> 5 slices (8 + 8 + 8 + 8 + 1 MiB)
  const total33 = 33 * 1024 * 1024;
  const ranges = computeDownloadRanges(total33);
  assert.equal(ranges.length, 5);
  assert.equal(ranges[0].start, 0);
  assert.equal(ranges[0].endInclusive, 8 * 1024 * 1024 - 1);
  assert.equal(ranges[4].start, 32 * 1024 * 1024);
  assert.equal(ranges[4].endInclusive, total33 - 1);
  assert.equal(ranges[4].length, 1024 * 1024);
  assert.equal(ranges.reduce((sum, r) => sum + r.length, 0), total33);
});

test('sliceFileForUpload splits Blobs exceeding 32 MB into <= 8 MiB chunks preserving exact bytes', async () => {
  const {
    CLOUD_PROXY_LIMIT_BYTES,
    DEFAULT_HTTP_SLICE_BYTES,
    sliceFileForUpload,
  } = await import('./chunkedUpload');

  assert.equal(CLOUD_PROXY_LIMIT_BYTES, 32 * 1024 * 1024);

  const payload = Buffer.alloc(34 * 1024 * 1024);
  for (let i = 0; i < payload.length; i += 4096) {
    payload.writeUInt32BE(i, i);
  }
  const bigBlob = new Blob([payload], { type: 'application/octet-stream' });
  const parts = sliceFileForUpload(bigBlob, DEFAULT_HTTP_SLICE_BYTES);

  assert.equal(parts.length, 5);
  assert.equal(parts[0].size, 8 * 1024 * 1024);
  assert.equal(parts[4].size, 2 * 1024 * 1024);

  const reconstructed = Buffer.concat(
    await Promise.all(parts.map(async (p) => Buffer.from(await p.arrayBuffer())))
  );
  assert.equal(reconstructed.length, payload.length);
  assert.equal(Buffer.compare(reconstructed, payload), 0);
});

test('filterEligibleStreamingChannels excludes owner/admin/dedicated channels and resolveCuratedStreamingChannels filters user choices', async () => {
  const {
    createDemoStreamingData,
    filterEligibleStreamingChannels,
    resolveCuratedStreamingChannels,
  } = await import('./streamingCatalog');

  const demo = createDemoStreamingData();
  const { eligible, hiddenAdminCount } = filterEligibleStreamingChannels(demo.channels);

  // Demo has 3 subscribed/hub channels and 2 owner/admin channels (TeleDisco · Cursos-e-Videos + Armazenamento Pessoal)
  assert.equal(hiddenAdminCount, 2);
  assert.deepEqual(
    eligible.map((c) => c.id),
    [8800101, 8800102, 8800103]
  );

  // Also test mixed custom channel roles (creator-only, admin-only, member)
  const mixed = filterEligibleStreamingChannels([
    { id: 1, title: 'Dono', itemCount: 2, isDedicatedFolderChannel: false, isCreator: true, isSelected: false },
    { id: 2, title: 'Admin', itemCount: 5, isDedicatedFolderChannel: false, isAdmin: true, isSelected: false },
    { id: 3, title: 'TeleDisco · Docs', itemCount: 0, isDedicatedFolderChannel: true, isSelected: false },
    { id: 4, title: 'Filmes Inscrito', itemCount: 10, isDedicatedFolderChannel: false, isSelected: false },
  ]);
  assert.equal(mixed.hiddenAdminCount, 3);
  assert.deepEqual(
    mixed.eligible.map((c) => c.id),
    [4]
  );

  // Explicit allow-list preserves a channel created inside Streaming while still blocking others
  const withExplicit = filterEligibleStreamingChannels(demo.channels, {
    explicitAllowedIds: new Set([778899099]),
  });
  assert.equal(withExplicit.hiddenAdminCount, 1);
  assert.ok(withExplicit.eligible.some((c) => c.id === 778899099));

  // Default null enabledChannelIds shows all eligible channels
  const allCurated = resolveCuratedStreamingChannels(eligible, null);
  assert.equal(allCurated.availableChannels.length, 3);
  assert.equal(allCurated.visibleChannels.length, 3);
  assert.equal(allCurated.availableChannels.every((c) => c.isEnabled), true);

  // User picks only channel 8800102
  const subsetCurated = resolveCuratedStreamingChannels(eligible, [8800102]);
  assert.equal(subsetCurated.availableChannels.length, 3);
  assert.equal(subsetCurated.availableChannels.find((c) => c.id === 8800101)?.isEnabled, false);
  assert.equal(subsetCurated.availableChannels.find((c) => c.id === 8800102)?.isEnabled, true);
  assert.deepEqual(
    subsetCurated.visibleChannels.map((c) => c.id),
    [8800102]
  );

  // Empty user selection hides all from dropdown while keeping availableChannels intact
  const noneCurated = resolveCuratedStreamingChannels(eligible, []);
  assert.equal(noneCurated.availableChannels.length, 3);
  assert.equal(noneCurated.visibleChannels.length, 0);
});

test('previewClassifier thumbnail helpers enforce safe size thresholds and format clean snippets', async () => {
  const {
    shouldAutoPreviewThumbnail,
    formatTextThumbnailLines,
    extractPlainTextSnippet,
  } = await import('./previewClassifier');

  // Size gating for pre-click thumbnails
  assert.equal(shouldAutoPreviewThumbnail('text', 500_000_000), true); // Range 0-1023 only
  assert.equal(shouldAutoPreviewThumbnail('text', 0), false);
  assert.equal(shouldAutoPreviewThumbnail('image', 2 * 1024 * 1024), true);
  assert.equal(shouldAutoPreviewThumbnail('image', 25 * 1024 * 1024), false);
  assert.equal(shouldAutoPreviewThumbnail('pdf', 5 * 1024 * 1024), true);
  assert.equal(shouldAutoPreviewThumbnail('pdf', 30 * 1024 * 1024), false);
  assert.equal(shouldAutoPreviewThumbnail('docx', 1024), true);
  assert.equal(shouldAutoPreviewThumbnail('binary', 1024), false);
  assert.equal(shouldAutoPreviewThumbnail('audio', 1024), false);

  // Text thumbnail line formatting
  const lines = formatTextThumbnailLines('\n\n  # Title\r\nFirst line\twith tab\nSecond very long line exceeding limit\nThird\n', 3, 20);
  assert.deepEqual(lines, [
    '  # Title',
    'First line  with tab',
    'Second very long li…',
  ]);

  // DOCX HTML snippet extraction without raw tags
  const snippet = extractPlainTextSnippet(
    '<h1>Contrato &amp; Termos</h1><p>Cláusula 1 &lt;importante&gt;</p><p>Linha 2</p>',
    60
  );
  assert.equal(snippet, 'Contrato & Termos\nCláusula 1 <importante>\nLinha 2');
});

test('mediaTranscoder detects AC3/DTS in MKV, parses audio tracks, and builds fast AAC transcode args', async () => {
  const {
    isAudioCodecBrowserSupported,
    isVideoCodecCopySafe,
    looksLikeIncompatibleAudioMedia,
    parseFfprobeJson,
    formatAudioTrackLabel,
    buildFfmpegCompatArgs,
  } = await import('./mediaTranscoder');

  assert.equal(isAudioCodecBrowserSupported('aac'), true);
  assert.equal(isAudioCodecBrowserSupported('mp3'), true);
  assert.equal(isAudioCodecBrowserSupported('opus'), true);
  assert.equal(isAudioCodecBrowserSupported('ac3'), false);
  assert.equal(isAudioCodecBrowserSupported('eac3'), false);
  assert.equal(isAudioCodecBrowserSupported('dts'), false);
  assert.equal(isAudioCodecBrowserSupported('truehd'), false);

  assert.equal(isVideoCodecCopySafe('h264'), true);
  assert.equal(isVideoCodecCopySafe('vp9'), true);
  assert.equal(isVideoCodecCopySafe('mpeg2video'), false);

  assert.equal(
    looksLikeIncompatibleAudioMedia('Ponto_Sem_Retorno_2026_WEB_DL_1080p_x264_DUAL_5_1_.mkv'),
    true
  );
  assert.equal(looksLikeIncompatibleAudioMedia('horizonte.mp4', 'video/mp4'), false);

  const sampleProbe = JSON.stringify({
    format: { duration: '7100.4', format_name: 'matroska,webm' },
    streams: [
      {
        index: 0,
        codec_type: 'video',
        codec_name: 'mjpeg',
        width: 600,
        height: 900,
        disposition: { attached_pic: 1 },
      },
      { index: 1, codec_type: 'video', codec_name: 'h264', width: 1920, height: 1080 },
      {
        index: 2,
        codec_type: 'audio',
        codec_name: 'ac3',
        channels: 6,
        channel_layout: '5.1(side)',
        tags: { language: 'por', title: 'Dublado 5.1' },
      },
      {
        index: 3,
        codec_type: 'audio',
        codec_name: 'eac3',
        channels: 6,
        tags: { language: 'eng' },
      },
    ],
  });

  const parsed = parseFfprobeJson(sampleProbe, true);
  assert.equal(parsed.durationSeconds, 7100);
  assert.equal(parsed.videoCodec, 'h264');
  assert.equal(parsed.width, 1920);
  assert.equal(parsed.height, 1080);
  assert.equal(parsed.audioTracks.length, 2);
  assert.equal(parsed.needsAudioTranscode, true);
  assert.equal(parsed.audioTracks[0].browserSupported, false);
  assert.equal(
    formatAudioTrackLabel(parsed.audioTracks[0]),
    'Faixa 1 · Português · Dublado 5.1 (AC3 5.1)'
  );
  assert.equal(
    formatAudioTrackLabel(parsed.audioTracks[1]),
    'Faixa 2 · Inglês (EAC3 5.1)'
  );

  // Video copy + AAC stereo transcode with seek offset
  const args = buildFfmpegCompatArgs({
    inputUrl: 'http://127.0.0.1:3000/api/streaming/stream/abc',
    audioTrackIndex: 1,
    startSeconds: 461,
    videoCodec: 'h264',
  });
  assert.ok(args.includes('-ss'));
  assert.equal(args[args.indexOf('-ss') + 1], '461');
  assert.ok(args.includes('0:V:0'));
  assert.ok(args.includes('-c:v'));
  assert.equal(args[args.indexOf('-c:v') + 1], 'copy');
  assert.ok(args.includes('0:a:1?'));
  assert.equal(args[args.indexOf('-c:a') + 1], 'aac');
  assert.equal(args[args.indexOf('-max_muxing_queue_size') + 1], '2048');

  const hevcArgs = buildFfmpegCompatArgs({
    inputUrl: 'http://127.0.0.1:3000/api/streaming/stream/hevc',
    audioTrackIndex: 0,
    startSeconds: 0,
    videoCodec: 'hevc',
  });
  assert.equal(hevcArgs[hevcArgs.indexOf('-tag:v') + 1], 'hvc1');

  const hi10Probe = parseFfprobeJson(
    JSON.stringify({
      format: { duration: '3001', format_name: 'mov,mp4,m4a,3gp,3g2,mj2' },
      streams: [
        {
          index: 0,
          codec_type: 'video',
          codec_name: 'h264',
          profile: 'High 10',
          pix_fmt: 'yuv420p10le',
          width: 1920,
          height: 1080,
        },
        { index: 1, codec_type: 'audio', codec_name: 'aac', channels: 2 },
      ],
    }),
    true
  );
  assert.equal(hi10Probe.needsVideoTranscode, true);
  assert.equal(isVideoCodecCopySafe(hi10Probe.videoCodec, hi10Probe.videoPixFmt, hi10Probe.videoProfile), false);

  const hi10Args = buildFfmpegCompatArgs({
    inputUrl: 'http://127.0.0.1:3000/api/streaming/stream/hi10',
    audioTrackIndex: 0,
    startSeconds: 0,
    videoCodec: hi10Probe.videoCodec,
    videoPixFmt: hi10Probe.videoPixFmt,
    videoProfile: hi10Probe.videoProfile,
  });
  assert.equal(hi10Args[hi10Args.indexOf('-c:v') + 1], 'libx264');
  assert.equal(hi10Args[hi10Args.indexOf('-pix_fmt') + 1], 'yuv420p');
});

test('parseSeriesEpisodeInfo and groupStreamingDisplayEntries collapse series episodes while preserving standalone movies', async () => {
  const {
    parseSeriesEpisodeInfo,
    groupStreamingDisplayEntries,
    createDemoStreamingData,
    filterStreamingItems,
  } = await import('./streamingCatalog');

  // Explicit and numeric episode patterns
  const p1 = parseSeriesEpisodeInfo('01 ReZero', '01 ReZero.mp4');
  assert.equal(p1.isEpisode, true);
  assert.equal(p1.hasExplicitMarker, false);
  assert.equal(p1.seriesTitle, 'ReZero');
  assert.equal(p1.seasonNumber, 1);
  assert.equal(p1.episodeNumber, 1);

  const p2 = parseSeriesEpisodeInfo('Breaking Bad S02E10 1080p', 'Breaking.Bad.S02E10.mkv');
  assert.equal(p2.isEpisode, true);
  assert.equal(p2.hasExplicitMarker, true);
  assert.equal(p2.seriesTitle, 'Breaking Bad');
  assert.equal(p2.seasonNumber, 2);
  assert.equal(p2.episodeNumber, 10);
  assert.equal(p2.episodeLabel, 'T02 · Ep. 10');

  const p3 = parseSeriesEpisodeInfo('Dark 1x04', 'Dark.1x04.720p.mp4');
  assert.equal(p3.isEpisode, true);
  assert.equal(p3.seasonNumber, 1);
  assert.equal(p3.episodeNumber, 4);

  const p4 = parseSeriesEpisodeInfo('O Rei Eterno Episódio 03', 'O.Rei.Eterno.Ep03.mp4');
  assert.equal(p4.isEpisode, true);
  assert.equal(p4.seriesTitle, 'O Rei Eterno');
  assert.equal(p4.episodeNumber, 3);

  const p5 = parseSeriesEpisodeInfo('O Rei Eterno - 01', 'O_Rei_Eterno_01.mp4');
  assert.equal(p5.isEpisode, true);
  assert.equal(p5.seriesTitle, 'O Rei Eterno');
  assert.equal(p5.episodeNumber, 1);

  // Audio channel layout (5.1) and 1920x1080 resolution must NOT be confused for episodes
  const audio51 = parseSeriesEpisodeInfo(
    'O Senhor dos Aneis A Sociedade do Anel 5 1',
    'O.Senhor.dos.Aneis.2001.1080p.5.1.mkv'
  );
  assert.equal(audio51.isEpisode, false);

  const resOnly = parseSeriesEpisodeInfo('Documentario 1920x1080', 'doc_1920x1080.mp4');
  assert.equal(resOnly.isEpisode, false);

  // Demo channel 8800101 has 4 movies + 4 ReZero episodes -> should collapse into 4 movies + 1 Series card = 5 entries
  const { items } = createDemoStreamingData();
  const ch1 = filterStreamingItems(items, {
    selectedChannelId: 8800101,
    category: 'Todos',
    year: 'all',
    query: '',
  });
  const displayEntries = groupStreamingDisplayEntries(ch1);
  assert.equal(displayEntries.length, 5);
  const seriesEntries = displayEntries.filter((e) => e.kind === 'series');
  const movieEntries = displayEntries.filter((e) => e.kind === 'movie');
  assert.equal(seriesEntries.length, 1);
  assert.equal(movieEntries.length, 4);
  assert.equal(seriesEntries[0].title, 'ReZero');
  assert.equal(seriesEntries[0].episodeCount, 4);
  assert.deepEqual(
    seriesEntries[0].episodes.map((ep) => ep.episodeNumber),
    [1, 2, 3, 4]
  );

  // A standalone movie ending in a number (e.g. "Toy Story 2") stays a single movie when there's only 1 item and no explicit marker
  const standaloneEntries = groupStreamingDisplayEntries([
    {
      id: 'movie-toy-2',
      channelId: 99,
      channelTitle: 'Filmes',
      messageId: 12,
      title: 'Toy Story 2',
      fileName: 'Toy.Story.2.1999.1080p.mp4',
      synopsis: 'Filme único.',
      category: 'Animação',
      year: 1999,
      durationSeconds: 5500,
      sizeBytes: 1000,
      contentType: 'video/mp4',
      coverUrl: null,
      backdropUrl: null,
      addedAtUtc: new Date().toISOString(),
      source: 'demo',
    },
  ]);
  assert.equal(standaloneEntries.length, 1);
  assert.equal(standaloneEntries[0].kind, 'movie');
});

test('Telegram Central Hub parser extracts invite/message URLs, cleans captions, and resolves demo hub entries', async () => {
  const {
    DEMO_HUB_CHANNEL_ID,
    parseTelegramLinkTarget,
    extractTelegramUrls,
    cleanHubEntryTitle,
    getDemoHubEntries,
    resolveDemoHubEntry,
  } = await import('./streamingCatalog');

  const msgLink = parseTelegramLinkTarget('https://t.me/doramasaleatorio/335.');
  assert.deepEqual(msgLink, {
    normalizedUrl: 'https://t.me/doramasaleatorio/335',
    linkKind: 'username_message',
    username: 'doramasaleatorio',
    targetMessageId: 335,
  });

  const inviteLink = parseTelegramLinkTarget('https://t.me/+FkRN6VPNrG4wMmQx');
  assert.deepEqual(inviteLink, {
    normalizedUrl: 'https://t.me/+FkRN6VPNrG4wMmQx',
    linkKind: 'invite',
    inviteHash: 'FkRN6VPNrG4wMmQx',
  });

  const joinchatLink = parseTelegramLinkTarget('https://t.me/joinchat/AbCdEf123');
  assert.equal(joinchatLink?.linkKind, 'invite');
  assert.equal(joinchatLink?.inviteHash, 'AbCdEf123');

  const privateMsg = parseTelegramLinkTarget('https://t.me/c/1987654321/812');
  assert.deepEqual(privateMsg, {
    normalizedUrl: 'https://t.me/c/1987654321/812',
    linkKind: 'private_message',
    targetChannelShortId: 1987654321,
    targetMessageId: 812,
  });

  const tgJoin = parseTelegramLinkTarget('tg://join?invite=SecretHash77');
  assert.equal(tgJoin?.linkKind, 'invite');
  assert.equal(tgJoin?.inviteHash, 'SecretHash77');

  assert.equal(parseTelegramLinkTarget('https://t.me/share/url?url=abc'), null);

  const caption = 'Clique aqui para assistir\nO REI ETERNO\n👉 https://t.me/doramasaleatorio/335.';
  assert.equal(cleanHubEntryTitle(caption), 'O REI ETERNO');
  const extracted = extractTelegramUrls(caption, ['https://t.me/share/url?url=x']);
  assert.equal(extracted.length, 1);
  assert.equal(extracted[0].normalizedUrl, 'https://t.me/doramasaleatorio/335');

  const demoEntries = getDemoHubEntries(DEMO_HUB_CHANNEL_ID);
  assert.equal(demoEntries.length, 3);
  assert.deepEqual(
    demoEntries.map((e) => e.title),
    ['O Rei Eterno', 'Entre os Nossos Passos', 'Uma Loja para Assassinos']
  );

  const opened = resolveDemoHubEntry(demoEntries[1].id);
  assert.ok(opened);
  assert.equal(opened.episodes.length, 3);
  assert.equal(opened.episodes[0].seriesTitle, 'Entre os Nossos Passos');
  assert.equal(opened.episodes[0].episodeNumber, 1);
});

test('PersistentSessionStore encrypts session state across restarts and preserves credentials on logout', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const {
    PersistentSessionStore,
    isTelegramSessionRevokedError,
    sealSessionCookie,
    unsealSessionCookie,
  } = await import('./sessionStore');
  const { MobilePairingStore } = await import('./mobilePairing');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'td-session-test-'));

  try {
    const store1 = new PersistentSessionStore({ dataDir: tmpDir });
    assert.equal(store1.load(), null);

    store1.save({
      apiCredentials: { apiId: 35577856, apiHash: '0123456789abcdef0123456789abcdef' },
      storageMode: 'telegram',
      isLoggedIn: true,
      telegramSessionString: '1BVtsOHoBu_secret_mtproto_session_string',
      account: {
        userId: 12345,
        displayName: 'Ana Teste',
        isPremium: true,
        isDemo: false,
      },
      settings: {
        driveLetter: 'Z',
        autoMountOnStartup: true,
      },
      streaming: {
        selectedChannelId: 8800101,
        enabledChannelIds: [8800101],
        explicitChannelIds: [999111],
      },
    });

    // Verify file on disk does not store sensitive session/hash in plaintext
    const rawEnc = fs.readFileSync(path.join(tmpDir, 'session.enc'), 'utf8');
    assert.equal(rawEnc.includes('0123456789abcdef0123456789abcdef'), false);
    assert.equal(rawEnc.includes('1BVtsOHoBu_secret_mtproto_session_string'), false);

    // Simulate fresh server restart reading from the same dataDir
    const store2 = new PersistentSessionStore({ dataDir: tmpDir });
    const loaded = store2.load();
    assert.ok(loaded);
    assert.equal(loaded.isLoggedIn, true);
    assert.equal(loaded.storageMode, 'telegram');
    assert.equal(loaded.apiCredentials?.apiId, 35577856);
    assert.equal(loaded.apiCredentials?.apiHash, '0123456789abcdef0123456789abcdef');
    assert.equal(loaded.telegramSessionString, '1BVtsOHoBu_secret_mtproto_session_string');
    assert.equal(loaded.settings?.driveLetter, 'Z');
    assert.deepEqual(loaded.streaming?.explicitChannelIds, [999111]);

    // Logout clears active auth session while retaining API credentials & settings
    store2.clearAuthSession(true);
    const afterLogout = store2.load();
    assert.ok(afterLogout);
    assert.equal(afterLogout.isLoggedIn, false);
    assert.equal(afterLogout.telegramSessionString, null);
    assert.equal(afterLogout.apiCredentials?.apiId, 35577856);
    assert.equal(afterLogout.settings?.driveLetter, 'Z');

    // Cookie sealing/unsealing round-trip and tamper rejection
    const secret = 'test-cookie-secret-key-2026';
    const sealed = sealSessionCookie(
      {
        v: 1,
        apiId: 35577856,
        apiHash: '0123456789abcdef0123456789abcdef',
        storageMode: 'telegram',
        sessionString: '1BVtsOHoBu_secret',
        issuedAt: Date.now(),
      },
      secret
    );
    const unsealed = unsealSessionCookie(sealed, secret);
    assert.ok(unsealed);
    assert.equal(unsealed.apiId, 35577856);
    assert.equal(unsealSessionCookie(sealed, 'wrong-secret'), null);

    // Revoked session detection vs transient errors
    assert.equal(isTelegramSessionRevokedError({ errorMessage: 'AUTH_KEY_UNREGISTERED' }), true);
    assert.equal(isTelegramSessionRevokedError({ errorMessage: 'SESSION_REVOKED' }), true);
    assert.equal(isTelegramSessionRevokedError(new Error('ETIMEDOUT')), false);

    // MobilePairingStore exportDevices / restoreDevices across restart
    const mobile1 = new MobilePairingStore();
    const link = mobile1.createPairingLink('https://teledisco.example.com');
    const redeemed = mobile1.redeemPairing({ token: link.token, userAgent: 'iPhone Safari' });
    const exportedDevices = mobile1.exportDevices();

    const mobile2 = new MobilePairingStore();
    mobile2.restoreDevices(exportedDevices);
    assert.equal(mobile2.listDevices().length, 1);
    assert.ok(mobile2.validateDeviceSession(redeemed.sessionToken));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('partitionHubEntriesForVerify separates verified entries from unopened or failed entries', async () => {
  const { DEMO_HUB_CHANNEL_ID, getDemoHubEntries, isHubEntryVerified, partitionHubEntriesForVerify } =
    await import('./streamingCatalog');
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { PersistentSessionStore } = await import('./sessionStore');

  const base = getDemoHubEntries(DEMO_HUB_CHANNEL_ID);
  const entries = [
    { ...base[0], cachedEpisodeCount: 4 }, // already open
    { ...base[1], cachedEpisodeCount: undefined }, // unopened
    { ...base[2], cachedEpisodeCount: 0, resolveError: 'FLOOD_WAIT' }, // failed
  ];

  assert.equal(isHubEntryVerified(entries[0]), true);
  assert.equal(isHubEntryVerified({ ...base[0], cachedEpisodeCount: 0 }), true);
  assert.equal(isHubEntryVerified(entries[1]), false);
  assert.equal(isHubEntryVerified(entries[2]), false);

  const part = partitionHubEntriesForVerify(entries);
  assert.deepEqual(
    part.alreadyOpen.map((e) => e.id),
    [base[0].id]
  );
  assert.deepEqual(
    part.missing.map((e) => e.id),
    [base[1].id, base[2].id]
  );

  // Scoped subset filtering
  const scoped = partitionHubEntriesForVerify(entries, [base[0].id, base[2].id]);
  assert.equal(scoped.scopedEntries.length, 2);
  assert.equal(scoped.alreadyOpen.length, 1);
  assert.deepEqual(
    scoped.missing.map((e) => e.id),
    [base[2].id]
  );

  // Auxiliary encrypted hub cache round-trip
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'td-hub-cache-test-'));
  try {
    const store = new PersistentSessionStore({ dataDir: tmpDir });
    store.saveEncryptedJson('hub-cache.enc', { userId: 7, entries: [[base[0].id, { ok: true }]] });
    const loaded = store.loadEncryptedJson<{ userId: number; entries: unknown[] }>('hub-cache.enc');
    assert.ok(loaded);
    assert.equal(loaded.userId, 7);
    assert.equal(loaded.entries.length, 1);
    store.deleteAuxiliaryFile('hub-cache.enc');
    assert.equal(store.loadEncryptedJson('hub-cache.enc'), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('deduplicateSeriesEpisodes, analyzeSeriesCompleteness, and formatCleanEpisodeTitle handle gaps, duplicates, and clean titles', async () => {
  const {
    createSeriesGroupFromItems,
    formatCleanEpisodeTitle,
    mergeHubItemsIntoCatalog,
    resolveDemoHubEntry,
    DEMO_HUB_CHANNEL_ID,
    getDemoHubEntries,
  } = await import('./streamingCatalog');
  const {
    shouldPreferTmdbSynopsis,
    mapTmdbDetailsPayload,
    mapTmdbSeasonPayload,
  } = await import('./tmdbClient');

  // 1. Deduplicates S01E01 keeping higher resolution/size and detects missing Ep. 02
  const baseItem = {
    channelId: 5001,
    channelTitle: 'Doramas HD',
    synopsis: 'Sinopse da série.',
    category: 'Drama',
    year: 2024,
    durationSeconds: 3200,
    contentType: 'video/mp4',
    coverUrl: null,
    backdropUrl: null,
    addedAtUtc: new Date().toISOString(),
    source: 'demo' as const,
  };

  const group = createSeriesGroupFromItems(
    [
      {
        ...baseItem,
        id: 'ep1-720',
        messageId: 10,
        title: 'O Rei Eterno - Ep 01',
        fileName: 'O.Rei.Eterno.S01E01.720p.mp4',
        sizeBytes: 500_000_000,
        resolution: '720P',
        seriesTitle: 'O Rei Eterno',
        seasonNumber: 1,
        episodeNumber: 1,
      },
      {
        ...baseItem,
        id: 'ep1-1080',
        messageId: 11,
        title: 'O Rei Eterno - Ep 01',
        fileName: 'O.Rei.Eterno.S01E01.1080p.mp4',
        sizeBytes: 1_200_000_000,
        resolution: '1080P',
        episodeTitle: 'O Portal Entre Mundos',
        seriesTitle: 'O Rei Eterno',
        seasonNumber: 1,
        episodeNumber: 1,
      },
      {
        ...baseItem,
        id: 'ep3-1080',
        messageId: 13,
        title: 'O Rei Eterno - Ep 03',
        fileName: 'O.Rei.Eterno.S01E03.1080p.mp4',
        sizeBytes: 1_100_000_000,
        resolution: '1080P',
        seriesTitle: 'O Rei Eterno',
        seasonNumber: 1,
        episodeNumber: 3,
      },
    ],
    { tmdbSeasonEpisodeCounts: { 1: 4 } }
  );

  assert.equal(group.episodeCount, 2);
  assert.equal(group.episodes[0].item.id, 'ep1-1080');
  assert.equal(group.completeness?.duplicateRemovedCount, 1);
  assert.equal(group.completeness?.hasMissingEpisodes, true);
  assert.deepEqual(
    group.completeness?.missingEpisodes.map((m) => m.episodeNumber),
    [2, 4]
  );

  // Clean episode titles never repeat the series title
  assert.equal(formatCleanEpisodeTitle(group.episodes[0], 'O Rei Eterno'), 'O Portal Entre Mundos');
  assert.equal(formatCleanEpisodeTitle(group.episodes[1], 'O Rei Eterno'), 'Episódio 3');

  // 2. Demo hub entry "Uma Loja para Assassinos" intentionally detects missing Ep. 03
  const hubEntries = getDemoHubEntries(DEMO_HUB_CHANNEL_ID);
  const killerShop = resolveDemoHubEntry(hubEntries[2].id);
  assert.ok(killerShop);
  const killerGroup = createSeriesGroupFromItems(killerShop.episodes);
  assert.equal(killerGroup.completeness?.hasMissingEpisodes, true);
  assert.deepEqual(
    killerGroup.completeness?.missingEpisodes.map((m) => m.episodeNumber),
    [3]
  );

  // 3. Hub merge merges resolved episodes without duplicating direct items
  const merged = mergeHubItemsIntoCatalog([killerShop.episodes[0]], [killerShop]);
  assert.equal(merged.length, killerShop.episodes.length);

  // 4. TMDB synopsis preference and detail/season payload mappers
  assert.equal(
    shouldPreferTmdbSynopsis(
      'Reprodução direta sob demanda.',
      'Uma história envolvente sobre dois mundos paralelos conectados por um portal.',
      false
    ),
    true
  );
  assert.equal(
    shouldPreferTmdbSynopsis('Sinopse editada manualmente pelo usuário.', 'Qualquer sinopse longa do TMDB.', true),
    false
  );

  const details = mapTmdbDetailsPayload(
    {
      id: 9912,
      name: 'O Rei Eterno',
      first_air_date: '2020-04-17',
      overview: 'Um imperador coreano atravessa um portal para outro universo.',
      poster_path: '/poster.jpg',
      backdrop_path: '/backdrop.jpg',
      genres: [{ id: 18, name: 'Drama' }],
      seasons: [{ season_number: 1, episode_count: 16 }],
      credits: {
        cast: [
          { name: 'Lee Min-ho', character: 'Lee Gon', profile_path: '/actor1.jpg' },
        ],
      },
    },
    'tv'
  );
  assert.ok(details);
  assert.equal(details.seasonEpisodeCounts[1], 16);
  assert.equal(details.cast[0].name, 'Lee Min-ho');
  assert.equal(details.cast[0].profileUrl, 'https://image.tmdb.org/t/p/w185/actor1.jpg');

  const season = mapTmdbSeasonPayload(
    {
      episodes: [
        {
          episode_number: 1,
          name: 'O Dia em que o Rei Chegou',
          overview: 'Lee Gon descobre a passagem.',
          still_path: '/still1.jpg',
          runtime: 70,
        },
      ],
    },
    9912,
    1
  );
  assert.equal(season.expectedEpisodeCount, 1);
  assert.equal(season.episodesByNumber[1].title, 'O Dia em que o Rei Chegou');
  assert.equal(season.episodesByNumber[1].runtimeSeconds, 4200);

  // 5. Bare "EP 10" or "Ep 12" titles extract series name from fileName so duplicates merge
  const { parseSeriesEpisodeInfo } = await import('./streamingCatalog');
  const planktonA = parseSeriesEpisodeInfo('Mr Plankton S01e10 - Dramaday Me', 'Mr. Plankton S01e10 - Dramaday.Me.mp4');
  const planktonB = parseSeriesEpisodeInfo('EP 10', 'Mr_ Plankton_S01E10_Episódio 10_x264.mp4');
  assert.equal(planktonA.seriesTitle, 'Mr Plankton');
  assert.equal(planktonB.seriesTitle, 'Mr Plankton');
  assert.equal(planktonB.episodeNumber, 10);

  const finalTable = parseSeriesEpisodeInfo('Ep 12', 'FinalTable12_x264.mp4');
  assert.equal(finalTable.seriesTitle, 'FinalTable');
  assert.equal(finalTable.episodeNumber, 12);

  // 6. Fansub stripping, synopsis fallback, category normalization, and intro card merging
  const taledKing = parseSeriesEpisodeInfo(
    'TALED FANSUB - King the Land EP 16',
    'TALED FANSUB - King the Land EP 16.mp4'
  );
  assert.equal(taledKing.seriesTitle, 'King the Land');
  assert.equal(taledKing.episodeNumber, 16);

  const mrSunshineNum = parseSeriesEpisodeInfo('01', '01.mp4', 'Mr. Sunshine - Episódio 01');
  assert.equal(mrSunshineNum.isEpisode, true);
  assert.equal(mrSunshineNum.seriesTitle, 'Mr Sunshine');
  assert.equal(mrSunshineNum.episodeNumber, 1);

  const namelessEp11 = parseSeriesEpisodeInfo('video-3047', 'video-3047.mp4', 'Episódio 11');
  assert.equal(namelessEp11.isEpisode, true);
  assert.equal(namelessEp11.episodeNumber, 11);

  const { extractCategoryTags, groupStreamingDisplayEntries } = await import('./streamingCatalog');
  assert.deepEqual(extractCategoryTags('Legendado ( Final)'), ['Legendado (Final)']);

  const groupedAlias = groupStreamingDisplayEntries([
    {
      ...baseItem,
      id: 'intro-finaltable',
      messageId: 100,
      title: 'video-3022',
      fileName: 'video-3022.mp4',
      synopsis:
        '🎬 Final Table / A Mesa Final 🎭Gêneros: Drama, Culinária 📑 Sinopse: Chefs competem pelo título nacional.',
      coverUrl: '/api/streaming/cover/5001/99',
      backdropUrl: '/api/streaming/cover/5001/99',
      sizeBytes: 1000,
    },
    {
      ...baseItem,
      id: 'ft-ep1',
      messageId: 101,
      title: 'A Mesa Final S01E01 Episódio 1',
      fileName: 'A Mesa Final_S01E01_Episódio 1.mp4',
      synopsis: 'Episódio 01',
      coverUrl: '/api/streaming/cover/5001/101',
      sizeBytes: 100_000,
    },
    {
      ...baseItem,
      id: 'ft-ep12',
      messageId: 102,
      title: 'Ep 12',
      fileName: 'FinalTable12_x264.mp4',
      synopsis: 'Transmitido diretamente do seu canal privado no Telegram.',
      coverUrl: '/api/streaming/cover/5001/102',
      sizeBytes: 100_000,
    },
  ]);
  assert.equal(groupedAlias.length, 1);
  assert.equal(groupedAlias[0].kind, 'series');
  if (groupedAlias[0].kind === 'series') {
    assert.equal(groupedAlias[0].title, 'Final Table');
    assert.equal(groupedAlias[0].episodeCount, 2);
    assert.equal(groupedAlias[0].coverUrl, '/api/streaming/cover/5001/99');
    assert.equal(groupedAlias[0].synopsis, 'Chefs competem pelo título nacional.');
    assert.deepEqual(groupedAlias[0].categories, ['Drama', 'Culinária']);
    assert.equal(groupedAlias[0].completeness?.hasMissingEpisodes, true);
  }

  // 7. Clean episode titles strip punctuation-normalized series titles and merge "AnimesCX 24 HD COMPACT"
  assert.equal(
    formatCleanEpisodeTitle(
      {
        episodeNumber: 1,
        seriesTitle: 'Mr. Plankton',
        item: {
          ...baseItem,
          id: 'plankton-1',
          messageId: 201,
          title: 'Mr Plankton S01e01 - Dramaday Me',
          fileName: 'Mr. Plankton S01e01 - Dramaday.Me.mp4',
          sizeBytes: 100_000,
        },
      },
      'Mr. Plankton'
    ),
    'Episódio 1'
  );

  const mrSunshine24 = parseSeriesEpisodeInfo(
    'AnimesCX 24 HD COMPACT',
    'AnimesCX_24_HD_COMPACT.mp4',
    'Mr. Sunshine 24 (Final)'
  );
  assert.equal(mrSunshine24.isEpisode, true);
  assert.equal(mrSunshine24.seriesTitle, 'Mr Sunshine');
  assert.equal(mrSunshine24.episodeNumber, 24);
});

test('windowsMount builds safe rclone config, mount args, Windows Explorer scripts, and persists webDavPassword', async () => {
  const os = await import('node:os');
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { PersistentSessionStore } = await import('./sessionStore');
  const { obscureRclonePassword } = await import('./rcloneObscure');
  const {
    buildRcloneConfig,
    buildRcloneMountArgs,
    buildWindowsMountPowerShellScript,
    buildWindowsLauncherBatchScript,
    detectWindowsMountDependencies,
  } = await import('./windowsMount');

  const obscured = obscureRclonePassword('MinhaSenhaSegura123');
  const conf = buildRcloneConfig({
    port: 3000,
    username: 'teledisco',
    obscuredPassword: obscured,
  });
  assert.ok(conf.includes('[teledisco]'));
  assert.ok(conf.includes('type = webdav'));
  assert.ok(conf.includes('url = http://127.0.0.1:3000/webdav/'));
  assert.ok(conf.includes(`pass = ${obscured}`));

  const args = buildRcloneMountArgs({
    configPath: '/tmp/rclone.conf',
    driveLetter: 't:',
    cacheDir: '/tmp/teledisco-cache',
    cacheMaxSizeGb: 15,
  });
  assert.equal(args[0], 'mount');
  assert.equal(args[1], 'teledisco:');
  assert.equal(args[2], 'T:');
  assert.ok(args.includes('--vfs-cache-mode'));
  assert.ok(args.includes('full'));
  assert.ok(args.includes('15G'));
  assert.ok(args.includes('--network-mode'));

  assert.throws(() =>
    buildRcloneMountArgs({
      configPath: '/tmp/rclone.conf',
      driveLetter: 'C',
      cacheDir: '/tmp/teledisco-cache',
      cacheMaxSizeGb: 10,
    })
  );
  assert.throws(() =>
    buildRcloneMountArgs({
      configPath: '/tmp/rclone.conf',
      driveLetter: 'T',
      cacheDir: 'T:\\cache',
      cacheMaxSizeGb: 10,
    })
  );

  // Linux POSIX cacheDir safely falls back to %LOCALAPPDATA% in generated Windows PowerShell script
  const psScript = buildWindowsMountPowerShellScript({
    port: 3000,
    driveLetter: 'T',
    username: 'teledisco',
    obscuredPassword: obscured,
    cacheMaxSizeGb: 10,
    cacheDir: '/tmp/teledisco-cache',
  });
  assert.ok(psScript.includes('WinFsp.WinFsp'));
  assert.ok(psScript.includes('Rclone.Rclone'));
  assert.ok(psScript.includes('Join-Path $env:LOCALAPPDATA "TeleDisco\\cache"'));
  assert.ok(psScript.includes('& $rcloneExe mount teledisco: "T:"'));

  const batScript = buildWindowsLauncherBatchScript({ port: 3000, driveLetter: 'Z' });
  assert.ok(batScript.includes('(Z:\\)'));
  assert.ok(batScript.includes('montar-teledisco-windows.ps1'));

  const deps = detectWindowsMountDependencies('linux');
  assert.equal(deps.isWindows, false);
  assert.equal(deps.nativeMountSupported, false);

  // Encrypted session store preserves webDavPassword across restarts
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teledisco-winmount-'));
  try {
    const store = new PersistentSessionStore({ dataDir: tmpDir, secret: 'unit-test-secret' });
    store.save({ webDavPassword: 'PersistedWebDavSecret99' });
    const reloaded = new PersistentSessionStore({ dataDir: tmpDir, secret: 'unit-test-secret' }).load();
    assert.equal(reloaded?.webDavPassword, 'PersistedWebDavSecret99');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
