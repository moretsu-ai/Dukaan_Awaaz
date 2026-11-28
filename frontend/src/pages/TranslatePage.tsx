import { useState } from "react";
import { Languages, Volume2 } from "lucide-react";
import { StatusTag } from "../components/StatusTag";
import { TactileCard } from "../components/TactileCard";
import { useAudioAssist } from "../context/AudioAssistContext";
import { api, type TranslateResponse } from "../lib/api";
import { PAN_INDIA_LANGUAGES } from "../lib/languages";

const QUICK_PHRASES: readonly string[] = [
  "Aapka kul bill ₹50 hua.",
  "Kya aap UPI ya cash denge?",
  "Yeh taza maal abhi aaya hai.",
];

export function TranslatePage(): JSX.Element {
  const { speak } = useAudioAssist();
  const [text, setText] = useState<string>(QUICK_PHRASES[0]);
  const [targetLang, setTargetLang] = useState<string>("ta-IN");
  const [loading, setLoading] = useState<boolean>(false);
  const [result, setResult] = useState<TranslateResponse | null>(null);

  const handleTranslate = async () => {
    if (!text.trim() || loading) return;
    setLoading(true);
    try {
      const res = await api.translateText(text.trim(), targetLang);
      setResult(res);
      if (res.status === "ok" && res.translated_text) {
        speak(res.translated_text, res.tts_lang_code);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-ink">
          <Languages className="h-5 w-5 text-indigoDeep" />
          Bol-Chaal Pan-India Translator
        </h2>
        <p className="text-xs font-semibold text-neutral-600">
          Speak cleanly with customers across 13 Indian languages with TTS replay
        </p>
      </div>

      <TactileCard tone="white" className="p-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-extrabold text-neutral-700">
            Shopkeeper Message
          </span>
          <textarea
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full rounded-xl border-2 border-ink bg-cream p-3 text-sm font-bold text-ink"
          />
        </label>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {QUICK_PHRASES.map((phrase) => (
            <button
              key={phrase}
              type="button"
              onClick={() => setText(phrase)}
              className="rounded-lg border-2 border-ink bg-cream px-2.5 py-1 text-xs font-bold hover:bg-turmeric"
            >
              {phrase}
            </button>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="flex min-w-[200px] flex-1 flex-col gap-1">
            <span className="text-xs font-extrabold text-neutral-700">
              Customer Language
            </span>
            <select
              value={targetLang}
              onChange={(e) => setTargetLang(e.target.value)}
              className="h-12 rounded-xl border-2 border-ink bg-cream px-3 text-sm font-extrabold text-ink"
            >
              {PAN_INDIA_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label} ({lang.nativeLabel})
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={() => void handleTranslate()}
            disabled={loading || !text.trim()}
            className="tactile-btn bg-indigoDeep px-6 text-sm font-extrabold text-white"
          >
            {loading ? "Translating..." : "Translate & Speak"}
          </button>
        </div>
      </TactileCard>

      {result && (
        <TactileCard
          tone={result.status === "ok" ? "turmeric" : "amberSoft"}
          className="p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <StatusTag tone={result.status === "ok" ? "forest" : "amber"}>
              {result.status === "ok" ? "Translated" : "Key Not Set"}
            </StatusTag>
            {result.translated_text && (
              <button
                type="button"
                onClick={() =>
                  speak(result.translated_text ?? "", result.tts_lang_code)
                }
                className="tactile-btn inline-flex items-center gap-1.5 bg-white px-3 text-xs font-extrabold text-ink"
              >
                <Volume2 className="h-4 w-4" />
                Replay Audio
              </button>
            )}
          </div>
          {result.status === "ok" ? (
            <div className="mt-3">
              <p className="text-lg font-extrabold text-ink">
                {result.translated_text}
              </p>
              {result.transliteration && (
                <p className="mt-1 text-xs font-bold text-neutral-700">
                  {result.transliteration}
                </p>
              )}
            </div>
          ) : (
            <p className="mt-2.5 text-xs font-bold text-ink">{result.message}</p>
          )}
        </TactileCard>
      )}
    </div>
  );
}
