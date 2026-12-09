import { useEffect, useState, FormEvent } from 'react';
import { ExternalLink, Link2, Loader2, Play, QrCode, RefreshCw, Smartphone } from 'lucide-react';
import { AppStatePayload } from '../api/client';
import { AuthState } from '../core/types';

interface LoginViewProps {
  state: AppStatePayload;
  busy: boolean;
  onSaveCredentials: (apiId: string, apiHash: string) => Promise<void>;
  onStartQr: () => Promise<void>;
  onCancelQr: () => Promise<void>;
  onStartPhone: (phone: string) => Promise<void>;
  onSubmitPhoneStep: (value: string) => Promise<void>;
  onEnterDemo: () => Promise<void>;
  onReconnectSaved: () => Promise<void>;
  onPairWithCode: (code: string) => Promise<void>;
  initialError?: string | null;
}

export function LoginView({
  state,
  busy,
  onSaveCredentials,
  onStartQr,
  onCancelQr,
  onStartPhone,
  onSubmitPhoneStep,
  onEnterDemo,
  onReconnectSaved,
  onPairWithCode,
  initialError = null,
}: LoginViewProps) {
  const [mode, setMode] = useState<'qr' | 'phone' | 'pair'>('qr');
  const [showApiConfig, setShowApiConfig] = useState(!state.hasSavedCredentials);
  const [apiId, setApiId] = useState(state.savedApiId || '');
  const [apiHash, setApiHash] = useState('');
  const [phone, setPhone] = useState('');
  const [stepValue, setStepValue] = useState('');
  const [pairCodeInput, setPairCodeInput] = useState('');
  const [localError, setLocalError] = useState<string | null>(initialError);

  useEffect(() => {
    if (state.savedApiId && !apiId) {
      setApiId(state.savedApiId);
    }
    if (state.hasSavedCredentials) {
      setShowApiConfig((prev) => (prev && !apiHash ? false : prev));
    }
  }, [state.savedApiId, state.hasSavedCredentials, apiId, apiHash]);

  const handleSaveCreds = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!apiId.trim() || !apiHash.trim()) {
      setLocalError('Preencha API ID e API Hash para salvar.');
      return;
    }
    try {
      await onSaveCredentials(apiId, apiHash);
      setShowApiConfig(false);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Erro ao salvar credenciais.');
    }
  };

  const handlePhoneSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    try {
      await onStartPhone(phone);
      setStepValue('');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Erro ao enviar código.');
    }
  };

  const handleStepSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    try {
      await onSubmitPhoneStep(stepValue);
      setStepValue('');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Erro na verificação.');
    }
  };

  const handlePairCodeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!pairCodeInput.trim()) {
      setLocalError('Digite o código de vinculação gerado no computador.');
      return;
    }
    try {
      await onPairWithCode(pairCodeInput.trim());
      setPairCodeInput('');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Código inválido ou expirado.');
    }
  };

  return (
    <div className="mx-auto w-full max-w-[760px]">
      <div className="border-b border-black/[0.08] pb-6">
        <div className="flex items-baseline justify-between gap-4">
          <h1 className="text-[34px] font-semibold tracking-[-0.035em] text-[#171717] text-balance">
            Central GroupKaia
          </h1>
          <span className="rounded-lg border border-black/[0.08] bg-white px-2.5 py-1 text-[12px] font-medium tabular-nums text-[#6B6B68]">
            Nube · 1 PB
          </span>
        </div>
        <p className="mt-2.5 max-w-[62ch] text-[14px] leading-relaxed text-[#6B6B68]">
          Conecta tu cuenta de Telegram para sincronizar archivos en{' '}
          <strong className="font-semibold text-[#171717]">Almacenamiento</strong> o entra directo al
          panel operativo de Central GroupKaia.
        </p>
      </div>

      {/* Top Mode Toggle + Config Link + Demo Button */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Método de login"
          className="inline-flex flex-wrap rounded-xl border border-black/[0.08] bg-[#F7F7F3] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'qr'}
            onClick={() => {
              setMode('qr');
              setLocalError(null);
            }}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'qr'
                ? 'bg-[#171717] text-white shadow-xs'
                : 'text-[#6B6B68] hover:text-[#171717]'
            }`}
          >
            <QrCode className="h-3.5 w-3.5" />
            QR Code
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'phone'}
            onClick={() => {
              setMode('phone');
              setLocalError(null);
              if (state.qrLogin) void onCancelQr();
            }}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'phone'
                ? 'bg-[#171717] text-white shadow-xs'
                : 'text-[#6B6B68] hover:text-[#171717]'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            Telefone
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'pair'}
            onClick={() => {
              setMode('pair');
              setLocalError(null);
              if (state.qrLogin) void onCancelQr();
            }}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'pair'
                ? 'bg-[#171717] text-white shadow-xs'
                : 'text-[#6B6B68] hover:text-[#171717]'
            }`}
          >
            <Link2 className="h-3.5 w-3.5" />
            Link / Código
          </button>
        </div>

        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => setShowApiConfig((prev) => !prev)}
            className="text-[13px] font-medium text-[#6B6B68] transition-colors hover:text-[#171717] hover:underline whitespace-nowrap shrink-0"
          >
            Configurar API ID/Hash
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onEnterDemo()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.1] bg-white px-3.5 py-1.5 text-[12.5px] font-semibold text-[#171717] shadow-xs transition-colors hover:bg-[#F7F7F3] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Play className="h-3.5 w-3.5 text-[#557044]" />
            Entrar no Modo Demo
          </button>
        </div>
      </div>

      {/* Collapsible API ID/Hash Card */}
      {showApiConfig && (
        <form
          onSubmit={handleSaveCreds}
          className="mt-5 rounded-2xl border border-black/[0.08] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
        >
          <div className="mb-3.5 flex items-center justify-between gap-2">
            <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-[#171717]">
              Credenciais da API do Telegram
            </h2>
            <a
              href="https://my.telegram.org"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[12.5px] text-[#557044] hover:underline"
            >
              my.telegram.org <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[170px_1fr_auto]">
            <div>
              <label htmlFor="login-api-id" className="mb-1.5 block text-[12px] font-medium text-[#6B6B68]">
                API ID
              </label>
              <input
                id="login-api-id"
                type="text"
                value={apiId}
                onChange={(e) => setApiId(e.target.value)}
                placeholder="12345678"
                className="w-full rounded-xl border border-black/[0.1] bg-[#F7F7F3] px-3 py-2 text-[13.5px] tabular-nums text-[#171717] placeholder-[#9D9D99] focus:border-[#557044] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="login-api-hash" className="mb-1.5 block text-[12px] font-medium text-[#6B6B68]">
                API Hash
              </label>
              <input
                id="login-api-hash"
                type="password"
                value={apiHash}
                onChange={(e) => setApiHash(e.target.value)}
                placeholder="32 caracteres hexadecimais"
                className="w-full rounded-xl border border-black/[0.1] bg-[#F7F7F3] px-3 py-2 text-[13.5px] text-[#171717] placeholder-[#9D9D99] focus:border-[#557044] focus:bg-white focus:outline-none"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-[#171717] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#2E2E2B] disabled:opacity-50"
              >
                Salvar
              </button>
            </div>
          </div>
        </form>
      )}

      {(localError || state.lastAuthError) && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-[#C46A52]/35 bg-[#FDF1ED] px-3.5 py-2.5 text-[13px] text-[#9A422B]"
        >
          {localError || state.lastAuthError}
        </div>
      )}

      {state.isRestoringSession && state.authState === AuthState.Connecting ? (
        <div className="mt-5 flex items-center justify-between gap-4 rounded-2xl border border-black/[0.08] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <div className="flex items-center gap-3.5">
            <Loader2 className="h-5 w-5 animate-spin text-[#557044]" />
            <div>
              <h2 className="text-[15.5px] font-semibold tracking-[-0.01em] text-[#171717]">
                Restaurando sessão do Telegram...
              </h2>
              <p className="mt-0.5 text-[13px] text-[#6B6B68]">
                Reconectando automaticamente à sua conta salva sem precisar escanear o QR Code novamente.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onCancelQr()}
            className="shrink-0 rounded-xl border border-black/[0.1] bg-[#F7F7F3] px-3.5 py-2 text-[12.5px] font-medium text-[#171717] hover:bg-[#EFEFEA] disabled:opacity-50"
          >
            Entrar manualmente
          </button>
        </div>
      ) : (
        <>
          {state.hasSavedSessionToReconnect && !state.isRestoringSession && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/[0.08] bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <div>
                <p className="text-[13.5px] font-semibold text-[#171717]">
                  Sessão anterior salva encontrada
                </p>
                <p className="text-[12.5px] text-[#6B6B68]">
                  Tente reconectar sua conta sem precisar gerar um novo QR Code.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setLocalError(null);
                  try {
                    await onReconnectSaved();
                  } catch (err) {
                    setLocalError(err instanceof Error ? err.message : 'Falha ao reconectar.');
                  }
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-[#171717] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#2E2E2B] disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reconectar sessão salva
              </button>
            </div>
          )}

          {/* Unified 2FA Password Card */}
          {state.authState === AuthState.WaitingForTwoFactorPassword && (
            <div className="mt-5 rounded-2xl border border-black/[0.08] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-[#171717]">
                Verificação em duas etapas (2FA)
              </h2>
              <p className="mt-1 text-[13px] text-[#6B6B68]">
                Sua conta do Telegram possui senha em duas etapas configurada.
                {state.twoFactorHint ? ` Dica: "${state.twoFactorHint}".` : ''}
              </p>
              <form onSubmit={handleStepSubmit} className="mt-4">
                <label htmlFor="step-2fa-input" className="mb-2 block text-[12.5px] font-medium text-[#6B6B68]">
                  Senha 2FA
                </label>
                <div className="flex flex-col gap-3 sm:flex-row">
                  <input
                    id="step-2fa-input"
                    type="password"
                    autoFocus
                    value={stepValue}
                    onChange={(e) => setStepValue(e.target.value)}
                    placeholder="Sua senha de nuvem (2FA)"
                    className="flex-1 rounded-xl border border-black/[0.1] bg-[#F7F7F3] px-3.5 py-2.5 text-[13.5px] text-[#171717] placeholder-[#9D9D99] focus:border-[#557044] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-xl bg-[#171717] px-5 py-2.5 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#2E2E2B] disabled:opacity-50"
                  >
                    Confirmar senha
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setStepValue('');
                      setLocalError(null);
                      void onCancelQr();
                    }}
                    className="rounded-xl border border-black/[0.1] bg-[#F7F7F3] px-4 py-2.5 text-[13px] font-medium text-[#171717] hover:bg-[#EFEFEA] disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* QR Code Mode Card */}
          {mode === 'qr' && state.authState !== AuthState.WaitingForTwoFactorPassword && (
            <div className="mt-5 rounded-2xl border border-black/[0.08] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <div className="flex flex-col items-start gap-8 sm:flex-row sm:items-center">
                <div className="flex w-[240px] shrink-0 flex-col gap-3">
                  <div className="flex h-[240px] w-[240px] items-center justify-center rounded-2xl border border-black/[0.08] bg-[#F7F7F3] p-3">
                    {state.qrLogin ? (
                      <img
                        src={state.qrLogin.dataUrl}
                        alt="QR Code de login do Telegram"
                        className="h-full w-full rounded-xl bg-white object-contain p-1 [image-rendering:pixelated]"
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center text-center text-[#171717]">
                        <QrCode className="mb-2 h-16 w-16 text-[#171717]" />
                        <span className="text-[12px] font-medium text-[#6B6B68]">
                          {state.authState === AuthState.Connecting
                            ? 'Conectando ao Telegram...'
                            : 'Clique abaixo para gerar o QR Code'}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setLocalError(null);
                        try {
                          await onStartQr();
                        } catch (err) {
                          setLocalError(err instanceof Error ? err.message : 'Erro ao gerar QR Code.');
                        }
                      }}
                      className="flex-1 rounded-xl bg-[#171717] px-4 py-2.5 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#2E2E2B] disabled:opacity-50"
                    >
                      {busy
                        ? 'Conectando...'
                        : state.qrLogin
                          ? 'Gerar novo QR'
                          : 'Gerar QR Code'}
                    </button>
                    {state.qrLogin && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setLocalError(null);
                          void onCancelQr();
                        }}
                        className="rounded-xl border border-black/[0.1] bg-[#F7F7F3] px-3 py-2.5 text-[13px] font-medium text-[#171717] hover:bg-[#EFEFEA] disabled:opacity-50"
                      >
                        Cancelar
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex-1 border-t border-black/[0.08] pt-5 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-8">
                  <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-[#171717]">
                    Escaneie com o celular
                  </h2>
                  <ol className="mt-4 space-y-3 text-[13.5px] text-[#3F3F3C]">
                    <li className="flex gap-2.5">
                      <span className="font-semibold tabular-nums text-[#557044]">01.</span>
                      <span>Abra o Telegram no seu celular.</span>
                    </li>
                    <li className="flex gap-2.5">
                      <span className="font-semibold tabular-nums text-[#557044]">02.</span>
                      <span>Vá em Configurações → Dispositivos → Conectar Desktop.</span>
                    </li>
                    <li className="flex gap-2.5">
                      <span className="font-semibold tabular-nums text-[#557044]">03.</span>
                      <span>Aponte a câmera para o QR Code ao lado.</span>
                    </li>
                  </ol>
                  <p className="mt-5 text-[12.5px] leading-relaxed text-[#6B6B68]">
                    {state.qrLogin
                      ? 'QR Code oficial MTProto ativo (renovado automaticamente a cada 30s). Aguardando confirmação no celular...'
                      : 'Escaneie com a câmera do Telegram no celular.'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Phone Mode Card */}
          {mode === 'phone' && state.authState !== AuthState.WaitingForTwoFactorPassword && (
            <div className="mt-5 rounded-2xl border border-black/[0.08] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <h2 className="text-[15.5px] font-semibold tracking-[-0.01em] text-[#171717]">Seu número</h2>

              {state.authState !== AuthState.WaitingForVerificationCode ? (
                <form onSubmit={handlePhoneSubmit} className="mt-3">
                  <label htmlFor="phone-input" className="mb-2 block text-[13px] text-[#6B6B68]">
                    Seu número do Telegram (com DDD)
                  </label>
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <input
                      id="phone-input"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+55 11 90000-0000"
                      className="flex-1 rounded-xl border border-black/[0.1] bg-[#F7F7F3] px-3.5 py-2.5 text-[13.5px] tabular-nums text-[#171717] placeholder-[#9D9D99] focus:border-[#557044] focus:bg-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-xl bg-[#171717] px-5 py-2.5 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#2E2E2B] disabled:opacity-50"
                    >
                      Enviar código
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleStepSubmit} className="mt-3">
                  <label htmlFor="step-input" className="mb-2 block text-[13px] text-[#6B6B68]">
                    Código de verificação enviado no seu Telegram (ou SMS)
                  </label>
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <input
                      id="step-input"
                      type="text"
                      autoFocus
                      value={stepValue}
                      onChange={(e) => setStepValue(e.target.value)}
                      placeholder="Digite o código recebido"
                      className="flex-1 rounded-xl border border-black/[0.1] bg-[#F7F7F3] px-3.5 py-2.5 text-[13.5px] tabular-nums text-[#171717] placeholder-[#9D9D99] focus:border-[#557044] focus:bg-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-xl bg-[#171717] px-5 py-2.5 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#2E2E2B] disabled:opacity-50"
                    >
                      Confirmar
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setStepValue('');
                        setLocalError(null);
                        void onCancelQr();
                      }}
                      className="rounded-xl border border-black/[0.1] bg-[#F7F7F3] px-4 py-2.5 text-[13px] font-medium text-[#171717] hover:bg-[#EFEFEA] disabled:opacity-50"
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Mobile Pairing Code Mode Card */}
          {mode === 'pair' && state.authState !== AuthState.WaitingForTwoFactorPassword && (
            <div className="mt-5 rounded-2xl border border-black/[0.08] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <h2 className="text-[15.5px] font-semibold tracking-[-0.01em] text-[#171717]">
                Conectar celular com código
              </h2>
              <p className="mt-1 text-[13px] text-[#6B6B68]">
                No computador conectado, clique em <strong className="font-semibold text-[#171717]">Acessar pelo celular</strong> e digite aqui o código de 8 caracteres (ou abra diretamente o link/QR Code gerado).
              </p>
              <form onSubmit={handlePairCodeSubmit} className="mt-4">
                <label htmlFor="pair-code-input" className="mb-2 block text-[13px] text-[#6B6B68]">
                  Código de vinculação (ex.: ABCD-2345)
                </label>
                <div className="flex flex-col gap-3 sm:flex-row">
                  <input
                    id="pair-code-input"
                    type="text"
                    autoComplete="off"
                    value={pairCodeInput}
                    onChange={(e) => setPairCodeInput(e.target.value.toUpperCase())}
                    placeholder="XXXX-XXXX"
                    className="flex-1 rounded-xl border border-black/[0.1] bg-[#F7F7F3] px-3.5 py-2.5 font-mono text-[15px] tracking-[0.16em] text-[#171717] placeholder-[#9D9D99] focus:border-[#557044] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-xl bg-[#171717] px-5 py-2.5 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#2E2E2B] disabled:opacity-50"
                  >
                    Conectar celular
                  </button>
                </div>
              </form>
            </div>
          )}
        </>
      )}

      {!state.hasSavedCredentials && (
        <p className="mt-4 text-[13px] text-[#6B6B68]">
          Configure seu api_id e api_hash do Telegram para começar, ou clique em{' '}
          <strong className="font-semibold text-[#171717]">Entrar no Modo Demo</strong> para explorar a
          unidade virtual agora.
        </p>
      )}
    </div>
  );
}
