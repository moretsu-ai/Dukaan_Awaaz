import { ChevronRight, Volume2, X } from "lucide-react";
import { STEP_LEARN_STEPS, useAudioAssist } from "../context/AudioAssistContext";

export function StepLearnBar(): JSX.Element | null {
  const {
    stepLearnEnabled,
    stepLearnDismissed,
    stepLearnIndex,
    advanceStepLearn,
    dismissStepLearn,
    speak,
  } = useAudioAssist();

  if (!stepLearnEnabled || stepLearnDismissed) return null;

  const step = STEP_LEARN_STEPS[stepLearnIndex] ?? STEP_LEARN_STEPS[0];
  const isLast = stepLearnIndex + 1 >= STEP_LEARN_STEPS.length;

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-ink bg-indigoDeep px-4 py-3 text-white shadow-tactile dark:border-[#E2DDD0] dark:bg-[#172554]">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="rounded border border-ink bg-turmeric px-2 py-0.5 text-[11px] font-extrabold text-[#111111] num-mono">
            {stepLearnIndex + 1}/{STEP_LEARN_STEPS.length}
          </span>
          <p className="truncate text-sm font-extrabold">{step.title}</p>
        </div>
        <p className="mt-1 text-xs text-blue-100">{step.hindiHint}</p>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => speak(`${step.title}. ${step.hindiHint}`)}
          aria-label="Hear guide step"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border-2 border-ink bg-white text-ink shadow-tactile-sm dark:border-[#E2DDD0] dark:bg-[#242A35] dark:text-[#F8F6F0]"
        >
          <Volume2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={advanceStepLearn}
          className="inline-flex h-10 items-center gap-1 rounded-lg border-2 border-ink bg-turmeric px-3 text-xs font-extrabold text-[#111111] shadow-tactile-sm dark:border-[#000000]"
        >
          {isLast ? "Done" : "Next"}
          <ChevronRight className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={dismissStepLearn}
          aria-label="Dismiss guide"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border-2 border-white/40 bg-transparent text-white hover:bg-white/10"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
