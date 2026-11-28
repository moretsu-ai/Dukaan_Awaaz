import { useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  BookOpen,
  Languages,
  LayoutDashboard,
  Lock,
  Monitor,
  Moon,
  Package,
  Settings,
  Smartphone,
  Sun,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { BillReceiptModal } from "./BillReceiptModal";
import { KeylessBanner } from "./KeylessBanner";
import { ScannerModal } from "./ScannerModal";
import { StepLearnBar } from "./StepLearnBar";
import { VoiceConsole } from "./VoiceConsole";
import { VoiceMicButton } from "./VoiceMicButton";
import { useAudioAssist } from "../context/AudioAssistContext";
import { useShop } from "../context/ShopContext";
import { useTheme } from "../context/ThemeContext";
import { useTapToSpeak } from "../hooks/useTapToSpeak";
import { getLanguageMeta } from "../lib/languages";

interface NavItem {
  path: string;
  label: string;
  spokenLabel: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: readonly NavItem[] = [
  {
    path: "/dashboard",
    label: "Aaj",
    spokenLabel: "Aaj Dashboard — Munafa aur Galla Cash",
    icon: LayoutDashboard,
  },
  {
    path: "/khata",
    label: "Khata",
    spokenLabel: "Khata — Udhaar aur Ledger",
    icon: BookOpen,
  },
  {
    path: "/stock",
    label: "Stock",
    spokenLabel: "Stock — FIFO Batches aur Expiry Offers",
    icon: Package,
  },
  {
    path: "/translate",
    label: "Bol-Chaal",
    spokenLabel: "Bol-Chaal — Pan India Bhasha Translator",
    icon: Languages,
  },
];

function RailNavButton({
  item,
  active,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  onNavigate: () => void;
}): JSX.Element {
  const Icon = item.icon;
  const tap = useTapToSpeak({
    id: `rail-${item.path}`,
    spokenLabel: item.spokenLabel,
    onAction: onNavigate,
  });

  return (
    <button
      type="button"
      onClick={tap.onClick}
      aria-label={tap.ariaLabel}
      className={`relative flex min-h-[48px] w-full items-center gap-3 rounded-xl border-2 px-3.5 py-2.5 text-left text-sm font-extrabold transition-colors ${
        active
          ? "border-ink bg-turmeric text-ink shadow-tactile-sm"
          : "border-transparent text-cream hover:border-white/25 hover:bg-white/10"
      } ${tap.armedClassName}`}
    >
      <Icon className="h-5 w-5 shrink-0" />
      <span>{item.label}</span>
    </button>
  );
}

function MobileTabButton({
  item,
  active,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  onNavigate: () => void;
}): JSX.Element {
  const Icon = item.icon;
  const tap = useTapToSpeak({
    id: `tab-${item.path}`,
    spokenLabel: item.spokenLabel,
    onAction: onNavigate,
  });

  return (
    <button
      type="button"
      onClick={tap.onClick}
      aria-label={tap.ariaLabel}
      className={`flex min-h-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-1 py-1 text-[11px] font-extrabold ${
        active
          ? "border-2 border-ink bg-turmeric text-[#111111] dark:border-[#000000]"
          : "text-ink dark:text-[#F8F6F0]"
      } ${tap.armedClassName}`}
    >
      <Icon className="h-5 w-5" />
      <span>{item.label}</span>
    </button>
  );
}

export function AppShell(): JSX.Element {
  const location = useLocation();
  const navigate = useNavigate();
  const { shop, lockShop, previewMode, setPreviewMode } = useShop();
  const { language, setLanguage, muted, toggleMute, bolkarBataoEnabled } = useAudioAssist();
  const { isDark, toggleTheme } = useTheme();
  const [voiceSheetOpen, setVoiceSheetOpen] = useState<boolean>(false);

  const langMeta = getLanguageMeta(language);
  const shopName = shop?.name ?? "Gupta Kirana Store";

  const cycleQuickLanguage = () => {
    setLanguage(language === "hi-IN" ? "en-IN" : "hi-IN");
  };

  const handleLock = () => {
    lockShop();
    navigate("/", { replace: true });
  };

  const desktopThemeTap = useTapToSpeak({
    id: "desktop-toggle-theme",
    spokenLabel: isDark ? "Light Ledger mode chalu karein" : "Dark mode chalu karein",
    onAction: toggleTheme,
  });

  const mobileThemeTap = useTapToSpeak({
    id: "mobile-toggle-theme",
    spokenLabel: isDark ? "Light Ledger mode chalu karein" : "Dark mode chalu karein",
    onAction: toggleTheme,
  });

  const isMobilePreviewForced = previewMode === "mobile";

  return (
    <div className="min-h-screen w-full bg-cream text-ink dark:bg-[#111318] dark:text-[#F8F6F0]">
      {/* Desktop Mentor Bar when Mobile Preview is active */}
      {isMobilePreviewForced && (
        <div className="hidden items-center justify-between border-b-2 border-ink bg-ink px-6 py-2.5 text-cream dark:border-[#3E4656] dark:bg-[#0B0D11] lg:flex">
          <div className="flex items-center gap-2 text-xs font-extrabold">
            <Smartphone className="h-4 w-4 text-turmeric" />
            <span>Mobile PWA Live Preview (390px Tactile Frame)</span>
          </div>
          <button
            type="button"
            onClick={() => setPreviewMode("desktop")}
            className="inline-flex items-center gap-2 rounded-lg border-2 border-ink bg-turmeric px-3.5 py-1.5 text-xs font-extrabold text-[#111111] shadow-tactile-sm dark:border-[#000000]"
          >
            <Monitor className="h-4 w-4" />
            Switch to Desktop Cockpit
          </button>
        </div>
      )}

      {/* ====================================================================
          DESKTOP 3-PANE COCKPIT (>=1024px when previewMode === "desktop")
          ==================================================================== */}
      {!isMobilePreviewForced && (
        <div className="hidden min-h-screen w-full lg:grid lg:grid-cols-[220px_minmax(0,1fr)_380px]">
          {/* Left Black Rail (220px) */}
          <aside className="flex flex-col justify-between border-r-2 border-ink bg-ink p-4 text-cream dark:border-[#3E4656] dark:bg-[#0B0D11]">
            <div>
              <div className="flex items-center gap-2.5 border-b border-white/20 pb-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 border-turmeric bg-[#FFFDF7] p-1">
                  <img
                    src="/icons/logo.png"
                    alt="DukaanAwaaz Logo"
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-extrabold text-turmeric">
                    DukaanAwaaz
                  </p>
                  <p className="truncate text-[11px] font-semibold text-neutral-300">
                    {shopName}
                  </p>
                </div>
              </div>

              <nav className="mt-4 flex flex-col gap-1.5" aria-label="Main navigation">
                {NAV_ITEMS.map((item) => (
                  <RailNavButton
                    key={item.path}
                    item={item}
                    active={location.pathname === item.path}
                    onNavigate={() => navigate(item.path)}
                  />
                ))}
              </nav>
            </div>

            <div className="flex flex-col gap-2 border-t border-white/20 pt-4">
              <button
                type="button"
                onClick={() => navigate("/settings")}
                className={`flex min-h-[48px] w-full items-center gap-3 rounded-xl border-2 px-3.5 text-sm font-extrabold ${
                  location.pathname === "/settings"
                    ? "border-ink bg-turmeric text-[#111111]"
                    : "border-white/20 text-cream hover:bg-white/10"
                }`}
              >
                <Settings className="h-4 w-4" />
                Settings &amp; Audit
              </button>

              <button
                type="button"
                onClick={handleLock}
                className="flex min-h-[48px] w-full items-center gap-3 rounded-xl border-2 border-vermilion bg-vermilion/15 px-3.5 text-sm font-extrabold text-red-200 hover:bg-vermilion hover:text-white"
              >
                <Lock className="h-4 w-4" />
                Lock Shop (PIN)
              </button>
            </div>
          </aside>

          {/* Fluid Center Workspace */}
          <div className="flex min-w-0 flex-col bg-cream dark:bg-[#111318]">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink bg-white px-5 py-3 dark:border-[#E2DDD0] dark:bg-[#1B1F27]">
              <div className="flex min-w-0 items-center gap-2">
                <h1 className="truncate text-base font-extrabold text-ink dark:text-[#F8F6F0]">
                  {shopName}
                </h1>
                {bolkarBataoEnabled && (
                  <span className="rounded-md border-2 border-ink bg-indigoDeep px-2 py-0.5 text-[11px] font-extrabold text-white dark:border-[#60A5FA] dark:bg-[#172554] dark:text-[#60A5FA]">
                    🔊 Bolkar Batao ON
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {/* 1-Click Mobile / Desktop Preview Toggle */}
                <button
                  type="button"
                  onClick={() => setPreviewMode("mobile")}
                  className="inline-flex h-11 items-center gap-1.5 rounded-lg border-2 border-ink bg-cream px-3 text-xs font-extrabold text-ink shadow-tactile-sm hover:bg-turmeric dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0] dark:hover:bg-turmeric dark:hover:text-[#111111]"
                  title="Preview Mobile PWA layout"
                >
                  <Smartphone className="h-4 w-4" />
                  Mobile Preview
                </button>

                <button
                  type="button"
                  onClick={cycleQuickLanguage}
                  className="inline-flex h-11 items-center rounded-lg border-2 border-ink bg-white px-3 text-xs font-extrabold text-ink shadow-tactile-sm num-mono dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
                >
                  {langMeta.shortCode}
                </button>

                <button
                  type="button"
                  onClick={desktopThemeTap.onClick}
                  aria-label={desktopThemeTap.ariaLabel}
                  title={isDark ? "Switch to Light Ledger Mode" : "Switch to Dark Mode"}
                  className={`inline-flex h-11 w-11 items-center justify-center rounded-lg border-2 border-ink bg-white text-ink shadow-tactile-sm hover:bg-turmeric dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-turmeric dark:hover:bg-turmeric dark:hover:text-[#111111] ${desktopThemeTap.armedClassName}`}
                >
                  {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </button>

                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={muted ? "Unmute audio assist" : "Mute audio assist"}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-lg border-2 border-ink bg-white text-ink shadow-tactile-sm dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
                >
                  {muted ? (
                    <VolumeX className="h-4 w-4 text-vermilion dark:text-[#F87171]" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
              </div>
            </header>

            <main className="flex-1 overflow-y-auto p-5">
              <div className="mb-4">
                <KeylessBanner />
              </div>
              <StepLearnBar />
              <Outlet />
            </main>
          </div>

          {/* Pinned Right 380px Wispr Flow Voice Console */}
          <aside className="sticky top-0 h-screen border-l-2 border-ink bg-cream dark:border-[#E2DDD0] dark:bg-[#111318]">
            <VoiceConsole enableSpaceHotkey />
          </aside>
        </div>
      )}

      {/* ====================================================================
          MOBILE PWA SHELL (<1024px OR Desktop Mobile Preview Frame)
          ==================================================================== */}
      <div
        className={
          isMobilePreviewForced
            ? "mx-auto my-6 flex h-[844px] w-[390px] max-w-full flex-col overflow-hidden rounded-[28px] border-4 border-ink bg-cream shadow-tactile-lg dark:border-[#E2DDD0] dark:bg-[#111318]"
            : "flex min-h-screen w-full flex-col bg-cream dark:bg-[#111318] lg:hidden"
        }
      >
        {/* Mobile Top Bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-1.5 border-b-2 border-ink bg-white px-2.5 py-2.5 dark:border-[#E2DDD0] dark:bg-[#1B1F27]">
          <div className="flex min-w-0 items-center gap-2">
            <img
              src="/icons/logo.png"
              alt="DukaanAwaaz"
              className="h-9 w-9 shrink-0 rounded-lg border-2 border-ink bg-[#FFFDF7] p-0.5 object-contain dark:border-[#E2DDD0]"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold leading-tight text-ink dark:text-[#F8F6F0]">
                {shopName}
              </p>
              <p className="truncate text-[10px] font-bold text-neutral-600 dark:text-[#A3ACBC]">
                {bolkarBataoEnabled ? "🔊 Bolkar Batao ON" : "DukaanAwaaz PWA"}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={cycleQuickLanguage}
              className="inline-flex h-10 min-w-[36px] items-center justify-center rounded-lg border-2 border-ink bg-cream px-1.5 text-xs font-extrabold text-ink num-mono dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
            >
              {langMeta.shortCode}
            </button>
            <button
              type="button"
              onClick={mobileThemeTap.onClick}
              aria-label={mobileThemeTap.ariaLabel}
              title={isDark ? "Switch to Light Ledger Mode" : "Switch to Dark Mode"}
              className={`inline-flex h-10 w-10 items-center justify-center rounded-lg border-2 border-ink bg-white text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-turmeric ${mobileThemeTap.armedClassName}`}
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? "Unmute voice" : "Mute voice"}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border-2 border-ink bg-white text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
            >
              {muted ? (
                <VolumeX className="h-4 w-4 text-vermilion dark:text-[#F87171]" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => navigate("/settings")}
              aria-label="Settings"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border-2 border-ink bg-white text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
            >
              <Settings className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleLock}
              aria-label="Lock Shop"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border-2 border-ink bg-red-50 text-vermilion dark:border-[#F87171] dark:bg-[#450A0A] dark:text-[#F87171]"
            >
              <Lock className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Mobile Content Area */}
        <main className="flex-1 overflow-y-auto px-3.5 pb-28 pt-3.5">
          <div className="mb-3">
            <KeylessBanner />
          </div>
          <StepLearnBar />
          <Outlet />
        </main>

        {/* Mobile 4-Tab Fixed Bottom Nav + Elevated Centered 68px Vermilion Mic FAB */}
        <nav
          aria-label="Mobile bottom navigation"
          className={`${
            isMobilePreviewForced ? "sticky bottom-0" : "fixed bottom-0 left-0 right-0"
          } z-30 border-t-2 border-ink bg-white px-2 pb-2 pt-1.5 dark:border-[#E2DDD0] dark:bg-[#1B1F27]`}
        >
          <div className="mx-auto flex max-w-md items-center justify-between gap-1">
            <MobileTabButton
              item={NAV_ITEMS[0]}
              active={location.pathname === NAV_ITEMS[0].path}
              onNavigate={() => navigate(NAV_ITEMS[0].path)}
            />
            <MobileTabButton
              item={NAV_ITEMS[1]}
              active={location.pathname === NAV_ITEMS[1].path}
              onNavigate={() => navigate(NAV_ITEMS[1].path)}
            />

            {/* Elevated 68x68px Vermilion Mic FAB (Exempt from Tap-1 Speak) */}
            <div className="-mt-7 flex shrink-0 flex-col items-center px-1">
              <VoiceMicButton
                onClick={() => setVoiceSheetOpen(true)}
                size="fab"
                label="Open Voice Console"
              />
            </div>

            <MobileTabButton
              item={NAV_ITEMS[2]}
              active={location.pathname === NAV_ITEMS[2].path}
              onNavigate={() => navigate(NAV_ITEMS[2].path)}
            />
            <MobileTabButton
              item={NAV_ITEMS[3]}
              active={location.pathname === NAV_ITEMS[3].path}
              onNavigate={() => navigate(NAV_ITEMS[3].path)}
            />
          </div>
        </nav>

        {/* Mobile Slide-Up Voice Sheet */}
        {voiceSheetOpen && (
          <div
            className={`${
              isMobilePreviewForced ? "absolute inset-0" : "fixed inset-0"
            } z-40 flex flex-col justify-end bg-ink/60 dark:bg-black/75`}
          >
            <div className="flex max-h-[85%] flex-col overflow-hidden rounded-t-2xl border-t-2 border-ink bg-cream dark:border-[#E2DDD0] dark:bg-[#111318]">
              <div className="flex items-center justify-between border-b-2 border-ink bg-turmeric px-4 py-2.5 dark:border-[#000000]">
                <span className="text-xs font-extrabold uppercase tracking-wider text-[#111111]">
                  DukaanAwaaz Voice Sheet
                </span>
                <button
                  type="button"
                  onClick={() => setVoiceSheetOpen(false)}
                  aria-label="Close voice sheet"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border-2 border-ink bg-white text-ink dark:border-[#000000]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto">
                <VoiceConsole onCloseMobileSheet={() => setVoiceSheetOpen(false)} />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Global 3-Mode Vision Scanner & Printable Thermal Receipt Modals */}
      <ScannerModal />
      <BillReceiptModal />
    </div>
  );
}
