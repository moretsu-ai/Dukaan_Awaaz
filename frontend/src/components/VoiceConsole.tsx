import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Printer,
  Send,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import { StatusTag } from "./StatusTag";
import { VoiceMicButton } from "./VoiceMicButton";
import { useAudioAssist } from "../context/AudioAssistContext";
import { useShop } from "../context/ShopContext";
import { useTapToSpeak } from "../hooks/useTapToSpeak";
import { api, type VoiceCommandResponse } from "../lib/api";
import { PcmWavRecorder } from "../lib/audioRecorder";

interface VoiceConsoleProps {
  onCloseMobileSheet?: () => void;
  enableSpaceHotkey?: boolean;
}

const MUTATING_ACTIONS = new Set([
  "record_sale",
  "record_udhaar",
  "link_relative",
  "save_contact",
  "record_wastage",
  "set_clearance",
  "create_reminder",
]);

export function VoiceConsole({
  onCloseMobileSheet,
  enableSpaceHotkey = false,
}: VoiceConsoleProps): JSX.Element {
  const navigate = useNavigate();
  const {
    systemStatus,
    triggerRefresh,
    openScanner,
    openExistingBillReceipt,
  } = useShop();
  const { language, speak } = useAudioAssist();

  const [inputText, setInputText] = useState<string>("");
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [isListening, setIsListening] = useState<boolean>(false);
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [processing, setProcessing] = useState<boolean>(false);
  const [lastResponse, setLastResponse] = useState<VoiceCommandResponse | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [traceOpen, setTraceOpen] = useState<boolean>(false);

  const recorderRef = useRef<PcmWavRecorder | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const isLive = Boolean(systemStatus?.wispr_configured && systemStatus?.gemini_configured);

  const handleAgentResponse = useCallback(
    (res: VoiceCommandResponse) => {
      setLastResponse(res);
      if (res.session_id) setSessionId(res.session_id);
      if (res.spoken_reply) {
        speak(res.spoken_reply);
      }

      if (res.status !== "ok") return;

      // Refresh & pulse KPI cards on any DB mutation
      if (
        MUTATING_ACTIONS.has(res.action_taken) ||
        res.tool_trace.some((t) =>
          [
            "create_bill_and_record_sales",
            "record_udhaar",
            "link_customer_relative",
            "record_wastage",
            "set_clearance_offer",
            "save_customer_contact",
            "create_reminder",
          ].includes(t.tool)
        )
      ) {
        triggerRefresh(true);
      }

      // Automatic UI navigation (including ScannerModal trigger)
      const targetRoute = res.ui_action?.navigate;
      if (targetRoute) {
        if (targetRoute === "/scanner") {
          openScanner("parchi");
          onCloseMobileSheet?.();
        } else {
          navigate(targetRoute);
          onCloseMobileSheet?.();
        }
      }

      // Auto-open printable BillReceiptModal when a bill was created/prompted
      if (res.bill_preview) {
        openExistingBillReceipt(res.bill_preview);
      }

      // Focus input quickly if multi-turn clarification question was asked
      if (res.clarification_question) {
        window.setTimeout(() => inputRef.current?.focus(), 120);
      }
    },
    [
      navigate,
      onCloseMobileSheet,
      openExistingBillReceipt,
      openScanner,
      speak,
      triggerRefresh,
    ]
  );

  const handleSendTextCommand = useCallback(async () => {
    const trimmed = inputText.trim();
    if (!trimmed || processing) return;
    setProcessing(true);
    setStatusNote(null);
    try {
      const res = await api.sendVoiceCommand(trimmed, sessionId, language);
      setInputText("");
      handleAgentResponse(res);
    } catch (err) {
      setStatusNote(
        err instanceof Error ? err.message : "Voice command request failed."
      );
    } finally {
      setProcessing(false);
    }
  }, [handleAgentResponse, inputText, language, processing, sessionId]);

  const stopAndUploadAudio = useCallback(async () => {
    const rec = recorderRef.current;
    if (!rec || !rec.isRecording) return;
    setIsListening(false);
    setAudioLevel(0);
    setProcessing(true);
    setStatusNote(null);
    try {
      const wavBlob = await rec.stop();
      const res = await api.sendAudioCommand(wavBlob, sessionId, language);
      handleAgentResponse(res);
    } catch (err) {
      setStatusNote(
        err instanceof Error ? err.message : "Audio upload failed. Try typing below."
      );
    } finally {
      setProcessing(false);
    }
  }, [handleAgentResponse, language, sessionId]);

  const startRecording = useCallback(async () => {
    if (processing || isListening) return;
    setStatusNote(null);
    try {
      if (!recorderRef.current) {
        recorderRef.current = new PcmWavRecorder();
      }
      await recorderRef.current.start((lvl) => setAudioLevel(lvl));
      setIsListening(true);
    } catch (err) {
      setStatusNote(
        err instanceof Error
          ? err.message
          : "Microphone permission denied. Type your command below."
      );
    }
  }, [isListening, processing]);

  const handleMicToggle = useCallback(() => {
    if (isListening) {
      void stopAndUploadAudio();
    } else {
      void startRecording();
    }
  }, [isListening, startRecording, stopAndUploadAudio]);

  // Desktop Spacebar hotkey (ignored while typing inside input/textarea/select)
  useEffect(() => {
    if (!enableSpaceHotkey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable
      ) {
        return;
      }
      e.preventDefault();
      handleMicToggle();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enableSpaceHotkey, handleMicToggle]);

  // Clean up mic stream on unmount
  useEffect(() => {
    return () => {
      void recorderRef.current?.cancel();
    };
  }, []);

  const handleConfirmPending = async (approved: boolean) => {
    if (!lastResponse?.pending_action_id || processing) return;
    setProcessing(true);
    setStatusNote(null);
    try {
      const res = await api.confirmVoiceAction(lastResponse.pending_action_id, approved);
      handleAgentResponse(res);
    } catch (err) {
      setStatusNote(
        err instanceof Error ? err.message : "Confirmation action failed."
      );
    } finally {
      setProcessing(false);
    }
  };

  const confirmTap = useTapToSpeak({
    id: "voice-confirm-yes",
    spokenLabel: "Confirm — Haan, yeh entry pakki karein",
    onAction: () => void handleConfirmPending(true),
  });

  const cancelTap = useTapToSpeak({
    id: "voice-confirm-no",
    spokenLabel: "Cancel — Nahi, radd karein",
    onAction: () => void handleConfirmPending(false),
  });

  const traceTap = useTapToSpeak({
    id: "voice-toggle-trace",
    spokenLabel: "Judge Tool Trace JSON dekhein",
    onAction: () => setTraceOpen((prev) => !prev),
  });

  const barHeights = [0.35, 0.65, 0.9, 0.5, 1.0, 0.75, 0.95, 0.45, 0.85, 0.6, 0.4];

  return (
    <div className="flex h-full flex-col justify-between gap-3 bg-cream p-4 dark:bg-[#111318]">
      <div className="flex flex-col gap-3 overflow-y-auto pr-0.5">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b-2 border-ink pb-3 dark:border-[#3E4656]">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-vermilion dark:text-[#F87171]" />
            <div>
              <h2 className="text-sm font-extrabold tracking-tight text-ink dark:text-[#F8F6F0]">
                Wispr Flow Voice Console
              </h2>
              <p className="text-[11px] font-semibold text-neutral-600 dark:text-[#A3ACBC]">
                16kHz PCM WAV • {enableSpaceHotkey ? "Press Space or Tap Mic" : "Tap Mic to speak"}
              </p>
            </div>
          </div>
          <StatusTag tone={isLive ? "forest" : "amber"}>
            {isLive ? "Live AI" : "Keyless"}
          </StatusTag>
        </div>

        {/* Live Mic + Waveform Card */}
        <div
          className={`flex flex-col items-center rounded-xl border-2 border-ink p-4 shadow-tactile-sm transition-colors dark:border-[#E2DDD0] ${
            isListening
              ? "bg-red-50 dark:bg-[#450A0A]"
              : "bg-white dark:bg-[#1B1F27]"
          }`}
        >
          {/* Primary Mic FAB is ALWAYS exempt from Tap-1 Speak */}
          <VoiceMicButton
            isListening={isListening}
            onClick={handleMicToggle}
            size="fab"
            label={isListening ? "Stop recording and send" : "Start voice recording"}
          />

          <p className="mt-2.5 text-center text-xs font-extrabold text-ink dark:text-[#F8F6F0]">
            {isListening
              ? "Sun raha hoon... Tap square (or Space) to send"
              : processing
              ? "Wispr Flow + Gemini processing..."
              : "Tap Mic (1-Tap) or Type Command Below"}
          </p>

          {/* Animated Waveform Bars */}
          <div className="mt-3 flex h-8 items-end gap-1.5" aria-hidden="true">
            {barHeights.map((mult, i) => {
              const dynamicPx = isListening
                ? Math.max(6, Math.round(6 + (audioLevel * 22 + ((i % 3) * 2)) * mult))
                : Math.round(8 + mult * 12);
              return (
                <span
                  key={i}
                  style={{ height: `${dynamicPx}px` }}
                  className={`w-1.5 rounded-full border border-ink transition-all duration-75 dark:border-[#000000] ${
                    isListening ? "bg-vermilion" : "bg-turmeric"
                  }`}
                />
              );
            })}
          </div>
        </div>

        {/* Quick Voice Demo Prompt Chips */}
        <div className="flex flex-wrap gap-1.5">
          {[
            "7 Parle-G cash mein beche",
            "3 kg aloo kharab ho gaya",
            "Khata kholo",
            "Scanner kholo",
          ].map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => setInputText(sample)}
              className="min-h-[36px] rounded-lg border-2 border-ink bg-white px-2.5 py-1 text-[11px] font-bold text-ink hover:bg-turmeric dark:border-[#E2DDD0] dark:bg-[#1B1F27] dark:text-[#F8F6F0] dark:hover:bg-turmeric dark:hover:text-[#111111]"
            >
              “{sample}”
            </button>
          ))}
        </div>

        {statusNote && (
          <div className="rounded-xl border-2 border-ink bg-amber-50 p-3 text-xs font-bold text-ink dark:border-[#FBBF24] dark:bg-[#451A03] dark:text-[#FBBF24]">
            {statusNote}
          </div>
        )}

        {/* Key-Not-Set Graceful Notice */}
        {lastResponse?.status === "key_not_set" && (
          <div className="rounded-xl border-2 border-ink bg-amber-100 p-3.5 shadow-tactile-sm dark:border-[#FBBF24] dark:bg-[#451A03]">
            <StatusTag tone="amber">API Key Not Set</StatusTag>
            <p className="mt-2 text-xs font-extrabold text-ink dark:text-[#F8F6F0]">
              {lastResponse.message ??
                `${lastResponse.missing_key ?? "API key"} is not configured in .env.`}
            </p>
            <p className="mt-1 text-[11px] font-semibold text-neutral-700 dark:text-[#FBBF24]">
              Manual billing, FIFO stock, Khata, and CSV/Excel exports all work 100% locally.
            </p>
          </div>
        )}

        {/* Confirmation Gate Card (Large Credit > ₹2000 or High-Impact Wastage) */}
        {lastResponse?.needs_confirmation && lastResponse.pending_action_id && (
          <div className="rounded-xl border-2 border-ink bg-amber-100 p-4 shadow-tactile dark:border-[#FBBF24] dark:bg-[#451A03]">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-vermilion dark:text-[#F87171]" />
              <p className="text-xs font-extrabold uppercase tracking-wider text-ink dark:text-[#FBBF24]">
                Confirmation Required
              </p>
            </div>
            <p className="mt-2 text-sm font-extrabold text-ink dark:text-[#F8F6F0]">
              {lastResponse.spoken_reply}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={confirmTap.onClick}
                aria-label={confirmTap.ariaLabel}
                disabled={processing}
                className={`tactile-btn flex items-center justify-center gap-1.5 bg-forest text-sm font-extrabold text-white ${confirmTap.armedClassName}`}
              >
                <Check className="h-4 w-4" />
                Confirm
              </button>
              <button
                type="button"
                onClick={cancelTap.onClick}
                aria-label={cancelTap.ariaLabel}
                disabled={processing}
                className={`tactile-btn flex items-center justify-center gap-1.5 bg-white text-sm font-extrabold text-vermilion dark:bg-[#1B1F27] dark:text-[#F87171] ${cancelTap.armedClassName}`}
              >
                <X className="h-4 w-4" />
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Multi-Turn Clarification Banner */}
        {lastResponse?.clarification_question && (
          <div className="rounded-xl border-2 border-ink bg-turmeric p-3.5 shadow-tactile-sm dark:border-[#000000]">
            <StatusTag tone="indigo">Follow-Up Needed</StatusTag>
            <p className="mt-2 text-sm font-extrabold text-[#111111]">
              {lastResponse.clarification_question}
            </p>
            <p className="mt-1 text-[11px] font-bold text-neutral-800">
              Speak or type your answer below — same session stays active.
            </p>
          </div>
        )}

        {/* Latest Voice Response & Action Chips */}
        {lastResponse && lastResponse.status !== "key_not_set" && (
          <div className="rounded-xl border-2 border-ink bg-white p-3.5 shadow-tactile-sm dark:border-[#E2DDD0] dark:bg-[#1B1F27]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusTag
                  tone={lastResponse.status === "ok" ? "forest" : "vermilion"}
                >
                  {lastResponse.action_taken || lastResponse.status}
                </StatusTag>
                {lastResponse.tool_trace.map((t, idx) => (
                  <StatusTag key={`${t.tool}-${idx}`} tone="cream">
                    {t.tool}
                  </StatusTag>
                ))}
              </div>
              <span className="rounded border border-ink bg-cream px-1.5 py-0.5 text-[11px] font-bold text-ink num-mono dark:border-[#3E4656] dark:bg-[#242A35] dark:text-[#F8F6F0]">
                {lastResponse.latency_ms} ms
              </span>
            </div>

            {lastResponse.transcript && (
              <p className="mt-2 text-xs font-bold text-neutral-600 dark:text-[#A3ACBC]">
                Wispr: “{lastResponse.transcript}”
              </p>
            )}

            <div className="mt-2 flex items-start justify-between gap-2 rounded-lg border-2 border-ink bg-cream p-2.5 dark:border-[#3E4656] dark:bg-[#242A35]">
              <p className="text-xs font-extrabold text-ink dark:text-[#F8F6F0]">
                {lastResponse.spoken_reply || lastResponse.message}
              </p>
              <button
                type="button"
                onClick={() => speak(lastResponse.spoken_reply)}
                aria-label="Replay voice reply"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border-2 border-ink bg-white text-ink dark:border-[#E2DDD0] dark:bg-[#1B1F27] dark:text-[#F8F6F0]"
              >
                <Volume2 className="h-4 w-4" />
              </button>
            </div>

            {lastResponse.bill_preview && (
              <button
                type="button"
                onClick={() => {
                  if (lastResponse.bill_preview) {
                    openExistingBillReceipt(lastResponse.bill_preview);
                  }
                }}
                className="tactile-btn mt-2.5 flex w-full items-center justify-center gap-2 bg-turmeric text-xs font-extrabold text-[#111111]"
              >
                <Printer className="h-4 w-4" />
                View / Print Receipt ({lastResponse.bill_preview.bill_number})
              </button>
            )}
          </div>
        )}

        {/* Collapsible Judge Tool-Trace JSON Accordion */}
        <div className="rounded-xl border-2 border-ink bg-white shadow-tactile-sm dark:border-[#E2DDD0] dark:bg-[#1B1F27]">
          <button
            type="button"
            onClick={traceTap.onClick}
            aria-label={traceTap.ariaLabel}
            className={`flex min-h-[48px] w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-extrabold text-ink dark:text-[#F8F6F0] ${traceTap.armedClassName}`}
          >
            <span className="flex items-center gap-1.5">
              <Code2 className="h-4 w-4 text-indigoDeep dark:text-[#60A5FA]" />
              Judge Tool-Trace JSON ({lastResponse?.tool_trace.length ?? 0})
            </span>
            {traceOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          {traceOpen && (
            <pre className="max-h-48 overflow-auto border-t-2 border-ink bg-ink p-3 text-[11px] text-turmeric num-mono dark:border-[#3E4656] dark:bg-[#0B0D11]">
              {JSON.stringify(
                lastResponse
                  ? {
                      status: lastResponse.status,
                      session_id: lastResponse.session_id,
                      latency_ms: lastResponse.latency_ms,
                      action_taken: lastResponse.action_taken,
                      needs_confirmation: lastResponse.needs_confirmation,
                      ui_action: lastResponse.ui_action,
                      tool_trace: lastResponse.tool_trace,
                    }
                  : { status: "idle", tool_trace: [] },
                null,
                2
              )}
            </pre>
          )}
        </div>
      </div>

      {/* Manual Text Command Fallback Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSendTextCommand();
        }}
        className="flex items-center gap-2 border-t-2 border-ink pt-3 dark:border-[#3E4656]"
      >
        <input
          ref={inputRef}
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder={
            lastResponse?.clarification_question
              ? "Reply to question (e.g. Mohan)..."
              : "Type command (e.g. 7 Parle-G cash)..."
          }
          className="h-12 min-w-0 flex-1 rounded-xl border-2 border-ink bg-white px-3 text-sm font-semibold text-ink dark:border-[#E2DDD0] dark:bg-[#1B1F27] dark:text-[#F8F6F0] dark:placeholder:text-[#A3ACBC]"
        />
        <button
          type="submit"
          disabled={processing || !inputText.trim()}
          aria-label="Send command"
          className="tactile-btn inline-flex h-12 w-12 shrink-0 items-center justify-center bg-ink text-turmeric dark:bg-turmeric dark:text-[#111111]"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
