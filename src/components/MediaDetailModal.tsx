import { useState } from 'react';
import { ArrowLeft, Check, Film, Pencil, Play, Plus } from 'lucide-react';
import { formatDurationCompact, getItemCategories } from '../core/streamingCatalog';
import { StreamingMediaItem, TmdbCastMember } from '../core/types';

interface MediaDetailModalProps {
  item: StreamingMediaItem;
  relatedItems: StreamingMediaItem[];
  inMyList: boolean;
  onToggleMyList: (id: string) => void;
  onPlay: (item: StreamingMediaItem) => void;
  onSelectRelated: (item: StreamingMediaItem) => void;
  onEditItem?: (item: StreamingMediaItem) => void;
  onClose: () => void;
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

function CastAvatar({ member }: { member: TmdbCastMember }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className="flex w-[112px] shrink-0 flex-col items-center text-center">
      <div className="h-14 w-14 overflow-hidden rounded-full border border-white/15 bg-[#262626]">
        {member.profileUrl && !broken ? (
          <img
            src={member.profileUrl}
            alt={member.name}
            referrerPolicy="no-referrer"
            onError={() => setBroken(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#2B2B2B] to-[#1A1A1A] text-[12px] font-semibold text-white">
            {getInitials(member.name)}
          </div>
        )}
      </div>
      <div className="mt-1.5 w-full truncate text-[12px] font-medium text-white">
        {member.name}
      </div>
      {member.character && (
        <div className="w-full truncate text-[10.5px] text-[#8E8E93]">{member.character}</div>
      )}
    </div>
  );
}

export function MediaDetailModal({
  item,
  relatedItems,
  inMyList,
  onToggleMyList,
  onPlay,
  onSelectRelated,
  onEditItem,
  onClose,
}: MediaDetailModalProps) {
  const [imgBroken, setImgBroken] = useState(false);
  const categories = getItemCategories(item);

  return (
    <section
      aria-label={`Detalhes de ${item.title}`}
      className="min-h-[calc(100vh-64px)] w-full bg-[#141414] text-white"
    >
      {/* Full-Bleed Cinematic Backdrop Hero */}
      <div className="relative min-h-[380px] w-full overflow-hidden bg-[#141414] sm:min-h-[460px] lg:min-h-[500px]">
        {(item.backdropUrl || item.coverUrl) && !imgBroken ? (
          <img
            src={item.backdropUrl || item.coverUrl || ''}
            alt={item.title}
            referrerPolicy="no-referrer"
            onError={() => setImgBroken(true)}
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#2A1012] via-[#181818] to-[#141414]" />
        )}

        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#141414] via-[#141414]/65 to-transparent"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#141414] via-[#141414]/35 to-black/30"
        />

        <div className="relative z-10 flex min-h-[380px] flex-col justify-between px-5 pt-6 pb-10 sm:min-h-[460px] sm:px-10 sm:pt-8 sm:pb-12 lg:min-h-[500px] lg:px-12">
          <div>
            <button
              type="button"
              onClick={onClose}
              aria-label={`Voltar de ${item.title}`}
              className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-black/55 px-3.5 py-1.5 text-[13px] font-medium text-white backdrop-blur-xs transition-colors hover:border-white/50 hover:bg-black/80"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Voltar</span>
            </button>
          </div>

          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-[11px] font-bold tracking-[0.18em] text-[#E5E5E5] uppercase">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-xs bg-[#E50914] text-[10px] font-black text-white">
                T
              </span>
              <span>FILME</span>
            </div>

            <h1 className="mt-1.5 text-[30px] font-extrabold leading-tight tracking-[-0.02em] text-white drop-shadow-md sm:text-[42px] lg:text-[48px]">
              {item.title}
            </h1>

            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onPlay(item)}
                className="inline-flex items-center gap-2 rounded bg-white px-5 py-2.5 text-[14px] font-bold text-black transition-colors hover:bg-white/85"
              >
                <Play className="h-4 w-4 fill-black" />
                <span>Assistir</span>
              </button>

              <button
                type="button"
                onClick={() => onToggleMyList(item.id)}
                className="inline-flex items-center gap-2 rounded border border-white/35 bg-[#2A2A2A]/80 px-4 py-2.5 text-[13.5px] font-semibold text-white transition-colors hover:border-white"
              >
                {inMyList ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                <span>{inMyList ? 'Na Minha Lista' : 'Minha Lista'}</span>
              </button>

              {onEditItem && (
                <button
                  type="button"
                  onClick={() => onEditItem(item)}
                  className="inline-flex items-center gap-1.5 rounded border border-white/25 bg-[#242424]/80 px-3.5 py-2.5 text-[13px] font-medium text-[#E5E5E5] hover:border-white/50 hover:text-white"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Editar</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Full-Width Body */}
      <div className="space-y-8 px-5 pt-4 pb-16 sm:px-10 lg:px-12">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-[1.6fr_1fr]">
            <div>
              <div className="flex flex-wrap items-center gap-2.5 text-[13px] font-medium tabular-nums text-[#BCBCBC]">
                <span className="font-semibold text-[#46D369]">Disponível</span>
                <span>{item.year}</span>
                {item.durationSeconds > 0 && (
                  <span>{formatDurationCompact(item.durationSeconds)}</span>
                )}
                {item.resolution && (
                  <span className="rounded border border-white/30 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                    {item.resolution}
                  </span>
                )}
              </div>

              <p className="mt-3 text-[14px] leading-relaxed text-[#E5E5E5]">
                {item.synopsis}
              </p>
            </div>

            <div className="space-y-2 text-[12.5px] text-[#A3A3A3]">
              <div>
                <span className="text-[#737373]">Gêneros: </span>
                <span className="text-[#E5E5E5]">{categories.join(', ')}</span>
              </div>
              <div>
                <span className="text-[#737373]">Canal: </span>
                <span className="text-[#E5E5E5]">{item.channelTitle}</span>
              </div>
              <div>
                <span className="text-[#737373]">Arquivo: </span>
                <span className="break-all text-[#D4D4D8]">{item.fileName}</span>
              </div>
            </div>
          </div>

          {item.tmdbCast && item.tmdbCast.length > 0 && (
            <div>
              <h3 className="mb-3 text-[14px] font-semibold text-white">Elenco principal</h3>
              <div className="flex gap-3 overflow-x-auto pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {item.tmdbCast.map((member) => (
                  <CastAvatar key={`${member.name}-${member.character || ''}`} member={member} />
                ))}
              </div>
            </div>
          )}

          {relatedItems.length > 0 && (
            <div>
              <h3 className="mb-3 text-[14px] font-semibold text-white">Títulos semelhantes</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {relatedItems.slice(0, 4).map((rel) => (
                  <button
                    key={rel.id}
                    type="button"
                    onClick={() => onSelectRelated(rel)}
                    className="flex items-center gap-3 rounded-lg border border-white/10 bg-[#232323] p-2.5 text-left transition-colors hover:border-white/30 hover:bg-[#2C2C2C]"
                  >
                    <div className="h-16 w-11 shrink-0 overflow-hidden rounded bg-[#141414]">
                      {rel.coverUrl ? (
                        <img
                          src={rel.coverUrl}
                          alt={rel.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <Film className="h-4 w-4 text-[#737373]" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold text-white">
                        {rel.title}
                      </div>
                      <div className="mt-0.5 text-[11.5px] text-[#A3A3A3]">
                        {rel.year} · {getItemCategories(rel).slice(0, 2).join(', ')}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
    </section>
  );
}
