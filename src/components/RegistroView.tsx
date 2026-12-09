import { useState } from 'react';
import { LogEntry } from '../core/types';

interface RegistroViewProps {
  logs: LogEntry[];
  busy: boolean;
  onClearLogs: () => Promise<void>;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString('pt-BR', { hour12: false });
}

export function RegistroView({ logs, busy, onClearLogs }: RegistroViewProps) {
  const [copied, setCopied] = useState(false);

  const formattedLines = logs.map(
    (entry) => `[${formatTime(entry.timestampUtc)}] ${entry.message}`
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formattedLines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  return (
    <div className="grid grid-cols-1 gap-3 text-[#08080A] lg:grid-cols-12">
      {/* Left NOIR Summary Card */}
      <section
        aria-label="Resumen de registro"
        className="flex flex-col justify-between rounded-2xl border border-[#08080A] bg-[#000000] p-5 text-white sm:p-6 lg:col-span-4"
      >
        <div>
          <div className="flex items-center justify-between text-[12px] text-[#8C8C96]">
            <span className="font-medium text-[#FAFAFC]">Registro del Sistema</span>
            <span className="font-mono tabular-nums">Auditoría</span>
          </div>

          <h1 className="mt-4 text-[30px] leading-[1.08] font-semibold tracking-[-0.03em] text-white sm:text-[34px]">
            Registro
          </h1>

          <div className="mt-4 flex items-baseline gap-3">
            <span className="text-[48px] leading-none font-normal tracking-[-0.035em] tabular-nums">
              {formattedLines.length}
            </span>
            <span className="text-[13px] text-[#8C8C96]">
              {formattedLines.length === 1 ? 'evento registrado' : 'eventos registrados'}
            </span>
          </div>
        </div>

        <div className="my-5 flex items-center justify-center" aria-hidden="true">
          <svg width="140" height="140" viewBox="0 0 210 210" fill="none">
            {[0, 1, 2, 3, 4].map((i) => (
              <circle
                key={i}
                cx="105"
                cy="105"
                r={24 + i * 16}
                stroke="white"
                strokeOpacity={0.14 + i * 0.09}
                strokeWidth="0.9"
              />
            ))}
            <circle cx="105" cy="105" r="4" fill="#FFFFFF" />
          </svg>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="rounded-xl bg-[#FFFFFF] px-4 py-2 text-[13px] font-semibold text-[#000000] transition-colors hover:bg-[#E9E9E9]"
          >
            {copied ? 'Copiado!' : 'Copiar logs'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onClearLogs()}
            className="rounded-xl border border-white/20 bg-white/5 px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-white/15 disabled:opacity-50"
          >
            Limpar
          </button>
        </div>
      </section>

      {/* Right BLANC Log Stream Card */}
      <section
        aria-label="Logs sanitizados"
        className="flex min-h-[480px] flex-col rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5 sm:p-6 lg:col-span-8"
      >
        <div className="mb-3 flex items-center justify-between border-b border-[#E6E6EC] pb-3">
          <h2 className="text-[15.5px] font-semibold tracking-[-0.01em] text-[#000000]">
            Actividad reciente
          </h2>
          <span className="text-[11.5px] text-[#8C8C96] tabular-nums">
            Últimos eventos sanitizados
          </span>
        </div>

        <div className="min-h-[380px] flex-1 overflow-auto rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] p-4 font-mono text-[12.5px] leading-relaxed tabular-nums text-[#08080A]">
          {formattedLines.length === 0 ? (
            <p className="text-[#8C8C96]">Nenhum evento registrado.</p>
          ) : (
            <ul className="space-y-1.5">
              {formattedLines.map((line, i) => (
                <li key={i} className="break-words border-b border-[#E6E6EC]/60 pb-1 last:border-b-0">
                  {line}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
