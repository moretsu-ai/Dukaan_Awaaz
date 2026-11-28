import { Cpu, Gauge, Globe, Laptop, Volume2 } from "lucide-react";
import { StatusTag } from "./StatusTag";
import { TactileCard } from "./TactileCard";
import {
  useAudioAssist,
  type SpeechSpeed,
  type VoiceEngine,
} from "../context/AudioAssistContext";
import { useShop } from "../context/ShopContext";
import { useTapToSpeak } from "../hooks/useTapToSpeak";
import type { VoiceGender } from "../lib/api";
import { getLanguageMeta, PAN_INDIA_LANGUAGES } from "../lib/languages";

interface VoiceSettingsPanelProps {
  idPrefix?: string;
  syncToBackend?: boolean;
}

function TactileVoiceButton({
  id,
  spokenLabel,
  active,
  onSelect,
  className = "",
  children,
}: {
  id: string;
  spokenLabel: string;
  active: boolean;
  onSelect: () => void;
  className?: string;
  children: React.ReactNode;
}): JSX.Element {
  const tap = useTapToSpeak({
    id,
    spokenLabel,
    onAction: onSelect,
  });

  return (
    <button
      type="button"
      onClick={tap.onClick}
      aria-label={tap.ariaLabel}
      aria-pressed={active}
      className={`tactile-btn relative min-h-[48px] px-3.5 py-2.5 text-left ${className} ${tap.armedClassName}`}
    >
      {children}
    </button>
  );
}

/**
 * Reusable Tactile Ledger Voice & Language Switcher used in Settings and Onboarding Screen 0.
 */
