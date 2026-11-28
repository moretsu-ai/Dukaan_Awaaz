import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Plus,
  Search,
  Store,
  Volume2,
  Zap,
} from "lucide-react";
import { KeylessBanner } from "../components/KeylessBanner";
import { StatusTag } from "../components/StatusTag";
import { TactileCard } from "../components/TactileCard";
import { VoiceSettingsPanel } from "../components/VoiceSettingsPanel";
import { useAudioAssist } from "../context/AudioAssistContext";
import { useShop } from "../context/ShopContext";
import { api, type BusinessPreset } from "../lib/api";

const GREETING_TEXT =
  "Namaste! Kya aap chahte hain ki app har button bolkar bataye?";

export function OnboardingPage(): JSX.Element {
  const navigate = useNavigate();
  const { shop, updateSettings, unlockDirectAfterOnboarding } = useShop();
  const {
    bolkarBataoEnabled,
    setBolkarBataoEnabled,
    language,
    voiceGender,
    stepLearnEnabled,
    setStepLearnEnabled,
    speak,
  } = useAudioAssist();

  const [step, setStep] = useState<0 | 1>(0);
  const [presets, setPresets] = useState<BusinessPreset[]>([]);
  const [loadingPresets, setLoadingPresets] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedBusinesses, setSelectedBusinesses] = useState<string[]>(
    shop?.business_types.length ? shop.business_types : ["kirana"]
  );
  const [customBusinessInput, setCustomBusinessInput] = useState<string>("");

  const [shopName, setShopName] = useState<string>(shop?.name ?? "Gupta Kirana Store");
  const [ownerName, setOwnerName] = useState<string>(shop?.owner_name ?? "Ramesh Gupta");
  const [openingCash, setOpeningCash] = useState<string>(
    String(shop?.opening_cash ?? 5000)
  );
  const [customPin, setCustomPin] = useState<string>("");
  const [saving, setSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (shop) {
      setShopName(shop.name);
      setOwnerName(shop.owner_name);
      setOpeningCash(String(shop.opening_cash));
      if (shop.business_types.length > 0) {
        setSelectedBusinesses(shop.business_types);
      }
    }
  }, [shop]);

  useEffect(() => {
    let active = true;
    setLoadingPresets(true);
    api
      .listBusinessPresets()
      .then((list) => {
        if (active) setPresets(list);
      })
      .catch(() => {
        // graceful fallback handled by custom input
      })
      .finally(() => {
        if (active) setLoadingPresets(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredPresets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return presets;
    return presets.filter(
      (p) =>
        p.label.toLowerCase().includes(q) ||
        p.hindi_label.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.sample_items.some((s) => s.toLowerCase().includes(q))
    );
  }, [presets, searchQuery]);

  const toggleBusiness = (key: string) => {
    setSelectedBusinesses((prev) => {
      if (prev.includes(key)) {
        return prev.length > 1 ? prev.filter((item) => item !== key) : prev;
      }
      return [...prev, key];
    });
  };

  const handleAddCustomBusiness = () => {
    const clean = customBusinessInput.trim();
    if (!clean) return;
    if (!selectedBusinesses.includes(clean)) {
      setSelectedBusinesses((prev) => [...prev, clean]);
    }
    setCustomBusinessInput("");
  };

  const handleFinishSetup = async () => {
    setSaveError(null);
    if (!shopName.trim() || !ownerName.trim()) {
      setSaveError("Shop name aur Owner name zaroori hai.");
      return;
    }
    const parsedCash = Number(openingCash);
    if (Number.isNaN(parsedCash) || parsedCash < 0) {
      setSaveError("Opening Galla Cash valid number hona chahiye.");
      return;
    }
    if (customPin.trim() && !/^\d{4}$/.test(customPin.trim())) {
      setSaveError("Naya PIN exact 4 digits ka hona chahiye (ya khali chhodein).");
      return;
    }

    setSaving(true);
    try {
      await updateSettings({
        name: shopName.trim(),
        owner_name: ownerName.trim(),
        business_types: selectedBusinesses,
        language,
        voice_gender: voiceGender,
        bolkar_batao_enabled: bolkarBataoEnabled,
        step_learn_enabled: stepLearnEnabled,
        opening_cash: parsedCash,
        new_pin: customPin.trim() ? customPin.trim() : undefined,
      });
      unlockDirectAfterOnboarding();
      speak(`${shopName.trim()} taiyaar hai! DukaanAwaaz mein swagat hai.`);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Settings save nahi ho saki.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="ledger-grid-bg min-h-screen w-full px-4 py-6">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => (step === 1 ? setStep(0) : navigate("/"))}
            className="tactile-btn inline-flex items-center gap-2 bg-white px-4 py-2 text-sm font-extrabold text-ink dark:bg-[#1B1F27] dark:text-[#F8F6F0]"
          >
            <ArrowLeft className="h-4 w-4" />
            {step === 1 ? "Screen 0 (Voice Assist)" : "Back to PIN"}
          </button>

          <div className="flex items-center gap-2">
            <StatusTag tone={step === 0 ? "turmeric" : "cream"}>Screen 0 • Assist</StatusTag>
            <StatusTag tone={step === 1 ? "turmeric" : "cream"}>Screen 1 • Business</StatusTag>
          </div>
        </div>

        <KeylessBanner />

        {step === 0 ? (
          /* ================================================================
             SCREEN 0: Respectful Voice-Assist & Pan-India Language Choice
             ================================================================ */
          <div className="flex flex-col gap-4">
            <TactileCard tone="turmeric" className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img
                    src="/icons/logo.png"
                    alt="DukaanAwaaz"
                    className="h-12 w-12 rounded-xl border-2 border-[#111111] bg-[#FFFDF7] p-1"
                  />
                  <div>
                    <p className="text-xs font-extrabold uppercase tracking-wider text-[#111111]">
                      Voice-First Welcome
                    </p>
                    <h1 className="text-lg font-extrabold leading-snug text-[#111111] sm:text-xl">
                      &ldquo;{GREETING_TEXT}&rdquo;
                    </h1>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => speak(GREETING_TEXT)}
                  aria-label="Replay spoken greeting"
                  className="tactile-btn inline-flex h-12 w-12 shrink-0 items-center justify-center bg-indigoDeep text-white dark:border-[#000000]"
                >
                  <Volume2 className="h-5 w-5" />
                </button>
              </div>
            </TactileCard>

            {/* Two dignified >=72px tall accessibility choice cards */}
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  setBolkarBataoEnabled(true);
                  speak("Bolkar Batao mode chalu. Ek baar dabane par sunayega, doosri baar dabane par kholega.");
                }}
                className={`tactile-btn flex min-h-[88px] flex-col items-start justify-center p-4 text-left ${
                  bolkarBataoEnabled
                    ? "bg-indigoDeep text-white dark:bg-[#2563EB]"
                    : "bg-white text-ink dark:bg-[#1B1F27] dark:text-[#F8F6F0]"
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="flex items-center gap-2 text-base font-extrabold">
                    <Volume2 className="h-5 w-5" />
                    🔊 Haan — Bolkar Batao Mode
                  </span>
                  {bolkarBataoEnabled && (
                    <span className="rounded-md border border-[#111111] bg-turmeric px-2 py-0.5 text-xs font-extrabold text-[#111111]">
                      Selected
                    </span>
                  )}
                </div>
                <p
                  className={`mt-1.5 text-xs font-medium ${
                    bolkarBataoEnabled ? "text-blue-100" : "text-neutral-600 dark:text-[#A3ACBC]"
                  }`}
                >
                  Ek baar dabane par sunayega, doosri baar dabane par kholega.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setBolkarBataoEnabled(false);
                  speak("Seedha mode chuna gaya. Har button ek baar mein khulega.");
                }}
                className={`tactile-btn flex min-h-[88px] flex-col items-start justify-center p-4 text-left ${
                  !bolkarBataoEnabled
                    ? "bg-turmeric text-[#111111]"
                    : "bg-white text-ink dark:bg-[#1B1F27] dark:text-[#F8F6F0]"
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="flex items-center gap-2 text-base font-extrabold">
                    <Zap className="h-5 w-5" />
                    ⚡ Seedha Mode (Direct Tap)
                  </span>
                  {!bolkarBataoEnabled && (
                    <span className="rounded-md border border-[#111111] bg-ink px-2 py-0.5 text-xs font-extrabold text-turmeric">
                      Selected
                    </span>
                  )}
                </div>
                <p
                  className={`mt-1.5 text-xs font-medium ${
                    !bolkarBataoEnabled ? "text-neutral-800" : "text-neutral-600 dark:text-[#A3ACBC]"
                  }`}
                >
                  Har button ek baar mein khulega.
                </p>
              </button>
            </div>

            {/* Pan-India Language, Male/Female Voice & Speed Controls */}
            <VoiceSettingsPanel idPrefix="onboarding" syncToBackend={false} />

            {/* Step-Learn Toggle */}
            <TactileCard tone="white" className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <h2 className="text-sm font-extrabold text-ink dark:text-[#F8F6F0]">
                  Step-Learn Guided Coach
                </h2>
                <p className="text-xs text-neutral-600 dark:text-[#A3ACBC]">
                  3 chhote steps mein app chalana seekhein (Settings se kabhi bhi restart karein).
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={stepLearnEnabled}
                onClick={() => setStepLearnEnabled(!stepLearnEnabled)}
                className={`tactile-btn px-5 text-sm font-extrabold ${
                  stepLearnEnabled
                    ? "bg-forest text-white"
                    : "bg-cream text-ink dark:bg-[#242A35] dark:text-[#F8F6F0]"
                }`}
              >
                {stepLearnEnabled ? "ON" : "OFF"}
              </button>
            </TactileCard>

            <button
              type="button"
              onClick={() => setStep(1)}
              className="tactile-btn flex w-full items-center justify-center gap-2 bg-ink px-6 py-3.5 text-base font-extrabold text-turmeric dark:bg-turmeric dark:text-[#111111]"
            >
              Next: Select Your Business ({selectedBusinesses.length})
              <ArrowRight className="h-5 w-5" />
            </button>
          </div>
        ) : (
          /* ================================================================
             SCREEN 1: 28 Indian Business Presets + Hybrid Multi-Business Builder
             ================================================================ */
          <div className="flex flex-col gap-4">
            <TactileCard tone="white" className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h1 className="flex items-center gap-2 text-lg font-extrabold text-ink dark:text-[#F8F6F0]">
                    <Store className="h-5 w-5 text-indigoDeep dark:text-[#60A5FA]" />
                    Apni Dukaan Chunein (Combine 1 or More)
                  </h1>
                  <p className="text-xs text-neutral-600 dark:text-[#A3ACBC]">
                    Hybrid shops supported — e.g. Kirana + Dairy + Bakery. Select all that apply!
                  </p>
                </div>
                <StatusTag tone="turmeric">{presets.length || 28} Indian Presets</StatusTag>
              </div>

              {/* Selected business chips */}
              <div className="mt-3 flex flex-wrap gap-2">
                {selectedBusinesses.map((key) => {
                  const found = presets.find((p) => p.key === key);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleBusiness(key)}
                      className="inline-flex items-center gap-1.5 rounded-lg border-2 border-ink bg-turmeric px-3 py-1.5 text-xs font-extrabold text-[#111111] shadow-tactile-sm dark:border-[#000000]"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {found ? found.label : key}
                    </button>
                  );
                })}
              </div>

              {/* Search + Custom + Add Business */}
              <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500 dark:text-[#A3ACBC]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search Kirana, Medical, Bakery, Tailor..."
                    className="h-12 w-full rounded-xl border-2 border-ink bg-cream pl-9 pr-3 text-sm font-semibold text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0] dark:placeholder:text-[#A3ACBC]"
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customBusinessInput}
                    onChange={(e) => setCustomBusinessInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddCustomBusiness();
                      }
                    }}
                    placeholder="+ Add custom business (e.g. Furniture)"
                    className="h-12 flex-1 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-semibold text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0] dark:placeholder:text-[#A3ACBC]"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomBusiness}
                    className="tactile-btn inline-flex items-center gap-1 bg-indigoDeep px-3.5 text-xs font-extrabold text-white dark:bg-[#2563EB]"
                  >
                    <Plus className="h-4 w-4" />
                    Add
                  </button>
                </div>
              </div>

              {/* Searchable 28-Preset Grid */}
              <div className="mt-4 grid max-h-[300px] grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
                {loadingPresets && presets.length === 0 ? (
                  <p className="col-span-full py-6 text-center text-sm font-bold text-neutral-600 dark:text-[#A3ACBC]">
                    Loading Indian business presets...
                  </p>
                ) : (
                  filteredPresets.map((preset) => {
                    const selected = selectedBusinesses.includes(preset.key);
                    return (
                      <button
                        key={preset.key}
                        type="button"
                        onClick={() => toggleBusiness(preset.key)}
                        className={`flex min-h-[76px] flex-col items-start justify-between rounded-xl border-2 border-ink p-3 text-left transition-transform active:translate-y-0.5 dark:border-[#E2DDD0] ${
                          selected
                            ? "bg-turmeric text-[#111111] shadow-tactile-sm"
                            : "bg-cream text-ink hover:bg-white dark:bg-[#242A35] dark:text-[#F8F6F0] dark:hover:bg-[#2D3543]"
                        }`}
                      >
                        <div className="flex w-full items-start justify-between gap-2">
                          <div>
                            <p className="text-xs font-extrabold leading-tight">
                              {preset.label}
                            </p>
                            <p
                              className={`text-[11px] font-semibold ${
                                selected ? "text-neutral-800" : "text-neutral-700 dark:text-[#A3ACBC]"
                              }`}
                            >
                              {preset.hindi_label}
                            </p>
                          </div>
                          {selected && <Check className="h-4 w-4 shrink-0 text-[#111111]" />}
                        </div>
                        <p
                          className={`mt-1.5 line-clamp-1 text-[10px] font-medium ${
                            selected ? "text-neutral-800" : "text-neutral-600 dark:text-[#A3ACBC]"
                          }`}
                        >
                          {preset.sample_items.slice(0, 3).join(" • ")}
                        </p>
                      </button>
                    );
                  })
                )}
              </div>
            </TactileCard>

            {/* Shop Profile & Opening Galla Cash + Optional Custom PIN */}
            <TactileCard tone="white" className="p-5">
              <h2 className="text-base font-extrabold text-ink dark:text-[#F8F6F0]">
                Shop Details &amp; Opening Galla Cash
              </h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-extrabold text-neutral-700 dark:text-[#A3ACBC]">
                    Shop Name
                  </span>
                  <input
                    type="text"
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    className="h-12 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-extrabold text-neutral-700 dark:text-[#A3ACBC]">
                    Owner Name
                  </span>
                  <input
                    type="text"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    className="h-12 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-extrabold text-neutral-700 dark:text-[#A3ACBC]">
                    Opening Galla Cash (₹)
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={openingCash}
                    onChange={(e) => setOpeningCash(e.target.value)}
                    className="h-12 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold text-ink num-mono dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-extrabold text-neutral-700 dark:text-[#A3ACBC]">
                    Custom 4-Digit PIN (Optional — default stays 1234)
                  </span>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={customPin}
                    onChange={(e) => setCustomPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    placeholder="Keep 1234 or enter new 4-digit PIN"
                    className="h-12 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold text-ink num-mono dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0] dark:placeholder:text-[#A3ACBC]"
                  />
                </label>
              </div>

              {saveError && (
                <p
                  role="alert"
                  className="mt-3 rounded-lg border-2 border-ink bg-red-50 px-3 py-2 text-xs font-bold text-vermilion dark:border-[#F87171] dark:bg-[#450A0A] dark:text-[#F87171]"
                >
                  {saveError}
                </p>
              )}

              <button
                type="button"
                onClick={() => void handleFinishSetup()}
                disabled={saving}
                className="tactile-btn mt-4 flex w-full items-center justify-center gap-2 bg-forest px-6 py-3.5 text-base font-extrabold text-white"
              >
                <Check className="h-5 w-5" />
                {saving ? "Saving Shop..." : "Save & Open DukaanAwaaz"}
              </button>
            </TactileCard>
          </div>
        )}
      </div>
    </div>
  );
}
