import { useCallback } from "react";
import { useAudioAssist } from "../context/AudioAssistContext";

interface TapToSpeakOptions {
  id: string;
  spokenLabel: string;
  onAction: () => void;
  exempt?: boolean;
}

interface TapToSpeakBinding {
  onClick: () => void;
  isArmed: boolean;
  armedClassName: string;
  ariaLabel: string;
}

/**
 * Wraps any interactive button/card with Bolkar Batao (Tap-1 Speak, Tap-2 Open).
 * Set exempt=true for the primary Vermilion Mic FAB so it always starts listening on 1 tap.
 */
export function useTapToSpeak({
  id,
  spokenLabel,
  onAction,
  exempt = false,
}: TapToSpeakOptions): TapToSpeakBinding {
  const { bolkarBataoEnabled, armedId, armOrTrigger } = useAudioAssist();
  const isArmed = !exempt && bolkarBataoEnabled && armedId === id;

  const onClick = useCallback(() => {
    if (exempt) {
      onAction();
      return;
    }
    armOrTrigger(id, spokenLabel, onAction);
  }, [armOrTrigger, exempt, id, onAction, spokenLabel]);

  return {
    onClick,
    isArmed,
    armedClassName: isArmed ? "bolkar-armed" : "",
    ariaLabel: spokenLabel,
  };
}
