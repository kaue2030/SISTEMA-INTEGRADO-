import { useEffect, useRef } from 'react';
import {
  Bookmark,
  Briefcase,
  Calculator,
  Film,
  HardDrive,
  LayoutGrid,
  RefreshCw,
  ScrollText,
  Settings,
} from 'lucide-react';

export type NavSection =
  | 'Central'
  | 'Unidade'
  | 'Streaming'
  | 'GroupKaia'
  | 'Contabilidad'
  | 'Prompts'
  | 'Sincronizar'
  | 'Opcoes'
  | 'Registro';

export const COMPACT_NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutGrid;
}> = [
  { id: 'Central', label: 'Central', icon: LayoutGrid },
  { id: 'GroupKaia', label: 'GroupKaia', icon: Briefcase },
  { id: 'Contabilidad', label: 'Contabilidad', icon: Calculator },
  { id: 'Prompts', label: 'Prompts', icon: Bookmark },
  { id: 'Unidade', label: 'Nube / Disco', icon: HardDrive },
  { id: 'Streaming', label: 'Streaming', icon: Film },
  { id: 'Sincronizar', label: 'Sincronizar', icon: RefreshCw },
  { id: 'Opcoes', label: 'Opciones', icon: Settings },
  { id: 'Registro', label: 'Registro', icon: ScrollText },
];

interface CompactMenuPopoverProps {
  isOpen: boolean;
  activeSection: NavSection;
  onClose: () => void;
  onSelectSection: (section: NavSection) => void;
  align?: 'left' | 'right';
  theme?: 'light' | 'dark';
  excludeSections?: NavSection[];
}

export function CompactMenuPopover({
  isOpen,
  activeSection,
  onClose,
  onSelectSection,
  align = 'left',
  theme = 'light',
  excludeSections = [],
}: CompactMenuPopoverProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (menuRef.current?.contains(target)) return;
      if (target.closest('[data-compact-menu-trigger="true"]')) return;
      onClose();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const items = COMPACT_NAV_ITEMS.filter((item) => !excludeSections.includes(item.id));
  const isDark = theme === 'dark';

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Menú compacto de módulos"
      className={`absolute top-full z-50 mt-2 w-56 rounded-2xl border p-1.5 shadow-xl ${
        align === 'right' ? 'right-0' : 'left-0'
      } ${
        isDark
          ? 'border-white/12 bg-[#1A1A1D] text-white'
          : 'border-[#E6E6EC] bg-[#FFFFFF] text-[#08080A]'
      }`}
    >
      <div
        className={`px-2.5 pt-1 pb-1.5 text-[10.5px] font-medium tracking-[0.04em] uppercase ${
          isDark ? 'text-zinc-400' : 'text-[#8C8C96]'
        }`}
      >
        Módulos
      </div>

      <nav className="flex flex-col gap-0.5">
        {items.map((item) => {
          const active = activeSection === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              onClick={() => {
                onSelectSection(item.id);
                onClose();
              }}
              aria-current={active ? 'page' : undefined}
              className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] transition-colors whitespace-nowrap ${
                active
                  ? isDark
                    ? 'bg-white text-[#08080A] font-medium'
                    : 'bg-[#08080A] text-white font-medium'
                  : isDark
                    ? 'text-zinc-300 hover:bg-white/10 hover:text-white'
                    : 'text-[#52525A] hover:bg-[#E9E9E9] hover:text-[#08080A]'
              }`}
            >
              <Icon
                className={`h-3.5 w-3.5 shrink-0 ${
                  active
                    ? isDark
                      ? 'text-[#08080A]'
                      : 'text-white'
                    : isDark
                      ? 'text-zinc-400'
                      : 'text-[#8C8C96]'
                }`}
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
