import { Check, Copy, Link2, Star } from 'lucide-react';
import { useState } from 'react';
import { extractPromptVariables, parseBodyPreview } from '../../core/promptParser';
import type { PromptItem, StatusTone } from '../../core/promptVaultTypes';
import { StatusGlyph } from './StatusGlyph';

interface PromptCardProps {
  item: PromptItem;
  tone: StatusTone;
  isDragging?: boolean;
  onOpen: (item: PromptItem) => void;
  onCopy: (item: PromptItem) => Promise<void>;
  onToggleFavorite: (item: PromptItem) => void;
  onDragStart?: (itemId: string) => void;
  onDragEnd?: () => void;
}

const KIND_LABELS: Record<PromptItem['kind'], string> = {
  prompt: 'Prompt',
  note: 'Nota',
  snippet: 'Snippet',
  resource: 'Recurso',
};

export function PromptCard({
  item,
  tone,
  isDragging = false,
  onOpen,
  onCopy,
  onToggleFavorite,
  onDragStart,
  onDragEnd,
}: PromptCardProps) {
  const [copied, setCopied] = useState(false);
  const { bullets, paragraphs } = parseBodyPreview(item.content);
  const vars = extractPromptVariables(item.content);

  const handleCopyClick = async () => {
    await onCopy(item);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <article
      draggable={Boolean(onDragStart)}
      onDragStart={(e) => {
        if (!onDragStart) return;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', item.id);
        onDragStart(item.id);
      }}
      onDragEnd={() => onDragEnd?.()}
      className={`group relative rounded-2xl border p-4 transition-all duration-150 ${
        isDragging
          ? 'rotate-[0.8deg] scale-[1.01] border-[#000000] bg-[#E9E9E9] opacity-85 shadow-lg'
          : 'border-[#E6E6EC] bg-[#FFFFFF] shadow-[0_1px_2px_rgba(0,0,0,0.03)] hover:border-[#000000]/30 hover:shadow-[0_4px_12px_rgba(0,0,0,0.05)]'
      }`}
    >
      <button
        type="button"
        onClick={() => onOpen(item)}
        aria-label={`Abrir '${item.title}'`}
        className="block w-full rounded-md text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#000000]/40"
      >
        <h3 className="text-[14.5px] font-semibold leading-[1.35] tracking-[-0.015em] text-[#08080A]">
          {item.title}
        </h3>

        {bullets.length > 0 && (
          <ul className="mt-2.5 space-y-1 text-[12.5px] leading-[1.45] text-[#52525A]">
            {bullets.map((b, idx) => (
              <li key={idx} className="flex items-start gap-1.5">
                <span className="mt-[2px] text-[#8C8C96]" aria-hidden="true">
                  •
                </span>
                <span className="line-clamp-2">{b}</span>
              </li>
            ))}
          </ul>
        )}

        {paragraphs.length > 0 && (
          <div className="mt-2.5 space-y-1.5 text-[12.5px] leading-[1.5] text-[#52525A]">
            {paragraphs.map((p, idx) => (
              <p key={idx} className="line-clamp-3">
                {p}
              </p>
            ))}
          </div>
        )}
      </button>

      <div className="mt-3.5 flex items-center justify-between gap-2 pt-0.5">
        <div className="flex min-w-0 items-center gap-2">
          <StatusGlyph tone={tone} size={15} />
          {item.tag ? (
            <span className="truncate rounded-lg border border-[#E6E6EC] bg-[#FAFAFC] px-2 py-0.5 text-[11.5px] font-medium text-[#08080A] whitespace-nowrap">
              {item.tag}
            </span>
          ) : (
            <span className="text-[11.5px] text-[#8C8C96] whitespace-nowrap">
              {KIND_LABELS[item.kind]}
            </span>
          )}
          <span className="hidden items-center gap-1 text-[11px] tabular-nums text-[#8C8C96] sm:inline-flex whitespace-nowrap">
            {vars.length > 0 && <span>· {vars.length} var{vars.length > 1 ? 's' : ''}</span>}
            {item.links.length > 0 && (
              <span className="inline-flex items-center gap-0.5">
                · <Link2 className="h-3 w-3" /> {item.links.length}
              </span>
            )}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => void handleCopyClick()}
            aria-label={`Copiar '${item.title}'`}
            title="Copiar contenido"
            className={`rounded-lg p-1.5 transition-colors ${
              copied
                ? 'bg-[#000000] text-white'
                : 'text-[#52525A] hover:bg-[#FAFAFC] hover:text-[#08080A]'
            }`}
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => onToggleFavorite(item)}
            aria-label={
              item.isFavorite
                ? `Quitar '${item.title}' de favoritos`
                : `Marcar '${item.title}' como favorito`
            }
            aria-pressed={item.isFavorite}
            title={item.isFavorite ? 'Quitar de favoritos' : 'Guardar en favoritos'}
            className={`rounded-lg p-1.5 transition-colors ${
              item.isFavorite
                ? 'text-[#000000]'
                : 'text-[#8C8C96] hover:bg-[#FAFAFC] hover:text-[#08080A]'
            }`}
          >
            <Star className={`h-3.5 w-3.5 ${item.isFavorite ? 'fill-[#000000]' : ''}`} />
          </button>
        </div>
      </div>
    </article>
  );
}
