import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronDown, ChevronUp, Code2, Send, Sparkles, Volume2 } from "lucide-react";
import { StatusTag } from "./StatusTag";
import { VoiceMicButton } from "./VoiceMicButton";
import { useAudioAssist } from "../context/AudioAssistContext";
import { useShop } from "../context/ShopContext";
import { api, type VoiceCommandResponse } from "../lib/api";

interface VoiceConsoleShellProps {
  onCloseMobileSheet?: () => void;
}

export function VoiceConsoleShell({
  onCloseMobileSheet,
}: VoiceConsoleShellProps): JSX.Element {
  const navigate = useNavigate();
  const { systemStatus, triggerRefresh } = useShop();
  const { language, speak } = useAudioAssist();

  const [inputText, setInputText] = useState<string>("");
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [sending, setSending] = useState<boolean>(false);
  const [lastResponse, setLastResponse] = useState<VoiceCommandResponse | null>(null);
  const [micNote, setMicNote] = useState<string | null>(null);
  const [traceOpen, setTraceOpen] = useState<boolean>(false);

  const isLive = Boolean(systemStatus?.wispr_configured && systemStatus?.gemini_configured);

  const handleSendTextCommand = async () => {
    const trimmed = inputText.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setMicNote(null);
    try {
      const res = await api.sendVoiceCommand(trimmed, sessionId, language);
      setLastResponse(res);
      if (res.session_id) setSessionId(res.session_id);
      setInputText("");
      if (res.spoken_reply) {
        speak(res.spoken_reply);
      }
      if (res.status === "ok") {
        triggerRefresh();
        if (res.ui_action?.navigate) {
          navigate(res.ui_action.navigate);
          onCloseMobileSheet?.();
        }
      }
    } catch (err) {
      setMicNote(
        err instanceof Error ? err.message : "Voice command request failed."
      );
    } finally {
      setSending(false);
    }
  };

  const handleMicTap = () => {
    if (!systemStatus?.wispr_configured) {
      const msg =
        "WISPR_API_KEY set nahi hai. Demo mode mein neeche text command type karein (live 16kHz WAV mic Phase 4 mein judega).";
      setMicNote(msg);
      speak(msg);
      return;
    }
    const msg = "Live 16kHz WAV audio recording Phase 4 mein wire hogi. Abhi command type karke test karein.";
    setMicNote(msg);
    speak(msg);
  };

  return (
    <div className="flex h-full flex-col justify-between gap-4 bg-cream p-4">
      <div className="flex flex-col gap-3 overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b-2 border-ink pb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-vermilion" />
            <div>
              <h2 className="text-sm font-extrabold tracking-tight text-ink">
                Wispr Flow Voice Console
              </h2>
              <p className="text-[11px] font-semibold text-neutral-600">
                Speak in Hindi, Hinglish, or regional languages
              </p>
            </div>
          </div>
          <StatusTag tone={isLive ? "forest" : "amber"}>
            {isLive ? "Live AI" : "Keyless"}
          </StatusTag>
        </div>

        {/* Tactile Mic + Waveform Placeholder */}
        <div className="flex flex-col items-center rounded-xl border-2 border-ink bg-white p-4 shadow-tactile-sm">
          <VoiceMicButton
            onClick={handleMicTap}
            size="fab"
            label="Tap to speak to DukaanAwaaz"
          />
          <p className="mt-2.5 text-xs font-extrabold text-ink">
            Tap Mic or Type Command Below
          </p>
          {/* Decorative audio bars */}
          <div className="mt-3 flex h-7 items-end gap-1.5" aria-hidden="true">
            {[10, 18, 24, 14, 26, 16, 22, 12, 20, 14, 10].map((h, i) => (
              <span
                key={i}
                style={{ height: `${h}px` }}
                className="w-1.5 rounded-full border border-ink bg-turmeric"
              />
            ))}
          </div>
        </div>

        {/* Example quick prompts */}
        <div className="flex flex-wrap gap-1.5">
          {[
            "7 Parle-G cash mein beche",
            "Khata kholo",
            "Aaj ka profit kitna hai?",
          ].map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => setInputText(sample)}
              className="rounded-lg border-2 border-ink bg-white px-2.5 py-1 text-[11px] font-bold text-ink hover:bg-turmeric"
            >
              “{sample}”
            </button>
          ))}
        </div>

        {micNote && (
          <div className="rounded-xl border-2 border-ink bg-amber-50 p-3 text-xs font-bold text-ink">
            {micNote}
          </div>
        )}

        {/* Latest Voice Response Card */}
        {lastResponse && (
          <div className="rounded-xl border-2 border-ink bg-white p-3.5 shadow-tactile-sm">
            <div className="flex items-center justify-between gap-2">
              <StatusTag
                tone={
                  lastResponse.status === "ok"
                    ? "forest"
                    : lastResponse.status === "key_not_set"
                    ? "amber"
                    : "vermilion"
                }
              >
                {lastResponse.action_taken || lastResponse.status}
              </StatusTag>
              <span className="text-[11px] font-bold text-neutral-600 num-mono">
                {lastResponse.latency_ms} ms
              </span>
            </div>

            {lastResponse.transcript && (
              <p className="mt-2 text-xs font-semibold text-neutral-600">
                You: “{lastResponse.transcript}”
              </p>
            )}

            <div className="mt-2 flex items-start justify-between gap-2 rounded-lg border-2 border-ink bg-cream p-2.5">
              <p className="text-xs font-extrabold text-ink">
                {lastResponse.spoken_reply || lastResponse.message}
              </p>
              <button
                type="button"
                onClick={() => speak(lastResponse.spoken_reply)}
                aria-label="Replay voice reply"
                className="shrink-0 rounded-md border border-ink bg-white p-1.5 text-ink"
              >
                <Volume2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Collapsible Judge Tool-Trace JSON Accordion */}
        <div className="rounded-xl border-2 border-ink bg-white shadow-tactile-sm">
          <button
            type="button"
            onClick={() => setTraceOpen((prev) => !prev)}
            className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-extrabold text-ink"
          >
            <span className="flex items-center gap-1.5">
              <Code2 className="h-4 w-4 text-indigoDeep" />
              Judge Tool-Trace JSON ({lastResponse?.tool_trace.length ?? 0})
            </span>
            {traceOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          {traceOpen && (
            <pre className="max-h-48 overflow-auto border-t-2 border-ink bg-ink p-3 text-[11px] text-turmeric num-mono">
              {JSON.stringify(
                lastResponse
                  ? {
                      status: lastResponse.status,
                      action_taken: lastResponse.action_taken,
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

      {/* Manual Text Command Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSendTextCommand();
        }}
        className="flex items-center gap-2 border-t-2 border-ink pt-3"
      >
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder="Type command (e.g. Khata kholo)..."
          className="h-12 min-w-0 flex-1 rounded-xl border-2 border-ink bg-white px-3 text-sm font-semibold text-ink"
        />
        <button
          type="submit"
          disabled={sending || !inputText.trim()}
          aria-label="Send command"
          className="tactile-btn inline-flex h-12 w-12 shrink-0 items-center justify-center bg-ink text-turmeric"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
