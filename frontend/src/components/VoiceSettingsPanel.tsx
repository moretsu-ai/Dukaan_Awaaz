import { Gauge, Globe, Volume2 } from "lucide-react";
import { StatusTag } from "./StatusTag";
import { TactileCard } from "./TactileCard";
import { useAudioAssist, type SpeechSpeed } from "../context/AudioAssistContext";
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
 * Tactile Ledger Pan-India Voice & Language Switcher powered exclusively by backend POST /api/tts.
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
            <h3 className="flex items-center gap-1.5 text-base font-extrabold text-ink dark:text-[#F8F6F0]">
              <Globe className="h-4 w-4 text-indigoDeep dark:text-[#60A5FA]" />
              Apni Bhasha Chunein • Language
            </h3>
            <p className="text-xs font-medium text-neutral-600 dark:text-[#A3ACBC]">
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
                  active
                    ? "bg-turmeric text-[#111111]"
                    : "bg-cream text-ink hover:bg-white dark:bg-[#242A35] dark:text-[#F8F6F0] dark:hover:bg-[#2D3543]"
                }`}
              >
                <span className="text-sm font-extrabold leading-tight">
                  {lang.nativeLabel}
                </span>
                <span
                  className={`text-[11px] font-semibold ${
                    active ? "text-neutral-800" : "text-neutral-700 dark:text-[#A3ACBC]"
                  }`}
                >
                  {lang.label}
                </span>
              </TactileVoiceButton>
            );
          })}
        </div>
      </TactileCard>

      {/* 2. Voice Gender Toggle (Male / Female) */}
      <TactileCard tone="white" className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-ink dark:text-[#F8F6F0]">
              Voice Selection (Male / Female)
            </h3>
            <p className="text-xs font-medium text-neutral-600 dark:text-[#A3ACBC]">
              HD Pan-India neural voices for {currentLangMeta.label}.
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
                ? "bg-indigoDeep text-white dark:bg-[#2563EB] dark:text-white"
                : "bg-cream text-ink hover:bg-white dark:bg-[#242A35] dark:text-[#F8F6F0] dark:hover:bg-[#2D3543]"
            }`}
          >
            <span className="text-sm font-extrabold">👨 Male Voice</span>
            <span
              className={`mt-0.5 text-xs font-semibold ${
                voiceGender === "male" ? "text-blue-100" : "text-neutral-600 dark:text-[#A3ACBC]"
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
                ? "bg-turmeric text-[#111111]"
                : "bg-cream text-ink hover:bg-white dark:bg-[#242A35] dark:text-[#F8F6F0] dark:hover:bg-[#2D3543]"
            }`}
          >
            <span className="text-sm font-extrabold">👩 Female Voice</span>
            <span
              className={`mt-0.5 text-xs font-semibold ${
                voiceGender === "female" ? "text-neutral-800" : "text-neutral-700 dark:text-[#A3ACBC]"
              }`}
            >
              {currentLangMeta.femaleVoiceLabel}
            </span>
          </TactileVoiceButton>
        </div>
      </TactileCard>

      {/* 3. Speech Speed + Test Voice Button */}
      <TactileCard tone="white" className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-ink dark:text-[#F8F6F0]">
            <Gauge className="h-4 w-4 text-indigoDeep dark:text-[#60A5FA]" />
            Speech Speed &amp; Voice Preview
          </h3>
          <p className="text-xs font-medium text-neutral-600 dark:text-[#A3ACBC]">
            Slow (-18%) ya Normal speed chunein aur awaaz test karein.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border-2 border-ink bg-cream p-1 dark:border-[#E2DDD0] dark:bg-[#242A35]">
            {(["slow", "normal"] as const).map((speed) => (
              <TactileVoiceButton
                key={speed}
                id={`${idPrefix}-speed-${speed}`}
                spokenLabel={`${speed === "slow" ? "Slow" : "Normal"} voice speed`}
                active={speechSpeed === speed}
                onSelect={() => handleSpeedChange(speed)}
                className={`min-h-[42px] rounded-lg px-4 py-1.5 text-xs font-extrabold capitalize shadow-none ${
                  speechSpeed === speed
                    ? "bg-turmeric text-[#111111]"
                    : "border-transparent bg-transparent text-ink dark:text-[#F8F6F0]"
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
