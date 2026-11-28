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
export type VoiceEngine = "neural" | "browser";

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
  voiceEngine: VoiceEngine;
  browserVoiceName: string;
  speechSpeed: SpeechSpeed;
}

const STORAGE_KEY = "dukaanawaaz_audio_prefs_v1";

function loadStoredPrefs(): StoredAudioPrefs {
  const defaults: StoredAudioPrefs = {
    language: "hi-IN",
    voiceGender: "female",
    voiceEngine: "neural",
    browserVoiceName: "",
    speechSpeed: "normal",
  };
  if (typeof window === "undefined") return defaults;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<StoredAudioPrefs>;
    return {
      language: typeof parsed.language === "string" && parsed.language ? parsed.language : defaults.language,
      voiceGender: parsed.voiceGender === "male" ? "male" : "female",
      voiceEngine: parsed.voiceEngine === "browser" ? "browser" : "neural",
      browserVoiceName: typeof parsed.browserVoiceName === "string" ? parsed.browserVoiceName : "",
      speechSpeed: parsed.speechSpeed === "slow" ? "slow" : "normal",
    };
  } catch {
    return defaults;
  }
}

export interface SpeakOverrides {
  language?: string;
  gender?: VoiceGender;
  engine?: VoiceEngine;
  speed?: SpeechSpeed;
  browserVoiceName?: string;
}

interface AudioAssistContextValue {
  bolkarBataoEnabled: boolean;
  setBolkarBataoEnabled: (enabled: boolean) => void;
  muted: boolean;
  toggleMute: () => void;
  speechSpeed: SpeechSpeed;
  setSpeechSpeed: (speed: SpeechSpeed) => void;
  language: string;
  setLanguage: (langCode: string) => void;
  voiceGender: VoiceGender;
  setVoiceGender: (gender: VoiceGender) => void;
  voiceEngine: VoiceEngine;
  setVoiceEngine: (engine: VoiceEngine) => void;
  browserVoiceName: string;
  setBrowserVoiceName: (name: string) => void;
  availableBrowserVoices: SpeechSynthesisVoice[];
  armedId: string | null;
  speakingText: string | null;
  isSpeaking: boolean;
  speak: (text: string, overrideLangOrOpts?: string | SpeakOverrides) => void;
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

function selectBestBrowserVoice(
  voices: SpeechSynthesisVoice[],
  targetLang: string,
  gender: VoiceGender,
  preferredName: string
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;

  // 1. Explicit user-selected browser voice
  if (preferredName.trim()) {
    const exactNamed = voices.find((v) => v.name === preferredName);
    if (exactNamed) return exactNamed;
  }

  // 2. Prioritized macOS / OS Indian male & female voices
  const priorityNames =
    gender === "male"
      ? ["rishi (enhanced)", "rishi", "prabhat", "madhur", "hemanth"]
      : ["lekha (enhanced)", "lekha", "veena (enhanced)", "veena", "neerja", "swara", "sangeeta"];

  const prefix = targetLang.split("-")[0].toLowerCase();

  // Prefer matching target language + prioritized name first
  for (const needle of priorityNames) {
    const matchInLang = voices.find(
      (v) => v.name.toLowerCase().includes(needle) && v.lang.toLowerCase().startsWith(prefix)
    );
    if (matchInLang) return matchInLang;
  }

  // For Hindi / Hinglish / Indian English, prioritize Rishi (male) or Lekha/Veena (female)
  if (prefix === "hi" || prefix === "en") {
    for (const needle of priorityNames) {
      const indianMatch = voices.find(
        (v) =>
          v.name.toLowerCase().includes(needle) &&
          (v.lang.toLowerCase().includes("-in") || v.lang.toLowerCase().startsWith("hi"))
      );
      if (indianMatch) return indianMatch;
    }
    for (const needle of priorityNames) {
      const anyMatch = voices.find((v) => v.name.toLowerCase().includes(needle));
      if (anyMatch) return anyMatch;
    }
  }

  // 3. Exact BCP-47 language match
  const exact = voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase());
  if (exact) return exact;

  // 4. Language prefix match
  const prefixMatch = voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
  if (prefixMatch) return prefixMatch;

