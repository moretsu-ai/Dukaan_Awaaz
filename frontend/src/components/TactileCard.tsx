import React from "react";

export type TactileTone =
  | "white"
  | "cream"
  | "turmeric"
  | "indigo"
  | "vermilionSoft"
  | "forestSoft"
  | "amberSoft"
  | "ink";

const TONE_CLASSES: Record<TactileTone, string> = {
  white: "bg-white text-ink",
  cream: "bg-cream text-ink",
  turmeric: "bg-turmeric text-ink",
  indigo: "bg-indigoDeep text-white",
  vermilionSoft: "bg-red-50 text-ink",
  forestSoft: "bg-green-50 text-ink",
  amberSoft: "bg-amber-50 text-ink",
  ink: "bg-ink text-cream",
};

interface TactileCardProps {
  children: React.ReactNode;
  tone?: TactileTone;
  className?: string;
  onClick?: () => void;
  armed?: boolean;
  ariaLabel?: string;
}

export function TactileCard({
  children,
  tone = "white",
  className = "",
  onClick,
  armed = false,
  ariaLabel,
}: TactileCardProps): JSX.Element {
  const base = `relative rounded-xl border-2 border-ink shadow-tactile ${TONE_CLASSES[tone]} ${
    armed ? "bolkar-armed" : ""
  } ${className}`;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel}
        className={`${base} w-full text-left transition-transform duration-100 hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-0.5 active:translate-y-0.5 active:shadow-tactile-sm`}
      >
        {armed && (
          <span className="absolute -top-3 right-3 z-10 rounded-md border-2 border-ink bg-indigoDeep px-2 py-0.5 text-[11px] font-bold text-white shadow-tactile-sm">
            🔊 Speaking... Tap again to open
          </span>
        )}
        {children}
      </button>
    );
  }

  return <div className={base}>{children}</div>;
}