export function VoiceSettingsPanel({
  idPrefix = "voice-settings",
  syncToBackend = true,
}: VoiceSettingsPanelProps): JSX.Element {
  const { updateAccessibility } = useShop();
  const {
    language,
    setLanguage,
    voiceGender,
    setVoiceGender,
    voiceEngine,
    setVoiceEngine,
    browserVoiceName,
    setBrowserVoiceName,
    availableBrowserVoices,
    speechSpeed,
    setSpeechSpeed,
    testVoice,
  } = useAudioAssist();

  const currentLangMeta = getLanguageMeta(language);

  const handleLanguageChange = (nextCode: string) => {
    setLanguage(nextCode);
    if (syncToBackend) {
      void updateAccessibility({ language: nextCode }).catch(() => {
        // localStorage already updated cleanly
      });
    }
    testVoice({ language: nextCode });
  };

  const handleGenderChange = (nextGender: VoiceGender) => {
    setVoiceGender(nextGender);
    if (syncToBackend) {
      void updateAccessibility({ voice_gender: nextGender }).catch(() => {
        // localStorage already updated cleanly
      });
    }
    testVoice({ gender: nextGender });
  };

  const handleEngineChange = (nextEngine: VoiceEngine) => {
    setVoiceEngine(nextEngine);
    testVoice({ engine: nextEngine });
  };

  const handleSpeedChange = (nextSpeed: SpeechSpeed) => {
    setSpeechSpeed(nextSpeed);
    testVoice({ speed: nextSpeed });
  };

  const testTap = useTapToSpeak({
    id: `${idPrefix}-test-voice`,
    spokenLabel: "Test Voice — Chuni hui awaaz aur bhasha sunne ke liye dabayein",
    onAction: () => testVoice(),
  });

  return (
    <div className="flex flex-col gap-4">
      {/* 1. Pan-India Language Selector (13 Indian Languages) */}
      <TactileCard tone="white" className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-1.5 text-base font-extrabold text-ink">
              <Globe className="h-4 w-4 text-indigoDeep" />
              Apni Bhasha Chunein • Language
            </h3>
            <p className="text-xs font-medium text-neutral-600">
              Switch anytime across 13 Indian languages (saved automatically).
            </p>
          </div>
          <StatusTag tone="cobalt">{currentLangMeta.label}</StatusTag>
        </div>

        <div className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
          {PAN_INDIA_LANGUAGES.map((lang) => {
            const active = language === lang.code;
            return (
              <TactileVoiceButton
                key={lang.code}
                id={`${idPrefix}-lang-${lang.code}`}
                spokenLabel={`${lang.label} bhasha chunein`}
                active={active}
                onSelect={() => handleLanguageChange(lang.code)}
                className={`flex flex-col items-start justify-center ${
                  active ? "bg-turmeric text-ink" : "bg-cream text-ink hover:bg-white"
                }`}
              >
                <span className="text-sm font-extrabold leading-tight">
                  {lang.nativeLabel}
                </span>
                <span className="text-[11px] font-semibold text-neutral-700">
                  {lang.label}
                </span>
              </TactileVoiceButton>
            );
          })}
        </div>
      </TactileCard>

      {/* 2. Male / Female Voice Selection */}
      <TactileCard tone="white" className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-ink">
              Voice Selection (Male / Female)
            </h3>
            <p className="text-xs font-medium text-neutral-600">
              Natural Indian Male &amp; Female neural voices for {currentLangMeta.label}.
            </p>
          </div>
          <StatusTag tone="indigo">
            Active:{" "}
            {voiceGender === "male"
              ? currentLangMeta.maleVoiceLabel
              : currentLangMeta.femaleVoiceLabel}
          </StatusTag>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <TactileVoiceButton
            id={`${idPrefix}-gender-male`}
            spokenLabel={`Male Voice — ${currentLangMeta.maleVoiceLabel}`}
            active={voiceGender === "male"}
            onSelect={() => handleGenderChange("male")}
            className={`flex flex-col justify-center ${
              voiceGender === "male"
                ? "bg-indigoDeep text-white"
                : "bg-cream text-ink hover:bg-white"
            }`}
          >
            <span className="text-sm font-extrabold">👨 Male Voice</span>
            <span
              className={`mt-0.5 text-xs font-semibold ${
                voiceGender === "male" ? "text-blue-100" : "text-neutral-600"
              }`}
            >
              {currentLangMeta.maleVoiceLabel}
            </span>
          </TactileVoiceButton>

          <TactileVoiceButton
            id={`${idPrefix}-gender-female`}
            spokenLabel={`Female Voice — ${currentLangMeta.femaleVoiceLabel}`}
            active={voiceGender === "female"}
            onSelect={() => handleGenderChange("female")}
            className={`flex flex-col justify-center ${
              voiceGender === "female"
                ? "bg-turmeric text-ink"
                : "bg-cream text-ink hover:bg-white"
            }`}
          >
            <span className="text-sm font-extrabold">👩 Female Voice</span>
            <span className="mt-0.5 text-xs font-semibold text-neutral-700">
              {currentLangMeta.femaleVoiceLabel}
            </span>
          </TactileVoiceButton>
        </div>
      </TactileCard>

      {/* 3. Voice Engine Toggle + Device Voice Picker */}
      <TactileCard tone="white" className="p-4 sm:p-5">
        <h3 className="text-base font-extrabold text-ink">Voice Engine</h3>
        <p className="text-xs font-medium text-neutral-600">
          HD Pan-India Neural runs free with zero API keys and falls back offline to Device Voice.
        </p>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <TactileVoiceButton
            id={`${idPrefix}-engine-neural`}
            spokenLabel="HD Pan-India Neural Voice (Free)"
            active={voiceEngine === "neural"}
            onSelect={() => handleEngineChange("neural")}
            className={`flex items-center gap-2.5 ${
              voiceEngine === "neural"
                ? "bg-forest text-white"
                : "bg-cream text-ink hover:bg-white"
            }`}
          >
            <Cpu className="h-5 w-5 shrink-0" />
            <div>
              <p className="text-sm font-extrabold leading-tight">
                HD Pan-India Neural (Free)
              </p>
              <p
                className={`text-[11px] font-semibold ${
                  voiceEngine === "neural" ? "text-green-100" : "text-neutral-600"
                }`}
              >
                Zero-key edge-tts + gTTS fallback
              </p>
            </div>
          </TactileVoiceButton>

          <TactileVoiceButton
            id={`${idPrefix}-engine-browser`}
            spokenLabel="Device Voice — Mac Rishi ya Lekha offline voice"
            active={voiceEngine === "browser"}
            onSelect={() => handleEngineChange("browser")}
            className={`flex items-center gap-2.5 ${
              voiceEngine === "browser"
                ? "bg-indigoDeep text-white"
                : "bg-cream text-ink hover:bg-white"
            }`}
          >
            <Laptop className="h-5 w-5 shrink-0" />
            <div>
              <p className="text-sm font-extrabold leading-tight">
                Device Voice (Mac Rishi / Lekha)
              </p>
              <p
                className={`text-[11px] font-semibold ${
                  voiceEngine === "browser" ? "text-blue-100" : "text-neutral-600"
                }`}
              >
                100% offline browser speech synthesis
              </p>
            </div>
          </TactileVoiceButton>
        </div>

        {voiceEngine === "browser" && (
          <div className="mt-3 rounded-xl border-2 border-ink bg-cream p-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-extrabold text-ink">
                System / Browser Voice ({availableBrowserVoices.length} detected)
              </span>
              <select
                value={browserVoiceName}
                onChange={(e) => {
                  const chosen = e.target.value;
                  setBrowserVoiceName(chosen);
                  testVoice({ engine: "browser", browserVoiceName: chosen });
                }}
                className="h-12 rounded-xl border-2 border-ink bg-white px-3 text-sm font-bold text-ink"
              >
                <option value="">
                  Auto-Pick Best Indian Voice (Rishi / Lekha / Veena)
                </option>
                {availableBrowserVoices.map((v) => (
                  <option key={`${v.name}-${v.lang}`} value={v.name}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </TactileCard>

      {/* 4. Speech Speed + Test Voice Button */}
      <TactileCard tone="white" className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-ink">
            <Gauge className="h-4 w-4 text-indigoDeep" />
            Speech Speed &amp; Voice Preview
          </h3>
          <p className="text-xs font-medium text-neutral-600">
            Slow (-18%) ya Normal speed chunein aur awaaz test karein.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border-2 border-ink bg-cream p-1">
            {(["slow", "normal"] as const).map((speed) => (
              <TactileVoiceButton
                key={speed}
                id={`${idPrefix}-speed-${speed}`}
                spokenLabel={`${speed === "slow" ? "Slow" : "Normal"} voice speed`}
                active={speechSpeed === speed}
                onSelect={() => handleSpeedChange(speed)}
                className={`min-h-[42px] rounded-lg px-4 py-1.5 text-xs font-extrabold capitalize shadow-none ${
                  speechSpeed === speed
                    ? "bg-turmeric text-ink"
                    : "border-transparent bg-transparent text-ink"
                }`}
              >
                {speed}
              </TactileVoiceButton>
            ))}
          </div>

          <button
            type="button"
            onClick={testTap.onClick}
            aria-label={testTap.ariaLabel}
            className={`tactile-btn inline-flex items-center gap-2 bg-vermilion px-4 text-sm font-extrabold text-white ${testTap.armedClassName}`}
          >
            <Volume2 className="h-4 w-4" />
            🔊 Test Voice
          </button>
        </div>
      </TactileCard>
    </div>
  );
}