  // 5. Fallback to Hindi or Indian English
  const hiMatch = voices.find((v) => v.lang.toLowerCase().startsWith("hi"));
  if (hiMatch) return hiMatch;
  const enInMatch = voices.find((v) => v.lang.toLowerCase() === "en-in");
  return enInMatch ?? voices[0];
}

export function AudioAssistProvider({ children }: { children: React.ReactNode }): JSX.Element {
  const initialPrefs = useMemo(() => loadStoredPrefs(), []);

  const [bolkarBataoEnabled, setBolkarBataoEnabled] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(false);
  const [speechSpeed, setSpeechSpeed] = useState<SpeechSpeed>(initialPrefs.speechSpeed);
  const [language, setLanguage] = useState<string>(initialPrefs.language);
  const [voiceGender, setVoiceGender] = useState<VoiceGender>(initialPrefs.voiceGender);
  const [voiceEngine, setVoiceEngine] = useState<VoiceEngine>(initialPrefs.voiceEngine);
  const [browserVoiceName, setBrowserVoiceName] = useState<string>(initialPrefs.browserVoiceName);
  const [availableBrowserVoices, setAvailableBrowserVoices] = useState<SpeechSynthesisVoice[]>([]);

  const [armedId, setArmedId] = useState<string | null>(null);
  const [speakingText, setSpeakingText] = useState<string | null>(null);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);

  const [stepLearnEnabled, setStepLearnEnabled] = useState<boolean>(true);
  const [stepLearnIndex, setStepLearnIndex] = useState<number>(0);
  const [stepLearnDismissed, setStepLearnDismissed] = useState<boolean>(false);

  const armTimerRef = useRef<number | null>(null);
  const subtitleTimerRef = useRef<number | null>(null);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);

  // Persist audio preferences in localStorage
  useEffect(() => {
    if (typeof window === "undefined") return;
    const payload: StoredAudioPrefs = {
      language,
      voiceGender,
      voiceEngine,
      browserVoiceName,
      speechSpeed,
    };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  }, [language, voiceGender, voiceEngine, browserVoiceName, speechSpeed]);

  // Listen to browser speechSynthesis voices
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      voicesRef.current = list;
      setAvailableBrowserVoices(list);
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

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

  const clearArmed = useCallback(() => {
    if (armTimerRef.current !== null) {
      window.clearTimeout(armTimerRef.current);
      armTimerRef.current = null;
    }
    setArmedId(null);
  }, []);

  const stopSpeaking = useCallback(() => {
    cleanupAudioElement();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    if (subtitleTimerRef.current !== null) {
      window.clearTimeout(subtitleTimerRef.current);
      subtitleTimerRef.current = null;
    }
    setIsSpeaking(false);
    setSpeakingText(null);
  }, [cleanupAudioElement]);

  const speakWithBrowser = useCallback(
    (
      clean: string,
      targetLangCode: string,
      targetGender: VoiceGender,
      targetSpeed: SpeechSpeed,
      preferredVoice: string
    ) => {
      const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
      if (!synth) {
        setIsSpeaking(false);
        subtitleTimerRef.current = globalThis.setTimeout(
          () => setSpeakingText(null),
          3200
        ) as unknown as number;
        return;
      }

      try {
        synth.cancel();
        const utterance = new SpeechSynthesisUtterance(clean);
        const ttsLang = getLanguageMeta(targetLangCode).ttsLang;
        utterance.lang = ttsLang;
        utterance.rate = targetSpeed === "slow" ? 0.82 : 1.0;

        const bestVoice = selectBestBrowserVoice(
          voicesRef.current,
          ttsLang,
          targetGender,
          preferredVoice
        );
        if (bestVoice) {
          utterance.voice = bestVoice;
        }

        utterance.onstart = () => setIsSpeaking(true);
        utterance.onend = () => {
          setIsSpeaking(false);
          subtitleTimerRef.current = window.setTimeout(() => setSpeakingText(null), 1200);
        };
        utterance.onerror = () => {
          setIsSpeaking(false);
          subtitleTimerRef.current = window.setTimeout(() => setSpeakingText(null), 1500);
        };

        setIsSpeaking(true);
        window.speechSynthesis.speak(utterance);
      } catch {
        setIsSpeaking(false);
      }
    },
    []
  );

  const speak = useCallback(
    (text: string, overrideLangOrOpts?: string | SpeakOverrides) => {
      const clean = text.trim();
      if (!clean) return;

      const opts: SpeakOverrides =
        typeof overrideLangOrOpts === "string"
          ? { language: overrideLangOrOpts }
          : overrideLangOrOpts ?? {};

      const resolvedLang = opts.language ?? language;
      const resolvedGender = opts.gender ?? voiceGender;
      const resolvedEngine = opts.engine ?? voiceEngine;
      const resolvedSpeed = opts.speed ?? speechSpeed;
      const resolvedBrowserVoice = opts.browserVoiceName ?? browserVoiceName;

      // Cancel any prior audio cleanly
      cleanupAudioElement();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      if (subtitleTimerRef.current !== null) {
        window.clearTimeout(subtitleTimerRef.current);
        subtitleTimerRef.current = null;
      }

      setSpeakingText(clean);

      if (muted) {
        setIsSpeaking(false);
        subtitleTimerRef.current = window.setTimeout(() => setSpeakingText(null), 3500);
        return;
      }

      if (resolvedEngine === "browser") {
        speakWithBrowser(
          clean,
          resolvedLang,
          resolvedGender,
          resolvedSpeed,
          resolvedBrowserVoice
        );
        return;
      }

      // Neural TTS via backend POST /api/tts with automatic browser fallback if offline/503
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
            speakWithBrowser(
              clean,
              resolvedLang,
              resolvedGender,
              resolvedSpeed,
              resolvedBrowserVoice
            );
          };

          void audio.play().catch(() => {
            cleanupAudioElement();
            speakWithBrowser(
              clean,
              resolvedLang,
              resolvedGender,
              resolvedSpeed,
              resolvedBrowserVoice
            );
          });
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          // Seamless offline / 503 fallback to device speechSynthesis
          speakWithBrowser(
            clean,
            resolvedLang,
            resolvedGender,
            resolvedSpeed,
            resolvedBrowserVoice
          );
        });
    },
    [
      browserVoiceName,
      cleanupAudioElement,
      language,
      muted,
      speakWithBrowser,
      speechSpeed,
      voiceEngine,
      voiceGender,
    ]
  );

  const testVoice = useCallback(
    (overrides?: SpeakOverrides) => {
      const targetLang = overrides?.language ?? language;
      const meta = getLanguageMeta(targetLang);
      speak(meta.sampleSentence, overrides);
    },
    [language, speak]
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
      speak(`${spokenLabel}. Kholne ke liye dubara dabayein.`);
      armTimerRef.current = window.setTimeout(() => {
        setArmedId(null);
        armTimerRef.current = null;
      }, 4000);
    },
    [armedId, bolkarBataoEnabled, clearArmed, speak, stopSpeaking]
  );

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      if (next) {
        cleanupAudioElement();
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          window.speechSynthesis.cancel();
        }
        setIsSpeaking(false);
      }
      return next;
    });
  }, [cleanupAudioElement]);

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
    };
  }, [cleanupAudioElement]);

  const value = useMemo<AudioAssistContextValue>(
    () => ({
      bolkarBataoEnabled,
      setBolkarBataoEnabled,
      muted,
      toggleMute,
      speechSpeed,
      setSpeechSpeed,
      language,
      setLanguage,
      voiceGender,
      setVoiceGender,
      voiceEngine,
      setVoiceEngine,
      browserVoiceName,
      setBrowserVoiceName,
      availableBrowserVoices,
      armedId,
      speakingText,
      isSpeaking,
      speak,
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
      muted,
      toggleMute,
      speechSpeed,
      language,
      voiceGender,
      voiceEngine,
      browserVoiceName,
      availableBrowserVoices,
      armedId,
      speakingText,
      isSpeaking,
      speak,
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
      {/* Accessible aria-live subtitle bar when speaking or armed in Bolkar Batao mode */}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed bottom-24 left-1/2 z-50 w-[min(92vw,520px)] -translate-x-1/2 lg:bottom-6"
      >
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
