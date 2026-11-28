import React from "react";

export type StatusTone =
  | "turmeric"
  | "forest"
  | "vermilion"
  | "cobalt"
  | "amber"
  | "indigo"
  | "ink"
  | "cream";

const STATUS_CLASSES: Record<StatusTone, string> = {
  turmeric: "bg-turmeric text-ink border-ink",
  forest: "bg-forest text-white border-ink",
  vermilion: "bg-vermilion text-white border-ink",
  cobalt: "bg-cobalt text-white border-ink",
  amber: "bg-amber text-ink border-ink",
  indigo: "bg-indigoDeep text-white border-ink",
  ink: "bg-ink text-cream border-ink",
  cream: "bg-cream text-ink border-ink",
};

interface StatusTagProps {
  children: React.ReactNode;
  tone?: StatusTone;
  className?: string;
}

export function StatusTag({
  children,
  tone = "cream",
  className = "",
}: StatusTagProps): JSX.Element {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border-2 px-2.5 py-0.5 text-xs font-extrabold tracking-tight ${STATUS_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
