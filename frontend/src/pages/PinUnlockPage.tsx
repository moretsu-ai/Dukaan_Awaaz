import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Delete, KeyRound, Lock, Moon, ShieldCheck, Sparkles, Sun } from "lucide-react";
import { KeylessBanner } from "../components/KeylessBanner";
import { StatusTag } from "../components/StatusTag";
import { TactileCard } from "../components/TactileCard";
import { useAudioAssist } from "../context/AudioAssistContext";
import { useShop } from "../context/ShopContext";
import { useTheme } from "../context/ThemeContext";
import { useTapToSpeak } from "../hooks/useTapToSpeak";
import { ApiError } from "../lib/api";

const KEYPAD_ROWS: readonly (readonly string[])[] = [
  ["1", "2", "3"],
  ["4", "5", "6"],
  ["7", "8", "9"],
  ["CLR", "0", "DEL"],
];

export function PinUnlockPage(): JSX.Element {
  const navigate = useNavigate();
  const { shop, systemStatus, unlockWithPin, backendError, reloadShopAndStatus } = useShop();
  const { speak } = useAudioAssist();
  const { isDark, toggleTheme } = useTheme();

  const [pin, setPin] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shaking, setShaking] = useState<boolean>(false);

  const demoPin = systemStatus?.demo_pin ?? "1234";
  const shopName = shop?.name ?? systemStatus?.demo_shop_name ?? "Gupta Kirana Store";

  const themeTap = useTapToSpeak({
    id: "pin-toggle-theme",
    spokenLabel: isDark ? "Light Ledger mode chalu karein" : "Dark mode chalu karein",
    onAction: toggleTheme,
  });

  const submitPin = useCallback(
    async (candidatePin: string) => {
      if (candidatePin.length !== 4 || submitting) return;
      setSubmitting(true);
      setErrorMsg(null);
      try {
        const ok = await unlockWithPin(candidatePin);
        if (ok) {
          speak(`${shopName} khul gaya hai. Namaste!`);
          navigate("/dashboard", { replace: true });
        }
      } catch (err) {
        const detail =
          err instanceof ApiError
            ? err.message
            : "Galat PIN. Kripya sahi 4-digit PIN daalein (Demo PIN: 1234).";
        setErrorMsg(detail);
        setShaking(true);
        speak("Galat PIN. Kripya dubara koshish karein.");
        window.setTimeout(() => {
          setShaking(false);
          setPin("");
        }, 360);
      } finally {
        setSubmitting(false);
      }
    },
    [navigate, shopName, speak, submitting, unlockWithPin]
  );

  const handleDigit = useCallback(
    (digit: string) => {
      if (submitting) return;
      setErrorMsg(null);
      setPin((prev) => {
        if (prev.length >= 4) return prev;
        const next = prev + digit;
        if (next.length === 4) {
          void submitPin(next);
        }
        return next;
      });
    },
    [submitPin, submitting]
  );

  const handleBackspace = useCallback(() => {
    if (submitting) return;
    setErrorMsg(null);
    setPin((prev) => prev.slice(0, -1));
  }, [submitting]);

  const handleClear = useCallback(() => {
    if (submitting) return;
    setErrorMsg(null);
    setPin("");
  }, [submitting]);

  const handleFillDemoPin = useCallback(() => {
    setErrorMsg(null);
    setPin(demoPin);
    void submitPin(demoPin);
  }, [demoPin, submitPin]);

  // Keyboard number support (0-9, Backspace, Escape)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key >= "0" && event.key <= "9") {
        handleDigit(event.key);
      } else if (event.key === "Backspace") {
        handleBackspace();
      } else if (event.key === "Escape") {
        handleClear();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleBackspace, handleClear, handleDigit]);

  return (
    <div className="ledger-grid-bg min-h-screen w-full px-4 py-6 sm:py-10">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4">
        {/* Top-right Dark Mode / Light Mode Toggle before unlocking */}
        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={themeTap.onClick}
            aria-label={themeTap.ariaLabel}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border-2 border-ink bg-white px-3.5 text-xs font-extrabold text-ink shadow-tactile-sm hover:bg-turmeric dark:border-[#E2DDD0] dark:bg-[#1B1F27] dark:text-[#F8F6F0] dark:hover:bg-turmeric dark:hover:text-[#111111] ${themeTap.armedClassName}`}
          >
            {isDark ? (
              <>
                <Sun className="h-4 w-4 text-turmeric" />
                <span>Light Ledger</span>
              </>
            ) : (
              <>
                <Moon className="h-4 w-4 text-indigoDeep" />
                <span>Night Mode</span>
              </>
            )}
          </button>
        </div>

        <KeylessBanner />

        {backendError && (
          <TactileCard tone="vermilionSoft" className="p-3.5">
            <p className="text-xs font-bold text-vermilion dark:text-[#F87171]">
              Backend offline: {backendError}
            </p>
            <button
              type="button"
              onClick={() => void reloadShopAndStatus()}
              className="mt-2 rounded-lg border-2 border-ink bg-white px-3 py-1.5 text-xs font-extrabold text-ink shadow-tactile-sm dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
            >
              Retry Connection
            </button>
          </TactileCard>
        )}

        <TactileCard tone="white" className="p-5 sm:p-6">
          {/* Header with uploaded brand logo */}
          <div className="flex flex-col items-center text-center">
            <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl border-2 border-ink bg-[#FFFDF7] p-1.5 shadow-tactile dark:border-[#E2DDD0]">
              <img
                src="/icons/logo.png"
                alt="DukaanAwaaz Logo"
                className="h-full w-full object-contain"
              />
            </div>

            <div className="mt-3 flex items-center gap-2">
              <StatusTag tone="indigo">
                <ShieldCheck className="h-3.5 w-3.5" />
                Owner Privacy Lock
              </StatusTag>
            </div>

            <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-ink dark:text-[#F8F6F0]">
              DukaanAwaaz
            </h1>
            <p className="text-sm font-bold text-neutral-700 dark:text-[#E2DDD0]">{shopName}</p>
            <p className="mt-0.5 text-xs text-neutral-600 dark:text-[#A3ACBC]">
              Apna 4-digit Owner PIN daalein • Enter Owner PIN
            </p>
          </div>

          {/* 4 Bordered PIN Boxes */}
          <div
            className={`mt-5 flex justify-center gap-3 ${shaking ? "animate-da-shake" : ""}`}
            aria-label="4 digit PIN indicator"
          >
            {[0, 1, 2, 3].map((idx) => {
              const filled = idx < pin.length;
              return (
                <div
                  key={idx}
                  className={`flex h-14 w-14 items-center justify-center rounded-xl border-2 border-ink text-2xl font-bold num-mono shadow-tactile-sm transition-colors dark:border-[#E2DDD0] ${
                    filled
                      ? "bg-turmeric text-[#111111]"
                      : "bg-cream text-neutral-400 dark:bg-[#242A35] dark:text-[#6B7280]"
                  }`}
                >
                  {filled ? "●" : "•"}
                </div>
              );
            })}
          </div>

          {errorMsg && (
            <p
              role="alert"
              className="mt-3 rounded-lg border-2 border-ink bg-red-50 px-3 py-2 text-center text-xs font-bold text-vermilion dark:border-[#F87171] dark:bg-[#450A0A] dark:text-[#F87171]"
            >
              {errorMsg}
            </p>
          )}

          {/* 3x4 Tactile Numeric Keypad (56x56px minimum touch targets) */}
          <div className="mt-5 grid grid-cols-3 gap-2.5">
            {KEYPAD_ROWS.flat().map((key) => {
              if (key === "CLR") {
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={handleClear}
                    disabled={submitting}
                    className="tactile-btn flex h-14 items-center justify-center bg-cream text-xs font-extrabold uppercase tracking-wider text-ink dark:bg-[#111318] dark:text-[#A3ACBC]"
                  >
                    Clear
                  </button>
                );
              }
              if (key === "DEL") {
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={handleBackspace}
                    disabled={submitting}
                    aria-label="Backspace"
                    className="tactile-btn flex h-14 items-center justify-center bg-cream text-ink dark:bg-[#111318] dark:text-[#F8F6F0]"
                  >
                    <Delete className="h-5 w-5" />
                  </button>
                );
              }
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleDigit(key)}
                  disabled={submitting}
                  className="tactile-btn flex h-14 items-center justify-center bg-white text-xl font-extrabold text-ink num-mono dark:bg-[#242A35] dark:text-[#F8F6F0]"
                >
                  {key}
                </button>
              );
            })}
          </div>

          {submitting && (
            <p className="mt-3 text-center text-xs font-bold text-indigoDeep dark:text-[#60A5FA]">
              PIN verify ho raha hai...
            </p>
          )}
        </TactileCard>

        {/* Rule 1: Clean, high-visibility Demo Helper Card + 1-Tap Fill Demo PIN */}
        <TactileCard tone="turmeric" className="p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-[#111111]">
                <KeyRound className="h-4 w-4" />
                Evaluator &amp; Demo Quick Unlock
              </p>
              <p className="mt-1 text-sm font-extrabold text-[#111111]">
                Demo Shop: {shopName} • Demo PIN:{" "}
                <span className="rounded border border-[#111111] bg-white px-1.5 py-0.5 text-[#111111] num-mono">
                  {demoPin}
                </span>
              </p>
            </div>
            <Lock className="h-5 w-5 shrink-0 text-[#111111]" />
          </div>

          <button
            type="button"
            onClick={handleFillDemoPin}
            disabled={submitting}
            className="tactile-btn mt-3 flex w-full items-center justify-center gap-2 bg-ink px-4 py-3 text-sm font-extrabold text-turmeric dark:border-[#000000]"
          >
            <KeyRound className="h-4 w-4" />
            Fill Demo PIN ({demoPin})
          </button>
        </TactileCard>

        {/* Secondary CTA to launch Respectful Onboarding Wizard */}
        <button
          type="button"
          onClick={() => navigate("/onboarding")}
          className="tactile-btn flex w-full items-center justify-center gap-2 bg-white px-4 py-3 text-sm font-extrabold text-ink dark:bg-[#1B1F27] dark:text-[#F8F6F0]"
        >
          <Sparkles className="h-4 w-4 text-indigoDeep dark:text-turmeric" />
          + Setup New Shop / Accessibility Wizard
        </button>
      </div>
    </div>
  );
}
