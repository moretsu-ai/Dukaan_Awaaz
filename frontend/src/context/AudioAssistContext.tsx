import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { api, type SpeechRate, type VoiceGender } from "../lib/api";
import { getLanguageMeta } from "../lib/languages";

export type SpeechSpeed = SpeechRate;
export type SpeakSource = "ui" | "scanner" | "assistant" | "manual";

export interface StepLearnItem {
  title: string;
  hindiHint: string;
}

export const STEP_LEARN_STEPS: readonly StepLearnItem[] = [
  {
    title: "Step 1: Mic dabayein aur bolein",
    hindiHint: 'Bolein: "2 kilo aloo cash mein becha" ya "Khata kholo".',
  },
  {
    title: "Step 2: Aaj ka Munafa & Galla dekhein",
    hindiHint: "Turmeric card par Net Profit aur Cash/UPI/Udhaar live update hota hai.",
  },
  {
    title: "Step 3: Khata aur FIFO Stock sambhalein",
    hindiHint: "Purana batch pehle bikta hai aur Relative Khata double-count nahi hota.",
  },
] as const;

interface StoredAudioPrefs {
  language: string;
  voiceGender: VoiceGender;
  speechSpeed: SpeechSpeed;
  bolkarBataoEnabled: boolean;
  scannerVoiceEnabled: boolean;
  voiceOutputEnabled: boolean;
}

const STORAGE_KEY = "dukaanawaaz_audio_prefs_v1";

function loadStoredPrefs(): StoredAudioPrefs {
  const defaults: StoredAudioPrefs = {
    language: "hi-IN",
    voiceGender: "female",
    speechSpeed: "normal",
    bolkarBataoEnabled: false,
    scannerVoiceEnabled: true,
    voiceOutputEnabled: true,
  };
  if (typeof window === "undefined") return defaults;
  try {
    window.localStorage.removeItem("voiceEngine");
    window.localStorage.removeItem("browserVoiceName");

    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const cleaned: StoredAudioPrefs = {
      language:
        typeof parsed.language === "string" && parsed.language.trim()
          ? parsed.language
          : defaults.language,
      voiceGender: parsed.voiceGender === "male" ? "male" : "female",
      speechSpeed: parsed.speechSpeed === "slow" ? "slow" : "normal",
      bolkarBataoEnabled:
        typeof parsed.bolkarBataoEnabled === "boolean"
          ? parsed.bolkarBataoEnabled
          : defaults.bolkarBataoEnabled,
      scannerVoiceEnabled:
        typeof parsed.scannerVoiceEnabled === "boolean"
          ? parsed.scannerVoiceEnabled
          : defaults.scannerVoiceEnabled,
      voiceOutputEnabled:
        typeof parsed.voiceOutputEnabled === "boolean"
          ? parsed.voiceOutputEnabled
          : defaults.voiceOutputEnabled,
    };
    if ("voiceEngine" in parsed || "browserVoiceName" in parsed) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cleaned));
    }
    return cleaned;
  } catch {
    return defaults;
  }
}

export interface SpeakOverrides {
  language?: string;
  gender?: VoiceGender;
  speed?: SpeechSpeed;
}

interface AudioAssistContextValue {
  bolkarBataoEnabled: boolean;
  setBolkarBataoEnabled: (enabled: boolean) => void;
  scannerVoiceEnabled: boolean;
  setScannerVoiceEnabled: (enabled: boolean) => void;
  voiceOutputEnabled: boolean;
  setVoiceOutputEnabled: (enabled: boolean) => void;
  muted: boolean;
  toggleMute: () => void;
  speechSpeed: SpeechSpeed;
  setSpeechSpeed: (speed: SpeechSpeed) => void;
  language: string;
  setLanguage: (langCode: string) => void;
  voiceGender: VoiceGender;
  setVoiceGender: (gender: VoiceGender) => void;
  armedId: string | null;
  speakingText: string | null;
  offlineToast: string | null;
  isSpeaking: boolean;
  speak: (text: string, overrideLangOrOpts?: string | SpeakOverrides) => void;
  speakIfEnabled: (
    text: string,
    source: SpeakSource,
    overrideLangOrOpts?: string | SpeakOverrides
  ) => void;
  testVoice: (overrides?: SpeakOverrides) => void;
  stopSpeaking: () => void;
  armOrTrigger: (id: string, spokenLabel: string, onAction: () => void) => void;
  clearArmed: () => void;
  stepLearnEnabled: boolean;
  setStepLearnEnabled: (enabled: boolean) => void;
  stepLearnIndex: number;
  stepLearnDismissed: boolean;
  advanceStepLearn: () => void;
  dismissStepLearn: () => void;
  restartStepLearn: () => void;
}

