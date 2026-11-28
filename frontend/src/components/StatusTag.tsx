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
  turmeric: "bg-turmeric text-[#111111] border-ink dark:border-[#000000]",
  forest: "bg-forest text-white border-ink dark:bg-[#052E16] dark:text-[#4ADE80] dark:border-[#4ADE80]",
  vermilion: "bg-vermilion text-white border-ink dark:bg-[#450A0A] dark:text-[#F87171] dark:border-[#F87171]",
  cobalt: "bg-cobalt text-white border-ink dark:bg-[#172554] dark:text-[#60A5FA] dark:border-[#60A5FA]",
  amber: "bg-amber text-[#111111] border-ink dark:bg-[#451A03] dark:text-[#FBBF24] dark:border-[#FBBF24]",
  indigo: "bg-indigoDeep text-white border-ink dark:bg-[#172554] dark:text-[#60A5FA] dark:border-[#60A5FA]",
  ink: "bg-ink text-cream border-ink dark:bg-[#242A35] dark:text-[#F8F6F0] dark:border-[#E2DDD0]",
  cream: "bg-cream text-ink border-ink dark:bg-[#242A35] dark:text-[#F8F6F0] dark:border-[#E2DDD0]",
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
