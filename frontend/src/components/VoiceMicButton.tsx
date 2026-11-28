import { Mic, Square } from "lucide-react";

interface VoiceMicButtonProps {
  isListening?: boolean;
  onClick: () => void;
  size?: "fab" | "md";
  label?: string;
}

/**
 * Primary Vermilion Mic CTA. Always exempt from Bolkar Batao Tap-1 Speak so
 * shopkeepers can start speaking immediately on 1 tap.
 */
export function VoiceMicButton({
  isListening = false,
  onClick,
  size = "fab",
  label = "Speak to DukaanAwaaz",
}: VoiceMicButtonProps): JSX.Element {
  const dimensions = size === "fab" ? "h-[68px] w-[68px]" : "h-14 w-14";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`${dimensions} inline-flex items-center justify-center rounded-full border-2 border-ink bg-vermilion text-white shadow-tactile transition-transform duration-100 hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-0.5 active:translate-y-0.5 active:shadow-tactile-sm dark:border-[#F8F6F0] ${
        isListening ? "ring-4 ring-turmeric" : ""
      }`}
    >
      {isListening ? (
        <Square className="h-6 w-6 fill-current" />
      ) : (
        <Mic className="h-7 w-7 stroke-[2.5]" />
      )}
    </button>
  );
}
