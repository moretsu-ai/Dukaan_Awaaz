import { useEffect, useRef, useState } from "react";
import { Languages, Mic, Sparkles, Square, Tag, Volume2 } from "lucide-react";
import { StatusTag } from "../components/StatusTag";
import { TactileCard } from "../components/TactileCard";
import { useAudioAssist } from "../context/AudioAssistContext";
import { useShop } from "../context/ShopContext";
import { useTapToSpeak } from "../hooks/useTapToSpeak";
import { api, type ExpiringSoonBatch, type TranslateResponse } from "../lib/api";
import { PcmWavRecorder } from "../lib/audioRecorder";
import { PAN_INDIA_LANGUAGES } from "../lib/languages";

const SHOPKEEPER_PHRASES: readonly string[] = [
  "Aapka kul bill ₹50 hua.",
  "Kya aap UPI ya cash denge?",
  "Yeh taza maal abhi aaya hai.",
];

export function TranslatePage(): JSX.Element {
  const { refreshTick } = useShop();
  const { language, speak } = useAudioAssist();

  const [customerLang, setCustomerLang] = useState<string>("ta-IN");
  const [shopkeeperLang, setShopkeeperLang] = useState<string>(language || "hi-IN");

  const [customerInput, setCustomerInput] = useState<string>("");
  const [shopkeeperInput, setShopkeeperInput] = useState<string>(SHOPKEEPER_PHRASES[0]);

  const [customerResult, setCustomerResult] = useState<TranslateResponse | null>(null);
  const [shopkeeperResult, setShopkeeperResult] = useState<TranslateResponse | null>(null);

  const [loadingSide, setLoadingSide] = useState<"customer" | "shopkeeper" | null>(null);
  const [recordingSide, setRecordingSide] = useState<"customer" | "shopkeeper" | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const [expiringOffers, setExpiringOffers] = useState<ExpiringSoonBatch[]>([]);

  const recorderRef = useRef<PcmWavRecorder | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getInventory()
      .then((inv) => {
        if (active) setExpiringOffers(inv.expiring_soon_batches.slice(0, 3));
      })
      .catch(() => {
        // non-blocking
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  useEffect(() => {
    return () => {
      void recorderRef.current?.cancel();
    };
  }, []);

  const runTranslation = async (
    side: "customer" | "shopkeeper",
    text: string,
    srcLang: string,
    dstLang: string
  ) => {
    if (!text.trim()) return;
    setLoadingSide(side);
    setMicError(null);
    try {
      const res = await api.translateText(text.trim(), dstLang, srcLang);
      if (side === "customer") {
        setCustomerResult(res);
      } else {
        setShopkeeperResult(res);
      }
      if (res.status === "ok" && res.translated_text) {
        speak(res.translated_text, { language: res.tts_lang_code });
      }
    } finally {
      setLoadingSide(null);
    }
  };

  const toggleMicForSide = async (side: "customer" | "shopkeeper") => {
    if (recordingSide === side) {
      setRecordingSide(null);
      try {
        const blob = await recorderRef.current?.stop();
        if (!blob) return;
        const sttLang = side === "customer" ? customerLang : shopkeeperLang;
        const stt = await api.transcribeAudio(blob, sttLang);
        if (stt.status === "key_not_set") {
          setMicError(stt.message ?? "WISPR_API_KEY is not set. Type text directly below.");
          return;
        }
        const transcript = (stt.transcript ?? "").trim();
        if (!transcript) {
          setMicError("No speech detected. Try again or type below.");
          return;
        }
        if (side === "customer") {
          setCustomerInput(transcript);
          await runTranslation("customer", transcript, customerLang, shopkeeperLang);
        } else {
          setShopkeeperInput(transcript);
          await runTranslation("shopkeeper", transcript, shopkeeperLang, customerLang);
        }
      } catch (err) {
        setMicError(err instanceof Error ? err.message : "Voice capture failed.");
      }
      return;
    }

    setMicError(null);
    try {
      if (!recorderRef.current) {
        recorderRef.current = new PcmWavRecorder();
      }
      await recorderRef.current.start();
      setRecordingSide(side);
    } catch (err) {
      setMicError(err instanceof Error ? err.message : "Microphone permission denied.");
    }
  };

  const customerTranslateTap = useTapToSpeak({
    id: "bolchaal-cust-translate",
    spokenLabel: "Grahak ki baat apni bhasha mein translate karein",
    onAction: () =>
      void runTranslation("customer", customerInput, customerLang, shopkeeperLang),
  });

  const shopTranslateTap = useTapToSpeak({
    id: "bolchaal-shop-translate",
    spokenLabel: "Apna sandesh grahak ki bhasha mein bolein",
    onAction: () =>
      void runTranslation("shopkeeper", shopkeeperInput, shopkeeperLang, customerLang),
  });

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-ink dark:text-[#F8F6F0]">
          <Languages className="h-5 w-5 text-indigoDeep dark:text-[#60A5FA]" />
          Bol-Chaal Two-Way Pan-India Translator
        </h2>
        <p className="text-xs font-semibold text-neutral-600 dark:text-[#A3ACBC]">
          Top: Customer speaks → Your language • Bottom: You speak → Customer’s language (HD /api/tts replay)
        </p>
      </div>

      {micError && (
        <div className="rounded-xl border-2 border-ink bg-amber-100 px-3.5 py-2.5 text-xs font-bold text-ink dark:border-[#FBBF24] dark:bg-[#451A03] dark:text-[#FBBF24]">
          {micError}
        </div>
      )}

      {/* TOP ZONE: CUSTOMER */}
      <TactileCard tone="white" className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StatusTag tone="cobalt">TOP • CUSTOMER ZONE</StatusTag>
          <select
            value={customerLang}
            onChange={(e) => setCustomerLang(e.target.value)}
            aria-label="Customer language"
            className="h-10 rounded-xl border-2 border-ink bg-cream px-3 text-xs font-extrabold text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
          >
            {PAN_INDIA_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label} ({lang.nativeLabel})
              </option>
            ))}
          </select>
        </div>

        <div className="mt-3 flex gap-2">
          <input
            type="text"
            value={customerInput}
            onChange={(e) => setCustomerInput(e.target.value)}
            placeholder="Customer says (or tap Mic)..."
            className="h-12 min-w-0 flex-1 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-bold text-ink dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0] dark:placeholder:text-[#A3ACBC]"
          />
          <button
            type="button"
            onClick={() => void toggleMicForSide("customer")}
            aria-label="Record customer voice"
            className={`tactile-btn inline-flex h-12 w-12 shrink-0 items-center justify-center ${
              recordingSide === "customer"
                ? "bg-vermilion text-white"
                : "bg-cobalt text-white"
            }`}
          >
            {recordingSide === "customer" ? (
              <Square className="h-4 w-4" />
            ) : (
              <Mic className="h-5 w-5" />
            )}
          </button>
          <button
            type="button"
            disabled={loadingSide === "customer" || !customerInput.trim()}
            onClick={customerTranslateTap.onClick}
            aria-label={customerTranslateTap.ariaLabel}
            className={`tactile-btn bg-ink px-4 text-xs font-extrabold text-turmeric dark:bg-turmeric dark:text-[#111111] ${customerTranslateTap.armedClassName}`}
          >
            {loadingSide === "customer" ? "..." : "Translate"}
          </button>
        </div>

        {customerResult && (
          <div className="mt-3 rounded-xl border-2 border-ink bg-cream p-3 dark:border-[#3E4656] dark:bg-[#242A35]">
            {customerResult.status === "ok" ? (
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-base font-extrabold text-ink dark:text-[#F8F6F0]">
                    {customerResult.translated_text}
                  </p>
                  {customerResult.transliteration && (
                    <p className="mt-0.5 text-xs font-semibold text-neutral-600 dark:text-[#A3ACBC]">
                      {customerResult.transliteration}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    speak(customerResult.translated_text ?? "", {
                      language: customerResult.tts_lang_code,
                    })
                  }
                  className="tactile-btn inline-flex h-10 w-10 shrink-0 items-center justify-center bg-white text-ink dark:bg-[#1B1F27] dark:text-[#F8F6F0]"
                >
                  <Volume2 className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <p className="text-xs font-extrabold text-ink dark:text-[#F8F6F0]">
                <StatusTag tone="amber" className="mr-2">
                  API Key Not Set
                </StatusTag>
                {customerResult.message}
              </p>
            )}
          </div>
        )}
      </TactileCard>

      {/* BOTTOM ZONE: SHOPKEEPER */}
      <TactileCard tone="turmeric" className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StatusTag tone="ink">BOTTOM • SHOPKEEPER ZONE</StatusTag>
          <select
            value={shopkeeperLang}
            onChange={(e) => setShopkeeperLang(e.target.value)}
            aria-label="Shopkeeper language"
            className="h-10 rounded-xl border-2 border-[#111111] bg-white px-3 text-xs font-extrabold text-[#111111] dark:bg-[#1B1F27] dark:text-[#F8F6F0]"
          >
            {PAN_INDIA_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label} ({lang.nativeLabel})
              </option>
            ))}
          </select>
        </div>

        <div className="mt-3 flex gap-2">
          <input
            type="text"
            value={shopkeeperInput}
            onChange={(e) => setShopkeeperInput(e.target.value)}
            placeholder="Shopkeeper speaks (e.g. Aapka kul bill ₹50 hua)..."
            className="h-12 min-w-0 flex-1 rounded-xl border-2 border-[#111111] bg-white px-3 text-sm font-bold text-[#111111] dark:bg-[#1B1F27] dark:text-[#F8F6F0] dark:placeholder:text-[#A3ACBC]"
          />
          <button
            type="button"
            onClick={() => void toggleMicForSide("shopkeeper")}
            aria-label="Record shopkeeper voice"
            className={`tactile-btn inline-flex h-12 w-12 shrink-0 items-center justify-center dark:border-[#000000] ${
              recordingSide === "shopkeeper"
                ? "bg-vermilion text-white"
                : "bg-indigoDeep text-white"
            }`}
          >
            {recordingSide === "shopkeeper" ? (
              <Square className="h-4 w-4" />
            ) : (
              <Mic className="h-5 w-5" />
            )}
          </button>
          <button
            type="button"
            disabled={loadingSide === "shopkeeper" || !shopkeeperInput.trim()}
            onClick={shopTranslateTap.onClick}
            aria-label={shopTranslateTap.ariaLabel}
            className={`tactile-btn bg-ink px-4 text-xs font-extrabold text-turmeric dark:border-[#000000] ${shopTranslateTap.armedClassName}`}
          >
            {loadingSide === "shopkeeper" ? "..." : "Speak to Customer"}
          </button>
        </div>

        {/* Quick Shopkeeper Phrases + Near-Expiry Offer Quick-Announce Chip */}
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {SHOPKEEPER_PHRASES.map((phrase) => (
            <button
              key={phrase}
              type="button"
              onClick={() => setShopkeeperInput(phrase)}
              className="rounded-lg border-2 border-[#111111] bg-white px-2.5 py-1 text-xs font-bold text-[#111111] hover:bg-cream dark:bg-[#1B1F27] dark:text-[#F8F6F0] dark:hover:bg-[#242A35]"
            >
              {phrase}
            </button>
          ))}
          {expiringOffers.map((offer) => {
            const pct = offer.clearance_discount_pct > 0 ? offer.clearance_discount_pct : 20;
            const announcement = `${offer.product_name} par ${pct}% clearance discount hai — Use before ${offer.expiry_date}.`;
            return (
              <button
                key={offer.batch_id}
                type="button"
                onClick={() => {
                  setShopkeeperInput(announcement);
                  void runTranslation("shopkeeper", announcement, shopkeeperLang, customerLang);
                }}
                className="inline-flex items-center gap-1 rounded-lg border-2 border-[#111111] bg-amber-100 px-2.5 py-1 text-xs font-extrabold text-[#111111] dark:bg-[#451A03] dark:text-[#FBBF24]"
              >
                <Tag className="h-3 w-3 text-vermilion dark:text-[#F87171]" />
                <Sparkles className="h-3 w-3" />
                Announce {offer.product_name} Offer
              </button>
            );
          })}
        </div>

        {shopkeeperResult && (
          <div className="mt-3 rounded-xl border-2 border-[#111111] bg-white p-3 dark:bg-[#1B1F27]">
            {shopkeeperResult.status === "ok" ? (
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-lg font-extrabold text-ink dark:text-[#F8F6F0]">
                    {shopkeeperResult.translated_text}
                  </p>
                  {shopkeeperResult.transliteration && (
                    <p className="mt-0.5 text-xs font-semibold text-neutral-600 dark:text-[#A3ACBC]">
                      {shopkeeperResult.transliteration}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    speak(shopkeeperResult.translated_text ?? "", {
                      language: shopkeeperResult.tts_lang_code,
                    })
                  }
                  className="tactile-btn inline-flex items-center gap-1.5 bg-turmeric px-3 text-xs font-extrabold text-[#111111]"
                >
                  <Volume2 className="h-4 w-4" />
                  Replay
                </button>
              </div>
            ) : (
              <p className="text-xs font-extrabold text-ink dark:text-[#F8F6F0]">
                <StatusTag tone="amber" className="mr-2">
                  API Key Not Set
                </StatusTag>
                {shopkeeperResult.message}
              </p>
            )}
          </div>
        )}
      </TactileCard>
    </div>
  );
}
