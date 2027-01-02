import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronRight,
  Copy,
  Loader2,
  Square,
  Volume2,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { TamiAiMarkdown } from './TamiAiMarkdown';
import { TamiLoader, resolveCodeLoaderIconFromStep } from './TamiLoader';
import type { HeliumServerTask } from './HeliumTasksView';

interface InlineTaskBubbleProps {
  task: HeliumServerTask;
  onCopy: (id: string, text: string) => void;
  copiedId: string | null;
  onSpeak?: (id: string, text: string) => void;
  ttsActiveId?: string | null;
  ttsStatus?: 'idle' | 'loading' | 'playing';
}

/**
 * Chat-native inline Task bubble matching the reference video (00:43 - 01:12):
 * - Lives directly inside the normal chat conversation feed.
 * - Shows animated red-orange-yellow `Đang suy nghĩ` header while running.
 * - Collapses into `<Tiêu đề> >` once completed, expandable to reveal the
 *   vertical timeline (circle -> straight vertical line -> circle).
 * - Renders Markdown result right underneath with red-orange-yellow read-aloud button.
 */
export function InlineTaskBubble({
  task,
  onCopy,
  copiedId,
  onSpeak,
  ttsActiveId,
  ttsStatus = 'idle',
}: InlineTaskBubbleProps) {
  const isRunning = task.status === 'queued' || task.status === 'running';
  const isFailed = task.status === 'failed';
  const [expanded, setExpanded] = useState<boolean>(isRunning);

  // Pick the most recently started step still running per spec; fallback to Thinking/bongDen
  const activeThinkingSteps = task.steps.filter((s) => s.status === 'thinking');
  const currentStep =
    activeThinkingSteps.sort((a, b) => (b.startedAtMs || 0) - (a.startedAtMs || 0))[0] ||
    task.steps[task.currentStepIndex] ||
    task.steps[task.steps.length - 1];

  const activeLoaderLabel =
    currentStep?.status === 'thinking' && currentStep.title?.trim()
      ? currentStep.title.trim()
      : 'Thinking';
  const activeLoaderIcon =
    currentStep?.status === 'thinking'
      ? resolveCodeLoaderIconFromStep(currentStep.title, currentStep.status)
      : 'bongDen';

  const isCopied = copiedId === task.id;
  const isSpeakingThis = ttsActiveId === task.id && ttsStatus !== 'idle';

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="space-y-4"
    >
      {/* User Prompt Bubble (normal right-aligned chat bubble) */}
      <div className="flex justify-end">
        <div className="max-w-[85%] sm:max-w-[72%] rounded-[22px] rounded-tr-md px-4 py-2.5 bg-white/[0.09] border border-orange-200/14 text-[14.5px] leading-relaxed text-white shadow-sm whitespace-pre-wrap break-words">
          {task.prompt}
        </div>
      </div>

      {/* Assistant Task Output directly inside the same chat stream */}
      <div className="max-w-[96%] sm:max-w-[88%] space-y-2.5">
        {/* Thinking / Collapsible Progress Header */}
        {isRunning ? (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="w-full min-w-0 text-left group flex items-center gap-1 py-0.5 transition-colors"
            aria-label={`Đang thực hiện: ${activeLoaderLabel}`}
          >
            <div className="flex-1 min-w-0">
              <TamiLoader
                variant="code"
                label={activeLoaderLabel}
                icon={activeLoaderIcon}
                radius={14.4}
                fontSize={14}
              />
            </div>
            <ChevronRight
              className={`w-4 h-4 text-orange-200/55 shrink-0 transition-transform duration-200 ${
                expanded ? 'rotate-90' : ''
              }`}
            />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="w-full text-left group inline-flex items-center gap-2 py-1 text-[14px] font-semibold transition-colors"
          >
            {isFailed ? (
              <>
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                <span className="text-red-300">{task.title}</span>
              </>
            ) : (
              <span className="text-orange-100/85 group-hover:text-white transition-colors truncate">
                {task.title}
              </span>
            )}
            <ChevronRight
              className={`w-4 h-4 text-orange-200/55 shrink-0 transition-transform duration-200 ${
                expanded ? 'rotate-90' : ''
              }`}
            />
          </button>
        )}

        {/* Expandable Vertical Reasoning Timeline: Circle -> Straight Vertical Line -> Circle */}
        <AnimatePresence initial={false}>
          {expanded && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.22 }}
              className="overflow-hidden"
            >
              <div className="pl-2 py-1">
                {task.steps.map((step, idx) => {
                  const isLast = idx === task.steps.length - 1;
                  const stepThinking = step.status === 'thinking';
                  const stepDone = step.status === 'completed';
                  const stepFailed = step.status === 'failed';

                  return (
                    <div key={step.id} className="relative flex items-start gap-3.5">
                      {/* Strict vertical column: Circle node + vertical straight line */}
                      <div className="flex flex-col items-center shrink-0">
                        <div
                          className={`relative z-10 w-6 h-6 rounded-full flex items-center justify-center transition-all ${
                            stepDone
                              ? 'bg-gradient-to-br from-red-500 via-orange-500 to-amber-400 text-[#1a0905] shadow-[0_0_12px_rgba(249,115,22,0.45)]'
                              : stepThinking
                                ? 'bg-gradient-to-br from-red-500 via-orange-500 to-amber-400 text-[#1a0905] ring-4 ring-orange-500/25'
                                : stepFailed
                                  ? 'bg-red-600 text-white'
                                  : 'bg-white/[0.08] border border-orange-200/20 text-orange-200/50'
                          }`}
                        >
                          {stepDone ? (
                            <Check className="w-3.5 h-3.5 stroke-[2.8]" />
                          ) : stepThinking ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : stepFailed ? (
                            <AlertCircle className="w-3.5 h-3.5" />
                          ) : (
                            <span className="text-[10px] font-bold">{step.stepNumber}</span>
                          )}
                        </div>

                        {!isLast && (
                          <div
                            className={`w-[2px] min-h-[34px] flex-1 my-1 rounded-full ${
                              stepDone
                                ? 'bg-gradient-to-b from-red-500 via-orange-500 to-amber-400'
                                : stepThinking
                                  ? 'bg-gradient-to-b from-orange-400 via-orange-500/40 to-white/10'
                                  : 'bg-white/[0.10]'
                            }`}
                          />
                        )}
                      </div>

                      {/* Step text & reasoning */}
                      <div className={`min-w-0 flex-1 ${isLast ? 'pb-1' : 'pb-4'}`}>
                        <div className="flex items-center gap-2">
                          <p
                            className={`text-[13px] font-semibold leading-snug ${
                              stepDone || stepThinking ? 'text-white' : 'text-orange-200/55'
                            }`}
                          >
                            {step.title}
                          </p>
                          {stepDone && (
                            <span className="text-[11px] text-amber-300/80">· Hoàn thành</span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[12.5px] text-orange-100/68 leading-relaxed">
                          {step.reasoning}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Task Result rendered directly in normal chat typography */}
        {task.result && (
          <div className="pt-1 text-[14.5px] leading-relaxed text-orange-50/95">
            <TamiAiMarkdown text={task.result} />
          </div>
        )}

        {isFailed && task.error && (
          <p className="text-[13px] text-red-300 leading-relaxed">{task.error}</p>
        )}

        {/* Action Row (Copy + Red-Orange-Yellow Read-Aloud Pill like video 01:09) */}
        {task.status === 'completed' && task.result && (
          <div className="flex items-center gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => onCopy(task.id, task.result || '')}
              aria-label="Sao chép kết quả"
              className="h-8 px-2.5 rounded-full inline-flex items-center gap-1.5 text-[11px] font-medium text-orange-200/65 hover:text-white hover:bg-white/[0.08] transition-colors"
            >
              {isCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-amber-300" />
                  <span className="text-amber-300">Đã chép</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Sao chép</span>
                </>
              )}
            </button>

            {onSpeak && (
              <button
                type="button"
                onClick={() => onSpeak(task.id, task.result || '')}
                aria-label={isSpeakingThis ? 'Dừng đọc' : 'Đọc thành tiếng'}
                className={`h-8 px-3 rounded-full inline-flex items-center gap-1.5 text-[11px] font-semibold transition-all ${
                  isSpeakingThis
                    ? 'bg-gradient-to-r from-red-500 via-orange-500 to-amber-400 text-[#1a0905] shadow-[0_0_16px_rgba(249,115,22,0.45)]'
                    : 'text-orange-200/70 hover:text-amber-200 hover:bg-white/[0.08]'
                }`}
              >
                {ttsActiveId === task.id && ttsStatus === 'loading' ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Đang tạo…</span>
                  </>
                ) : ttsActiveId === task.id && ttsStatus === 'playing' ? (
                  <>
                    <Square className="w-3 h-3 fill-current" />
                    <span>Dừng</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Nghe</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}

        {task.status === 'completed' && task.result && (
          <p className="text-[11px] text-zinc-400/70 leading-normal pt-0.5">
            Tami AI có thể mắc sai sót. Hãy kiểm tra lại thông tin quan trọng.
          </p>
        )}
      </div>
    </motion.div>
  );
}