const AudioAssistContext = createContext<AudioAssistContextValue | null>(null);

export function AudioAssistProvider({ children }: { children: React.ReactNode }): JSX.Element {
  const initialPrefs = useMemo(() => loadStoredPrefs(), []);

  const [bolkarBataoEnabled, setBolkarBataoEnabled] = useState<boolean>(
    initialPrefs.bolkarBataoEnabled
  );
  const [scannerVoiceEnabled, setScannerVoiceEnabled] = useState<boolean>(
    initialPrefs.scannerVoiceEnabled
  );
  const [voiceOutputEnabled, setVoiceOutputEnabledState] = useState<boolean>(
    initialPrefs.voiceOutputEnabled
  );
  const [speechSpeed, setSpeechSpeed] = useState<SpeechSpeed>(initialPrefs.speechSpeed);
  const [language, setLanguage] = useState<string>(initialPrefs.language);
  const [voiceGender, setVoiceGender] = useState<VoiceGender>(initialPrefs.voiceGender);

  const [armedId, setArmedId] = useState<string | null>(null);
  const [speakingText, setSpeakingText] = useState<string | null>(null);
  const [offlineToast, setOfflineToast] = useState<string | null>(null);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);

  const [stepLearnEnabled, setStepLearnEnabled] = useState<boolean>(true);
  const [stepLearnIndex, setStepLearnIndex] = useState<number>(0);
  const [stepLearnDismissed, setStepLearnDismissed] = useState<boolean>(false);

  const armTimerRef = useRef<number | null>(null);
  const subtitleTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);

  const muted = !voiceOutputEnabled;

  // Persist all granular voice settings in localStorage
  useEffect(() => {
    if (typeof window === "undefined") return;
    const payload: StoredAudioPrefs = {
      language,
      voiceGender,
      speechSpeed,
      bolkarBataoEnabled,
      scannerVoiceEnabled,
      voiceOutputEnabled,
    };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }, [
    language,
    voiceGender,
    speechSpeed,
    bolkarBataoEnabled,
    scannerVoiceEnabled,
    voiceOutputEnabled,
  ]);

  const cleanupAudioElement = useCallback(() => {
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.src = "";
      audioElRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
  }, []);

  const showOfflineNotice = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setOfflineToast("Voice requires internet connection");
    toastTimerRef.current = window.setTimeout(() => {
      setOfflineToast(null);
      toastTimerRef.current = null;
    }, 3500);
  }, []);

  const clearArmed = useCallback(() => {
    if (armTimerRef.current !== null) {
      window.clearTimeout(armTimerRef.current);
      armTimerRef.current = null;
    }
    setArmedId(null);
  }, []);

  const stopSpeaking = useCallback(() => {
    cleanupAudioElement();
    if (subtitleTimerRef.current !== null) {
      window.clearTimeout(subtitleTimerRef.current);
      subtitleTimerRef.current = null;
    }
    setIsSpeaking(false);
    setSpeakingText(null);
  }, [cleanupAudioElement]);

  const setVoiceOutputEnabled = useCallback(
    (enabled: boolean) => {
      setVoiceOutputEnabledState(enabled);
      if (!enabled) {
        stopSpeaking();
      }
    },
    [stopSpeaking]
  );

  const toggleMute = useCallback(() => {
    setVoiceOutputEnabledState((prev) => {
      const next = !prev;
      if (!next) {
        cleanupAudioElement();
        setIsSpeaking(false);
        setSpeakingText(null);
      }
      return next;
    });
  }, [cleanupAudioElement]);

  const playBackendTts = useCallback(
    (clean: string, overrideLangOrOpts?: string | SpeakOverrides) => {
      const opts: SpeakOverrides =
        typeof overrideLangOrOpts === "string"
          ? { language: overrideLangOrOpts }
          : overrideLangOrOpts ?? {};

      const resolvedLang = opts.language ?? language;
      const resolvedGender = opts.gender ?? voiceGender;
      const resolvedSpeed = opts.speed ?? speechSpeed;

      cleanupAudioElement();
      if (subtitleTimerRef.current !== null) {
        window.clearTimeout(subtitleTimerRef.current);
        subtitleTimerRef.current = null;
      }

      setSpeakingText(clean);

      const controller = new AbortController();
      ttsAbortRef.current = controller;
      setIsSpeaking(true);

      void api
        .synthesizeTts(
          {
            text: clean,
            language: resolvedLang,
            gender: resolvedGender,
            rate: resolvedSpeed,
          },
          controller.signal
        )
        .then((blob) => {
          if (controller.signal.aborted) return;
          const objectUrl = URL.createObjectURL(blob);
          audioUrlRef.current = objectUrl;
          const audio = new Audio(objectUrl);
          audioElRef.current = audio;

          audio.onended = () => {
            cleanupAudioElement();
            setIsSpeaking(false);
            subtitleTimerRef.current = window.setTimeout(() => setSpeakingText(null), 1200);
          };
          audio.onerror = () => {
            cleanupAudioElement();
            setIsSpeaking(false);
            setSpeakingText(null);
            showOfflineNotice();
          };

          void audio.play().catch(() => {
            cleanupAudioElement();
            setIsSpeaking(false);
            setSpeakingText(null);
            showOfflineNotice();
          });
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          cleanupAudioElement();
          setIsSpeaking(false);
          setSpeakingText(null);
          showOfflineNotice();
        });
    },
    [cleanupAudioElement, language, showOfflineNotice, speechSpeed, voiceGender]
  );

  const speakIfEnabled = useCallback(
    (
      text: string,
      source: SpeakSource,
      overrideLangOrOpts?: string | SpeakOverrides
    ) => {
      const clean = text.trim();
      if (!clean) return;

      // Explicit manual Hear / Test Voice always plays via POST /api/tts
      if (source === "manual") {
        playBackendTts(clean, overrideLangOrOpts);
        return;
      }

      // Master Quiet Mode suppresses all automatic speech cleanly
      if (!voiceOutputEnabled) {
        stopSpeaking();
        return;
      }

      // Granular Scanner Voice Readout toggle
      if (source === "scanner" && !scannerVoiceEnabled) {
        return;
      }

      playBackendTts(clean, overrideLangOrOpts);
    },
    [playBackendTts, scannerVoiceEnabled, stopSpeaking, voiceOutputEnabled]
  );

  const speak = useCallback(
    (text: string, overrideLangOrOpts?: string | SpeakOverrides) => {
      speakIfEnabled(text, "assistant", overrideLangOrOpts);
    },
    [speakIfEnabled]
  );

  const testVoice = useCallback(
    (overrides?: SpeakOverrides) => {
      const targetLang = overrides?.language ?? language;
      const meta = getLanguageMeta(targetLang);
      speakIfEnabled(meta.sampleSentence, "manual", overrides);
    },
    [language, speakIfEnabled]
  );

  const armOrTrigger = useCallback(
    (id: string, spokenLabel: string, onAction: () => void) => {
      if (!bolkarBataoEnabled) {
        onAction();
        return;
      }

      if (armedId === id) {
        clearArmed();
        stopSpeaking();
        onAction();
        return;
      }

      clearArmed();
      setArmedId(id);
      speakIfEnabled(`${spokenLabel}. Kholne ke liye dubara dabayein.`, "ui");
      armTimerRef.current = window.setTimeout(() => {
        setArmedId(null);
        armTimerRef.current = null;
      }, 4000);
    },
    [armedId, bolkarBataoEnabled, clearArmed, speakIfEnabled, stopSpeaking]
  );

  const advanceStepLearn = useCallback(() => {
    setStepLearnIndex((prev) => {
      if (prev + 1 >= STEP_LEARN_STEPS.length) {
        setStepLearnDismissed(true);
        return 0;
      }
      return prev + 1;
    });
  }, []);

  const dismissStepLearn = useCallback(() => {
    setStepLearnDismissed(true);
  }, []);

  const restartStepLearn = useCallback(() => {
    setStepLearnEnabled(true);
    setStepLearnIndex(0);
    setStepLearnDismissed(false);
  }, []);

  useEffect(() => {
    return () => {
      cleanupAudioElement();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [cleanupAudioElement]);

  const value = useMemo<AudioAssistContextValue>(
    () => ({
      bolkarBataoEnabled,
      setBolkarBataoEnabled,
      scannerVoiceEnabled,
      setScannerVoiceEnabled,
      voiceOutputEnabled,
      setVoiceOutputEnabled,
      muted,
      toggleMute,
      speechSpeed,
      setSpeechSpeed,
      language,
      setLanguage,
      voiceGender,
      setVoiceGender,
      armedId,
      speakingText,
      offlineToast,
      isSpeaking,
      speak,
      speakIfEnabled,
      testVoice,
      stopSpeaking,
      armOrTrigger,
      clearArmed,
      stepLearnEnabled,
      setStepLearnEnabled,
      stepLearnIndex,
      stepLearnDismissed,
      advanceStepLearn,
      dismissStepLearn,
      restartStepLearn,
    }),
    [
      bolkarBataoEnabled,
      scannerVoiceEnabled,
      voiceOutputEnabled,
      setVoiceOutputEnabled,
      muted,
      toggleMute,
      speechSpeed,
      language,
      voiceGender,
      armedId,
      speakingText,
      offlineToast,
      isSpeaking,
      speak,
      speakIfEnabled,
      testVoice,
      stopSpeaking,
      armOrTrigger,
      clearArmed,
      stepLearnEnabled,
      stepLearnIndex,
      stepLearnDismissed,
      advanceStepLearn,
      dismissStepLearn,
      restartStepLearn,
    ]
  );

  return (
    <AudioAssistContext.Provider value={value}>
      {children}
      {/* Accessible aria-live subtitle / offline notice bar */}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed bottom-24 left-1/2 z-50 flex w-[min(92vw,520px)] -translate-x-1/2 flex-col gap-2 lg:bottom-6"
      >
        {offlineToast && (
          <div className="pointer-events-auto rounded-xl border-2 border-ink bg-amber-100 px-4 py-2.5 text-center text-xs font-extrabold text-ink shadow-tactile">
            {offlineToast}
          </div>
        )}
        {speakingText && (
          <div className="pointer-events-auto flex items-center justify-between gap-3 rounded-xl border-2 border-ink bg-indigoDeep px-4 py-2.5 text-sm font-semibold text-white shadow-tactile">
            <span className="truncate">🔊 {speakingText}</span>
            {bolkarBataoEnabled && armedId && (
              <span className="shrink-0 rounded-md border border-ink bg-turmeric px-2 py-0.5 text-xs font-extrabold text-ink">
                Tap again
              </span>
            )}
          </div>
        )}
      </div>
    </AudioAssistContext.Provider>
  );
}

export function useAudioAssist(): AudioAssistContextValue {
  const ctx = useContext(AudioAssistContext);
  if (!ctx) {
    throw new Error("useAudioAssist must be used within AudioAssistProvider");
  }
  return ctx;
}
