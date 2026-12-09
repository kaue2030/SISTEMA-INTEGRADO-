interface TeleDiscoLogoProps {
  size?: number;
}

export function TeleDiscoLogo({ size = 38 }: TeleDiscoLogoProps) {
  return (
    <div
      className="relative flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/18 bg-[#0A0A0C]"
      style={{
        width: size,
        height: size,
      }}
      aria-hidden="true"
    >
      <img
        src="/assets/aistudio/01-avatar-negro-1080_6c070581.png"
        alt=""
        className="h-full w-full object-cover"
      />
    </div>
  );
}
