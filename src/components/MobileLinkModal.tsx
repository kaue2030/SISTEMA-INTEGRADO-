import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Link2, RefreshCw, Smartphone, Trash2, X } from 'lucide-react';
import { api } from '../api/client';
import { MobilePairingLink, PairedMobileDevice } from '../core/types';

interface MobileLinkModalProps {
  onClose: () => void;
  onStatusMessage?: (msg: string) => void;
}

function formatTimePt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function MobileLinkModal({ onClose, onStatusMessage }: MobileLinkModalProps) {
  const [link, setLink] = useState<MobilePairingLink | null>(null);
  const [devices, setDevices] = useState<PairedMobileDevice[]>([]);
  const [lanUrls, setLanUrls] = useState<string[]>([]);
  const [customBaseUrl, setCustomBaseUrl] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.origin : ''
  );
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
      const [devRes, linkRes] = await Promise.all([
        api.getMobileDevices(),
        api.createMobileLink(origin),
      ]);
      setDevices(devRes.devices);
      setLanUrls(linkRes.lanUrls);
      setLink(linkRes.link);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao gerar link para celular.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  // Refresh connected devices list every 3s while modal is open so user sees mobile connect live
  useEffect(() => {
    const timer = setInterval(() => {
      void api
        .getMobileDevices()
        .then((res) => setDevices(res.devices))
        .catch(() => {
          // Ignore transient poll errors
        });
    }, 3000);
    return () => clearInterval(timer);
  }, []);

  const handleGenerate = async (overrideBase?: string) => {
    setGenerating(true);
    setError(null);
    try {
      const target = (overrideBase ?? customBaseUrl).trim() || window.location.origin;
      const res = await api.createMobileLink(target);
      setLink(res.link);
      setLanUrls(res.lanUrls);
      onStatusMessage?.(`Link móvel gerado (código ${res.link.pairCode}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'URL inválida para gerar link.');
    } finally {
      setGenerating(false);
    }
  };

  const handleCopyUrl = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.mobileUrl);
      setCopiedUrl(true);
      onStatusMessage?.('Link de acesso móvel copiado.');
      setTimeout(() => setCopiedUrl(false), 2200);
    } catch {
      setError('Não foi possível copiar automaticamente; selecione o link manualmente.');
    }
  };

  const handleCopyCode = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.pairCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleRevoke = async (deviceId: string) => {
    try {
      const res = await api.revokeMobileDevice(deviceId);
      setDevices(res.devices);
      onStatusMessage?.('Dispositivo móvel desconectado.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao desconectar dispositivo.');
    }
  };

  const isLocalHost =
    typeof window !== 'undefined' &&
    ['localhost', '127.0.0.1'].includes(window.location.hostname);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Acessar pelo celular"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-[22px] border border-black/[0.08] bg-[#EFEFEA] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-black/[0.08] bg-[#FCFCFA] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-black/[0.08] bg-[#EEF3EA]">
              <Smartphone className="h-4 w-4 text-[#557044]" />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-[#171717]">
                Acessar pelo celular
              </h2>
              <p className="text-[11.5px] text-[#6B6B68]">
                Escaneie o QR Code ou abra o link no navegador do celular
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de acesso móvel"
            className="rounded-xl border border-black/[0.08] bg-white p-1.5 text-[#6B6B68] hover:text-[#171717]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[#C46A52]/35 bg-[#FDF1ED] px-3.5 py-2.5 text-[12.5px] text-[#9A422B]"
            >
              {error}
            </div>
          )}

          {loading ? (
            <div className="rounded-2xl border border-black/[0.08] bg-white p-10 text-center text-[13px] text-[#6B6B68]">
              Gerando link seguro e QR Code para o celular...
            </div>
          ) : link ? (
            <>
              {/* QR + Direct Link + Quick Code */}
              <div className="grid grid-cols-1 gap-5 rounded-2xl border border-black/[0.08] bg-white p-5 sm:grid-cols-[200px_1fr]">
                <div className="flex flex-col items-center justify-center">
                  <div className="rounded-2xl border border-black/[0.08] bg-[#F7F7F3] p-2.5">
                    <img
                      src={link.qrDataUrl}
                      alt="QR Code para abrir Central GroupKaia no celular"
                      className="h-[172px] w-[172px] rounded-xl bg-white p-1"
                    />
                  </div>
                  <span className="mt-2 text-[11px] tabular-nums text-[#6B6B68]">
                    Expira às {formatTimePt(link.expiresAtUtc)} · uso único
                  </span>
                </div>

                <div className="flex min-w-0 flex-col justify-between gap-4">
                  <div>
                    <div className="text-[12px] font-medium text-[#6B6B68]">
                      Link direto gerado pelo app
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        aria-label="Link direto para celular"
                        value={link.mobileUrl}
                        onClick={(e) => e.currentTarget.select()}
                        className="min-w-0 flex-1 rounded-xl border border-black/[0.1] bg-[#F7F7F3] px-3 py-2 font-mono text-[12px] text-[#171717] focus:border-[#557044] focus:bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleCopyUrl()}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#171717] px-3.5 py-2 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#2E2E2B]"
                      >
                        {copiedUrl ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[#E3F16D]" />
                            <span>Copiado</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copiar link</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* 8-char quick code */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/[0.08] bg-[#F7F7F3] px-3.5 py-2.5">
                    <div>
                      <div className="text-[11px] text-[#6B6B68]">
                        Ou digite este código ao abrir o app no celular
                      </div>
                      <div className="mt-0.5 font-mono text-[18px] font-semibold tracking-[0.18em] text-[#171717]">
                        {link.pairCode}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyCode()}
                      className="inline-flex items-center gap-1 rounded-lg border border-black/[0.1] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#171717] hover:bg-[#EFEFEA]"
                    >
                      {copiedCode ? <Check className="h-3 w-3 text-[#557044]" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedCode ? 'Copiado' : 'Copiar código'}</span>
                    </button>
                  </div>

                  {/* Address selector / Shared URL input */}
                  <div className="space-y-2 border-t border-black/[0.08] pt-3">
                    <label
                      htmlFor="mobile-base-url"
                      className="flex items-center gap-1.5 text-[11.5px] text-[#6B6B68]"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      <span>Endereço do servidor (use a URL compartilhada ou rede local):</span>
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <input
                        id="mobile-base-url"
                        type="url"
                        value={customBaseUrl}
                        onChange={(e) => setCustomBaseUrl(e.target.value)}
                        placeholder="https://..."
                        className="min-w-[180px] flex-1 rounded-xl border border-black/[0.1] bg-[#F7F7F3] px-2.5 py-1.5 font-mono text-[11.5px] text-[#171717] focus:border-[#557044] focus:bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={generating}
                        onClick={() => void handleGenerate()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.1] bg-[#F7F7F3] px-3 py-1.5 text-[12px] font-medium text-[#171717] hover:bg-[#EFEFEA] disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3 w-3 ${generating ? 'animate-spin' : ''}`} />
                        <span>Novo link</span>
                      </button>
                    </div>
                    {isLocalHost && lanUrls.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#6B6B68]">
                        <span>Wi-Fi local:</span>
                        {lanUrls.map((u) => (
                          <button
                            key={u}
                            type="button"
                            onClick={() => {
                              setCustomBaseUrl(u);
                              void handleGenerate(u);
                            }}
                            className="rounded border border-black/[0.1] bg-[#F7F7F3] px-2 py-0.5 font-mono text-[#171717] hover:bg-[#EFEFEA]"
                          >
                            {u}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Connected Mobile Devices */}
              <div className="rounded-2xl border border-black/[0.08] bg-white p-4">
                <div className="mb-2.5 flex items-center justify-between">
                  <h3 className="text-[13.5px] font-semibold text-[#171717]">
                    Celulares conectados ({devices.length})
                  </h3>
                  <span className="text-[11.5px] text-[#6B6B68]">
                    Atualiza automaticamente
                  </span>
                </div>

                {devices.length === 0 ? (
                  <p className="text-[12.5px] text-[#6B6B68]">
                    Nenhum celular conectado no momento. Escaneie o QR Code ou envie o link para abrir Central GroupKaia no telefone.
                  </p>
                ) : (
                  <ul className="divide-y divide-black/[0.06]">
                    {devices.map((dev) => (
                      <li
                        key={dev.id}
                        className="flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-0"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Smartphone className="h-4 w-4 shrink-0 text-[#557044]" />
                          <div className="min-w-0">
                            <div className="truncate text-[13px] font-medium text-[#171717]">
                              {dev.deviceName}
                            </div>
                            <div className="text-[11px] tabular-nums text-[#6B6B68]">
                              Conectado às {formatTimePt(dev.linkedAtUtc)} · ativo às{' '}
                              {formatTimePt(dev.lastSeenAtUtc)}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRevoke(dev.id)}
                          aria-label={`Desconectar ${dev.deviceName}`}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#C46A52]/30 bg-[#FDF1ED] px-2.5 py-1 text-[11.5px] font-medium text-[#9A422B] hover:bg-[#FAE2DA]"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Desconectar</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
