import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Camera, Moon, RotateCcw, Shield, Sparkles, Sun, Volume2, VolumeX } from "lucide-react";
import { StatusTag } from "../components/StatusTag";
import { TactileCard } from "../components/TactileCard";
import { VoiceSettingsPanel } from "../components/VoiceSettingsPanel";
import { useAudioAssist } from "../context/AudioAssistContext";
import { useShop } from "../context/ShopContext";
import { useTheme } from "../context/ThemeContext";
import { useTapToSpeak } from "../hooks/useTapToSpeak";
import { api, type AuditLogEntry } from "../lib/api";

export function SettingsPage(): JSX.Element {
  const navigate = useNavigate();
  const { shop, updateAccessibility, reloadShopAndStatus } = useShop();
  const { theme, setTheme } = useTheme();
  const {
    voiceOutputEnabled,
    setVoiceOutputEnabled,
    scannerVoiceEnabled,
    setScannerVoiceEnabled,
    bolkarBataoEnabled,
    setBolkarBataoEnabled,
    restartStepLearn,
    speakIfEnabled,
  } = useAudioAssist();

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [resetPin, setResetPin] = useState<string>("");
  const [resetStatus, setResetStatus] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getAuditLogs(25)
      .then((logs) => {
        if (active) setAuditLogs(logs);
      })
      .catch(() => {
        // non-blocking
      });
    return () => {
      active = false;
    };
  }, []);

  const handleToggleMasterVoice = () => {
    const next = !voiceOutputEnabled;
    setVoiceOutputEnabled(next);
    if (next) {
      speakIfEnabled("App voice chalu ho gayi hai.", "manual");
    }
  };

  const handleToggleScannerVoice = () => {
    const next = !scannerVoiceEnabled;
    setScannerVoiceEnabled(next);
    if (next && voiceOutputEnabled) {
      speakIfEnabled("Scanner voice readout chalu ho gaya hai.", "ui");
    }
  };

  const handleToggleBolkar = async () => {
    const next = !bolkarBataoEnabled;
    setBolkarBataoEnabled(next);
    speakIfEnabled(
      next ? "Bolkar Batao mode chalu ho gaya." : "Seedha mode chalu ho gaya.",
      "ui"
    );
    try {
      await updateAccessibility({ bolkar_batao_enabled: next });
    } catch {
      // keep local state if offline
    }
  };

  const handleResetDemo = async () => {
    if (resetPin.length !== 4) {
      setResetStatus("Enter 4-digit Owner PIN (Demo: 1234) to reset demo data.");
      return;
    }
    try {
      await api.resetDemoShop(resetPin);
      setResetPin("");
      setResetStatus("Gupta Kirana Store demo data reset cleanly.");
      await reloadShopAndStatus();
      const freshLogs = await api.getAuditLogs(25);
      setAuditLogs(freshLogs);
    } catch (err) {
      setResetStatus(err instanceof Error ? err.message : "Reset failed.");
    }
  };

  const onboardingTap = useTapToSpeak({
    id: "settings-open-onboarding",
    spokenLabel: "Onboarding aur Business Combo Wizard kholein",
    onAction: () => navigate("/onboarding"),
  });

  const masterVoiceTap = useTapToSpeak({
    id: "settings-toggle-master-voice",
    spokenLabel: voiceOutputEnabled
      ? "Master App Voice band karein — Quiet mode chalu karein"
      : "Master App Voice chalu karein",
    onAction: handleToggleMasterVoice,
  });

  const scannerVoiceTap = useTapToSpeak({
    id: "settings-toggle-scanner-voice",
    spokenLabel: scannerVoiceEnabled
      ? "Scanner Voice Readout band karein"
      : "Scanner Voice Readout chalu karein",
    onAction: handleToggleScannerVoice,
  });

  const bolkarTap = useTapToSpeak({
    id: "settings-toggle-bolkar",
    spokenLabel: bolkarBataoEnabled
      ? "Bolkar Batao mode band karein"
      : "Bolkar Batao mode chalu karein",
    onAction: () => void handleToggleBolkar(),
  });

  const stepLearnTap = useTapToSpeak({
    id: "settings-restart-steplearn",
    spokenLabel: "Step-Learn guide dobara shuru karein",
    onAction: restartStepLearn,
  });

  const lightThemeTap = useTapToSpeak({
    id: "settings-theme-light",
    spokenLabel: "Light Ledger mode chunein",
    onAction: () => {
      setTheme("light");
      speakIfEnabled("Light Ledger mode chalu ho gaya.", "ui");
    },
  });

  const darkThemeTap = useTapToSpeak({
    id: "settings-theme-dark",
    spokenLabel: "Night Counter Dark mode chunein",
    onAction: () => {
      setTheme("dark");
      speakIfEnabled("Dark mode chalu ho gaya.", "ui");
    },
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-ink dark:text-[#F8F6F0]">
            Settings, Theme, Voices &amp; Audit Log
          </h2>
          <p className="text-xs font-semibold text-neutral-600 dark:text-[#A3ACBC]">
            {shop?.name ?? "Gupta Kirana Store"} • Owner: {shop?.owner_name ?? "Ramesh Gupta"}
          </p>
        </div>

        <button
          type="button"
          onClick={onboardingTap.onClick}
          aria-label={onboardingTap.ariaLabel}
          className={`tactile-btn inline-flex items-center gap-1.5 bg-turmeric px-4 text-xs font-extrabold text-[#111111] ${onboardingTap.armedClassName}`}
        >
          <Sparkles className="h-4 w-4" />
          Open Onboarding / Business Combo
        </button>
      </div>

      {/* Appearance: Light Ledger vs Dark Mode */}
      <TactileCard tone="white" className="flex flex-col gap-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-1.5 text-base font-extrabold text-ink dark:text-[#F8F6F0]">
              {theme === "dark" ? (
                <Moon className="h-4 w-4 text-turmeric" />
              ) : (
                <Sun className="h-4 w-4 text-amber" />
              )}
              Appearance (Night Counter Mode)
            </h3>
            <p className="text-xs font-medium text-neutral-600 dark:text-[#A3ACBC]">
              Switch between Warm Cream Ledger and high-contrast Dark Mode (thermal receipts always print crisp black-on-white).
            </p>
          </div>
          <StatusTag tone={theme === "dark" ? "indigo" : "turmeric"}>
            {theme === "dark" ? "🌙 Dark Mode" : "☀️ Light Ledger"}
          </StatusTag>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            role="radio"
            aria-checked={theme === "light"}
            onClick={lightThemeTap.onClick}
            aria-label={lightThemeTap.ariaLabel}
            className={`tactile-btn flex min-h-[48px] items-center justify-center gap-2 px-4 text-sm font-extrabold ${
              theme === "light"
                ? "bg-turmeric text-[#111111]"
                : "bg-cream text-ink dark:bg-[#242A35] dark:text-[#F8F6F0]"
            } ${lightThemeTap.armedClassName}`}
          >
            <Sun className="h-4 w-4" />
            <span>☀️ Light Ledger</span>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={theme === "dark"}
            onClick={darkThemeTap.onClick}
            aria-label={darkThemeTap.ariaLabel}
            className={`tactile-btn flex min-h-[48px] items-center justify-center gap-2 px-4 text-sm font-extrabold ${
              theme === "dark"
                ? "bg-indigoDeep text-white dark:bg-[#2563EB] dark:text-white"
                : "bg-cream text-ink dark:bg-[#242A35] dark:text-[#F8F6F0]"
            } ${darkThemeTap.armedClassName}`}
          >
            <Moon className="h-4 w-4" />
            <span>🌙 Dark Mode</span>
          </button>
        </div>
      </TactileCard>

      {/* Grouped Tactile Ledger "Voice & Quiet Controls" */}
      <TactileCard tone="white" className="flex flex-col gap-3.5 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-extrabold text-ink dark:text-[#F8F6F0]">
              Voice &amp; Quiet Controls
            </h3>
            <p className="text-xs font-medium text-neutral-600 dark:text-[#A3ACBC]">
              Control spoken readouts independently without disabling microphone input.
            </p>
          </div>
          <StatusTag tone={voiceOutputEnabled ? "forest" : "amber"}>
            {voiceOutputEnabled ? "Voice Active" : "Quiet Mode"}
          </StatusTag>
        </div>

        {/* 1. Master App Voice */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-ink/15 pt-3 dark:border-[#3E4656]">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-sm font-extrabold text-ink dark:text-[#F8F6F0]">
              {voiceOutputEnabled ? (
                <Volume2 className="h-4 w-4 shrink-0 text-forest dark:text-[#4ADE80]" />
              ) : (
                <VolumeX className="h-4 w-4 shrink-0 text-vermilion dark:text-[#F87171]" />
              )}
              Master App Voice (All Spoken Output)
            </p>
            <p className="text-xs text-neutral-600 dark:text-[#A3ACBC]">
              Turn off for silent counter use; mic input still works
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={voiceOutputEnabled}
            onClick={masterVoiceTap.onClick}
            aria-label={masterVoiceTap.ariaLabel}
            className={`tactile-btn min-h-[48px] min-w-[84px] px-5 text-xs font-extrabold ${
              voiceOutputEnabled
                ? "bg-forest text-white"
                : "bg-red-50 text-vermilion dark:bg-[#450A0A] dark:text-[#F87171]"
            } ${masterVoiceTap.armedClassName}`}
          >
            {voiceOutputEnabled ? "ON" : "OFF"}
          </button>
        </div>

        {/* 2. Scanner Voice Readout */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-ink/15 pt-3 dark:border-[#3E4656]">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-sm font-extrabold text-ink dark:text-[#F8F6F0]">
              <Camera className="h-4 w-4 shrink-0 text-indigoDeep dark:text-[#60A5FA]" />
              Scanner Voice Readout (CV Packet / Bill / Parchi)
            </p>
            <p className="text-xs text-neutral-600 dark:text-[#A3ACBC]">
              Auto-announce product name, MRP, expiry &amp; bill total after scanning
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={scannerVoiceEnabled}
            onClick={scannerVoiceTap.onClick}
            aria-label={scannerVoiceTap.ariaLabel}
            className={`tactile-btn min-h-[48px] min-w-[84px] px-5 text-xs font-extrabold ${
              scannerVoiceEnabled
                ? "bg-indigoDeep text-white dark:bg-[#2563EB]"
                : "bg-cream text-ink dark:bg-[#242A35] dark:text-[#F8F6F0]"
            } ${scannerVoiceTap.armedClassName}`}
          >
            {scannerVoiceEnabled ? "ON" : "OFF"}
          </button>
        </div>

        {/* 3. Bolkar Batao (Tap-to-Hear UI Buttons) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-ink/15 pt-3 dark:border-[#3E4656]">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-sm font-extrabold text-ink dark:text-[#F8F6F0]">
              <Volume2 className="h-4 w-4 shrink-0 text-indigoDeep dark:text-[#60A5FA]" />
              Bolkar Batao (Tap-to-Hear UI Buttons)
            </p>
            <p className="text-xs text-neutral-600 dark:text-[#A3ACBC]">
              Turn off once comfortable with the app for faster 1-tap navigation
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={bolkarBataoEnabled}
            onClick={bolkarTap.onClick}
            aria-label={bolkarTap.ariaLabel}
            className={`tactile-btn min-h-[48px] min-w-[84px] px-5 text-xs font-extrabold ${
              bolkarBataoEnabled
                ? "bg-indigoDeep text-white dark:bg-[#2563EB]"
                : "bg-cream text-ink dark:bg-[#242A35] dark:text-[#F8F6F0]"
            } ${bolkarTap.armedClassName}`}
          >
            {bolkarBataoEnabled ? "ON" : "OFF"}
          </button>
        </div>
      </TactileCard>

      {/* Language, Voice Gender (Male / Female), Speech Speed & Test Voice */}
      <VoiceSettingsPanel idPrefix="settings" syncToBackend />

      {/* Step-Learn Coach */}
      <TactileCard tone="white" className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <p className="text-sm font-extrabold text-ink dark:text-[#F8F6F0]">Step-Learn Coach</p>
          <p className="text-xs text-neutral-600 dark:text-[#A3ACBC]">
            Restart the 3-step interactive helper bar
          </p>
        </div>
        <button
          type="button"
          onClick={stepLearnTap.onClick}
          aria-label={stepLearnTap.ariaLabel}
          className={`tactile-btn bg-white px-4 text-xs font-extrabold text-ink dark:bg-[#242A35] dark:text-[#F8F6F0] ${stepLearnTap.armedClassName}`}
        >
          Restart Step-Learn
        </button>
      </TactileCard>

      {/* PIN-Protected Demo Reset */}
      <TactileCard tone="vermilionSoft" className="p-4">
        <p className="flex items-center gap-1.5 text-sm font-extrabold text-ink dark:text-[#F8F6F0]">
          <RotateCcw className="h-4 w-4 text-vermilion dark:text-[#F87171]" />
          PIN-Protected Demo Shop Reset
        </p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            value={resetPin}
            onChange={(e) => setResetPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
            placeholder="Owner PIN (1234)"
            className="h-12 w-44 rounded-xl border-2 border-ink bg-white px-3 text-sm font-extrabold text-ink num-mono dark:border-[#E2DDD0] dark:bg-[#1B1F27] dark:text-[#F8F6F0] dark:placeholder:text-[#A3ACBC]"
          />
          <button
            type="button"
            onClick={() => void handleResetDemo()}
            className="tactile-btn bg-vermilion px-4 text-xs font-extrabold text-white"
          >
            Reset Demo Data
          </button>
        </div>
        {resetStatus && (
          <p className="mt-2 text-xs font-bold text-ink dark:text-[#F8F6F0]">{resetStatus}</p>
        )}
      </TactileCard>

      {/* Audit Trail */}
      <TactileCard tone="white" className="p-4">
        <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-ink dark:text-[#F8F6F0]">
          <Shield className="h-4 w-4 text-indigoDeep dark:text-[#60A5FA]" />
          Verified Mutation Audit Log ({auditLogs.length})
        </h3>
        <div className="mt-3 flex max-h-64 flex-col gap-2 overflow-y-auto pr-1">
          {auditLogs.map((log) => (
            <div
              key={log.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-ink bg-cream px-3 py-2 text-xs dark:border-[#3E4656] dark:bg-[#242A35]"
            >
              <div className="flex items-center gap-2">
                <StatusTag tone="ink">{log.action}</StatusTag>
                <span className="font-bold text-neutral-700 dark:text-[#F8F6F0]">
                  {log.entity_type} #{log.entity_id ?? "-"} ({log.actor})
                </span>
              </div>
              <span className="text-[11px] font-semibold text-neutral-600 num-mono dark:text-[#A3ACBC]">
                {new Date(log.created_at).toLocaleString("en-IN")}
              </span>
            </div>
          ))}
        </div>
      </TactileCard>
    </div>
  );
}
