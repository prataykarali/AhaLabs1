import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  HelpCircle,
  Lock,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Send,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import type { BoardAnnotation, ByokKeys, MascotTone, QuizQuestion, WhiteboardLesson } from '../shared/types';
import { apiPostJson, ClientApiError } from '../lib/apiClient';
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  collectVisiblePrimitives,
  estimateStepDurationSeconds,
  formatStopwatch,
  isLongLecture,
} from '../utils/whiteboardMath';
import { BoardPrimitiveRenderer } from './BoardPrimitiveRenderer';
import { UserScratchpad } from './UserScratchpad';

interface WhiteboardStageProps {
  lesson: WhiteboardLesson;
  scratchpadAnnotations: BoardAnnotation[];
  onUpdateScratchpad: (next: BoardAnnotation[]) => void;
  byok: ByokKeys;
  onUpdateLesson: (next: WhiteboardLesson) => void;
  onByokNeeded: (err: ClientApiError, retry: () => void) => void;
  onBackHome: () => void;
  onMascotReact: (mood: string, message: string, tone?: MascotTone) => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

export function WhiteboardStage({
  lesson,
  scratchpadAnnotations,
  onUpdateScratchpad,
  byok,
  onUpdateLesson,
  onByokNeeded,
  onBackHome,
  onMascotReact,
}: WhiteboardStageProps) {
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [revealedCount, setRevealedCount] = useState(1);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [audioFinishedForStep, setAudioFinishedForStep] = useState(false);
  const [boardSurfaceMode, setBoardSurfaceMode] = useState<'ai' | 'scratchpad' | 'split'>('ai');

  // Stopwatch & duration warning
  const [elapsedSeconds, setElapsedSeconds] = useState(lesson.elapsedSeconds ?? 0);
  const [warningDismissed, setWarningDismissed] = useState(false);

  // Live Quiz Popup on Board (pauses lecture & stopwatch automatically)
  const [activeQuizPopup, setActiveQuizPopup] = useState<QuizQuestion | null>(null);
  const [triggeredQuizIds, setTriggeredQuizIds] = useState<Record<string, boolean>>({});

  // Mid-lecture interrupt + Resume-in-context
  const [interruptInput, setInterruptInput] = useState('');
  const [isInterrupting, setIsInterrupting] = useState(false);
  const [resumeContext, setResumeContext] = useState<{ stepIndex: number; title: string } | null>(null);

  // Background chapter expansion
  const [isExpandingChapters, setIsExpandingChapters] = useState(false);
  const expandedChaptersRef = useRef<Set<number>>(new Set());

  const [isListening, setIsListening] = useState(false);
  const [sideTab, setSideTab] = useState<'transcript' | 'quiz'>('transcript');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const speechSeqRef = useRef(0);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const lessonRef = useRef(lesson);
  lessonRef.current = lesson;

  const currentStep = lesson.steps[activeStepIndex] ?? lesson.steps[0];
  const longWarning = lesson.longLectureWarning || isLongLecture(lesson.estimatedMinutes);

  // Reset audio cleanly on unmount
  useEffect(() => {
    return () => {
      speechSeqRef.current += 1;
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Live Stopwatch — ticks ONLY when playing and NOT paused on a live quiz or interrupt
  useEffect(() => {
    if (!isPlaying || activeQuizPopup || isInterrupting) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isPlaying, activeQuizPopup, isInterrupting]);

  // Progressive primitive reveal within the current step
  useEffect(() => {
    if (!currentStep) return;
    setRevealedCount(1);
    const total = currentStep.primitives.length;
    if (total <= 1) return;
    const interval = window.setInterval(() => {
      setRevealedCount((prev) => {
        if (prev >= total) {
          window.clearInterval(interval);
          return prev;
        }
        return prev + 1;
      });
    }, 520);
    return () => window.clearInterval(interval);
  }, [activeStepIndex, currentStep?.id, currentStep?.primitives.length]);

  // Trigger Live MCQ Checkpoint Popup AFTER the step finishes revealing/speaking (never immediately at 00:02)
  useEffect(() => {
    if (!isPlaying || !currentStep?.checkpointQuizId || activeQuizPopup) return;
    const totalPrimitives = currentStep.primitives.length;
    if (revealedCount < totalPrimitives) return;
    if (audioEnabled && !audioFinishedForStep) return;

    const qId = currentStep.checkpointQuizId;
    if (triggeredQuizIds[qId]) return;
    const foundQuiz = (lesson.quiz ?? []).find((q) => q.id === qId);
    if (!foundQuiz || foundQuiz.selectedIndex !== undefined) return;

    const popupTimer = window.setTimeout(() => {
      setTriggeredQuizIds((prev) => ({ ...prev, [qId]: true }));
      setIsPlaying(false);
      setActiveQuizPopup(foundQuiz);
      onMascotReact('Checkpoint Quiz', 'Lecture paused for a quick live check on the board!', 'warning');
    }, 1800);
    return () => window.clearTimeout(popupTimer);
  }, [
    isPlaying,
    revealedCount,
    audioEnabled,
    audioFinishedForStep,
    currentStep?.checkpointQuizId,
    currentStep?.primitives.length,
    activeQuizPopup,
    triggeredQuizIds,
    lesson.quiz,
    onMascotReact,
  ]);

  // Serialized, echo-free Edge Neural TTS narration (strictly 1 utterance at a time)
  useEffect(() => {
    const seq = ++speechSeqRef.current;

    const stopAllAudio = () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.onended = null;
        audioRef.current.onerror = null;
        audioRef.current = null;
      }
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };

    stopAllAudio();
    setAudioFinishedForStep(false);

    if (!audioEnabled || !isPlaying || activeQuizPopup || !currentStep?.spokenNarration) {
      setIsSpeaking(false);
      setAudioFinishedForStep(true);
      return;
    }

    const speakText = currentStep.spokenNarration.trim();

    async function speakOnce() {
      try {
        setIsSpeaking(true);
        const res = await fetch('/api/tutor/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: speakText, language: lesson.language }),
        });
        if (!res.ok) throw new Error('Edge TTS unavailable');
        const blob = await res.blob();
        if (seq !== speechSeqRef.current) return;

        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onended = () => {
          URL.revokeObjectURL(url);
          if (seq === speechSeqRef.current) {
            setIsSpeaking(false);
            setAudioFinishedForStep(true);
          }
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          if (seq === speechSeqRef.current) {
            setIsSpeaking(false);
            setAudioFinishedForStep(true);
          }
        };
        await audio.play();
      } catch {
        if (seq !== speechSeqRef.current) return;
        if ('speechSynthesis' in window) {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(speakText);
          utter.rate = 1.0;
          utter.onend = () => {
            if (seq === speechSeqRef.current) {
              setIsSpeaking(false);
              setAudioFinishedForStep(true);
            }
          };
          utter.onerror = () => {
            if (seq === speechSeqRef.current) {
              setIsSpeaking(false);
              setAudioFinishedForStep(true);
            }
          };
          window.speechSynthesis.speak(utter);
        } else {
          setIsSpeaking(false);
          setAudioFinishedForStep(true);
        }
      }
    }

    void speakOnce();
    return () => {
      speechSeqRef.current += 1;
      stopAllAudio();
    };
  }, [activeStepIndex, audioEnabled, isPlaying, activeQuizPopup, currentStep?.id, currentStep?.spokenNarration, lesson.language]);

  // Synchronized Step Auto-Advance (never cuts off speech mid-sentence!)
  useEffect(() => {
    if (!isPlaying || activeQuizPopup || isInterrupting || !currentStep) return;
    if (activeStepIndex >= lesson.steps.length - 1) return;
    if (audioEnabled && !audioFinishedForStep) return;

    const minWaitMs = audioEnabled ? 1600 : estimateStepDurationSeconds(currentStep) * 1000;
    const timer = window.setTimeout(() => {
      setActiveStepIndex((idx) => Math.min(lesson.steps.length - 1, idx + 1));
    }, minWaitMs);
    return () => window.clearTimeout(timer);
  }, [
    isPlaying,
    activeQuizPopup,
    isInterrupting,
    activeStepIndex,
    lesson.steps.length,
    audioEnabled,
    audioFinishedForStep,
    currentStep,
  ]);

  // Background Chapter Expansion so longer AI-generated lectures never stop after 5 mins
  useEffect(() => {
    if (!lesson.hasMoreChapters || isExpandingChapters) return;
    if (lesson.id.startsWith('sample_')) return;
    const chaptersDone = Math.max(1, Math.floor(lesson.steps.length / 3));
    if (activeStepIndex < lesson.steps.length - 2 && lesson.steps.length >= 6) return;
    if (expandedChaptersRef.current.has(chaptersDone)) return;
    const targetTotalSteps = lesson.lectureDepth === 'deep' ? 12 : lesson.lectureDepth === 'standard' ? 9 : 6;
    if (lesson.steps.length >= targetTotalSteps) return;

    expandedChaptersRef.current.add(chaptersDone);
    setIsExpandingChapters(true);
    void (async () => {
      try {
        const res = await apiPostJson<{
          steps: WhiteboardLesson['steps'];
          newQuiz?: QuizQuestion | null;
        }>('/api/tutor/lesson/expand', { lesson: lessonRef.current, chapterIndex: chaptersDone }, byok);

        if (res.steps && res.steps.length > 0) {
          const latest = lessonRef.current;
          const nextTranscript = [
            ...latest.transcript,
            ...res.steps.map((s, idx) => ({
              id: `tr_exp_${Date.now()}_${idx}`,
              speaker: 'tutor' as const,
              text: s.spokenNarration,
              stepIndex: latest.steps.length + idx,
              timestamp: new Date().toISOString(),
            })),
          ];
          const nextQuizzes =
            res.newQuiz && !(latest.quiz ?? []).some((q) => q.id === res.newQuiz!.id)
              ? [...(latest.quiz ?? []), res.newQuiz]
              : latest.quiz ?? [];

          onUpdateLesson({
            ...latest,
            steps: [...latest.steps, ...res.steps],
            transcript: nextTranscript,
            quiz: nextQuizzes,
            hasMoreChapters: latest.steps.length + res.steps.length < targetTotalSteps,
          });
        }
      } catch {
        // Silent retry available if user clicks "Load More Chapters"
      } finally {
        setIsExpandingChapters(false);
      }
    })();
  }, [activeStepIndex, lesson.hasMoreChapters, lesson.lectureDepth, lesson.steps.length, isExpandingChapters, byok, onUpdateLesson]);

  const visiblePrimitives = useMemo(
    () => collectVisiblePrimitives(lesson.steps, activeStepIndex, revealedCount),
    [lesson.steps, activeStepIndex, revealedCount]
  );

  const handleInterruptSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = interruptInput.trim();
    if (!q || isInterrupting) return;

    const pausedAtStep = activeStepIndex;
    const pausedStepTitle = currentStep?.title || `Step ${pausedAtStep + 1}`;
    setIsPlaying(false);
    setIsInterrupting(true);
    setErrorBanner(null);

    const runCall = async () => {
      try {
        const result = await apiPostJson<{
          reply: string;
          newStep: WhiteboardLesson['steps'][number];
        }>(
          '/api/tutor/interrupt',
          {
            lesson: lessonRef.current,
            studentQuestion: q,
            currentStepIndex: pausedAtStep,
          },
          byok
        );

        const latest = lessonRef.current;
        const insertAt = Math.min(latest.steps.length, pausedAtStep + 1);
        const nextSteps = [
          ...latest.steps.slice(0, insertAt),
          result.newStep,
          ...latest.steps.slice(insertAt),
        ].map((s, i) => ({ ...s, stepNumber: i + 1 }));

        const nextTranscript = [
          ...latest.transcript,
          {
            id: `tr_u_${Date.now()}`,
            speaker: 'student' as const,
            text: q,
            timestamp: new Date().toISOString(),
          },
          {
            id: `tr_t_${Date.now() + 1}`,
            speaker: 'tutor' as const,
            text: result.reply,
            stepIndex: insertAt,
            timestamp: new Date().toISOString(),
          },
        ];

        onUpdateLesson({
          ...latest,
          steps: nextSteps,
          transcript: nextTranscript,
        });
        setInterruptInput('');
        setActiveStepIndex(insertAt);
        setResumeContext({
          stepIndex: Math.min(nextSteps.length - 1, pausedAtStep + 2 < nextSteps.length ? pausedAtStep + 2 : pausedAtStep),
          title: pausedStepTitle,
        });
        onMascotReact('Question Answered', 'Added visual clarification — click Resume Lecture to continue!', 'celebrate');
      } catch (err) {
        if (err instanceof ClientApiError && err.isByokRecoverable) {
          onByokNeeded(err, () => void runCall());
        } else {
          setErrorBanner(err instanceof Error ? err.message : 'Could not send question.');
        }
      } finally {
        setIsInterrupting(false);
      }
    };

    await runCall();
  };

  const handleResumeAfterQuery = () => {
    if (!resumeContext) return;
    const target = Math.max(0, Math.min(lesson.steps.length - 1, resumeContext.stepIndex));
    setResumeContext(null);
    setActiveStepIndex(target);
    setIsPlaying(true);
    onMascotReact('Resumed Lecture', `Continuing from "${lesson.steps[target]?.title}"!`, 'speaking');
  };

  const toggleVoiceMic = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setErrorBanner('Voice transcription requires Chrome/Edge Web Speech support; type your question below.');
      return;
    }

    const rec = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
      stop: () => void;
    };
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setInterruptInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);
    recognitionRef.current = rec;
    setIsListening(true);
    rec.start();
  };

  const handleExportPng = () => {
    const svg = svgRef.current;
    if (!svg) return;
    const xml = new XMLSerializer().serializeToString(svg);
    const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = BOARD_WIDTH;
      canvas.height = BOARD_HEIGHT;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFEF9';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pngUrl = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = pngUrl;
        link.download = `${lesson.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
        link.click();
        onMascotReact('Board Snapshot', 'Exported AI whiteboard snapshot as PNG!', 'celebrate');
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleSelectQuizAnswer = (qId: string, optionIdx: number) => {
    const targetQ = (lesson.quiz ?? []).find((q) => q.id === qId);
    const updatedQuizList = (lesson.quiz ?? []).map((q) =>
      q.id === qId ? { ...q, selectedIndex: optionIdx } : q
    );
    onUpdateLesson({ ...lesson, quiz: updatedQuizList });

    if (activeQuizPopup && activeQuizPopup.id === qId) {
      setActiveQuizPopup({ ...activeQuizPopup, selectedIndex: optionIdx });
    }

    if (targetQ) {
      if (optionIdx === targetQ.correctIndex) {
        onMascotReact('Spot On!', 'Correct answer! Click Resume Lecture to continue.', 'celebrate');
      } else {
        onMascotReact('Exam Trap Caught', targetQ.trapNote || 'Review the explanation before resuming.', 'warning');
      }
    }
  };

  const handleResumeFromQuizPopup = () => {
    setActiveQuizPopup(null);
    if (activeStepIndex < lesson.steps.length - 1) {
      setActiveStepIndex((i) => i + 1);
    }
    setIsPlaying(true);
  };

  const targetTotalSec = Math.max(60, lesson.estimatedMinutes * 60);

  return (
    <section className="max-w-[1520px] mx-auto px-4 md:px-6 py-5 space-y-4" aria-label="Interactive Whiteboard Classroom">
      {/* Top Lesson Header with Stopwatch, Duration Estimate & Surface Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl space-pill-btn text-xs font-semibold transition-all whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            New Topic
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
              <span>{lesson.subject}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{lesson.mode} mode</span>
              <span aria-hidden="true">·</span>
              <span>Est. {lesson.estimatedMinutes} min lecture</span>
              {isExpandingChapters && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[var(--accent-cobalt)]">Loading next chapter…</span>
                </>
              )}
            </div>
            <h1 className="font-display text-lg md:text-2xl font-bold truncate">{lesson.title}</h1>
          </div>
        </div>

        {/* Live Stopwatch + Board Switch + Export */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            data-testid="lecture-stopwatch"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-mono-tabular font-semibold"
            aria-label="Lecture stopwatch"
          >
            <Clock className={`w-3.5 h-3.5 ${isPlaying && !activeQuizPopup ? 'text-[var(--accent-emerald)]' : 'text-[var(--accent-gold)]'}`} />
            <span>{formatStopwatch(elapsedSeconds)}</span>
            <span className="text-[var(--text-muted)]">/ {formatStopwatch(targetTotalSec)}</span>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => setBoardSurfaceMode('ai')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                boardSurfaceMode === 'ai' ? 'bg-[var(--bg-elevated)] text-[var(--text-ink)]' : 'text-[var(--text-muted)]'
              }`}
            >
              AI Board
            </button>
            <button
              type="button"
              data-testid="tab-scratchpad"
              onClick={() => setBoardSurfaceMode('scratchpad')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                boardSurfaceMode === 'scratchpad' ? 'bg-[var(--bg-elevated)] text-[var(--text-ink)]' : 'text-[var(--text-muted)]'
              }`}
            >
              My Scratchpad
            </button>
            <button
              type="button"
              onClick={() => setBoardSurfaceMode('split')}
              className={`hidden sm:inline-block px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                boardSurfaceMode === 'split' ? 'bg-[var(--bg-elevated)] text-[var(--text-ink)]' : 'text-[var(--text-muted)]'
              }`}
            >
              Split View
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              const nextAudio = !audioEnabled;
              setAudioEnabled(nextAudio);
              if (!nextAudio && audioRef.current) {
                audioRef.current.pause();
              }
            }}
            aria-label={audioEnabled ? 'Mute tutor voice' : 'Unmute tutor voice'}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl space-pill-btn text-xs font-semibold transition-all whitespace-nowrap shrink-0"
          >
            {audioEnabled ? <Volume2 className="w-3.5 h-3.5 text-[var(--accent-cobalt)]" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>{isSpeaking ? 'Speaking' : audioEnabled ? 'Voice On' : 'Muted'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportPng}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl space-pill-btn text-xs font-semibold transition-all whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-[var(--accent-gold)]" />
            Export PNG
          </button>
        </div>
      </div>

      {/* Long Lecture Warning Banner (30–60 min) */}
      {longWarning && !warningDismissed && (
        <div
          role="status"
          data-testid="long-lecture-warning"
          className="rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-xs md:text-sm"
          style={{
            backgroundColor: 'var(--alert-amber-bg)',
            border: '1px solid var(--alert-amber-border)',
            color: 'var(--alert-amber-text)',
          }}
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 text-[var(--accent-gold)]" />
            <span>
              <strong>Long Lecture Notice (~{lesson.estimatedMinutes} min):</strong> This deep-dive lecture spans multiple chapters (30–60 min range). Use the live stopwatch, pause anytime, or jump between step chips below.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setWarningDismissed(true)}
            className="px-2.5 py-1 rounded-lg text-xs font-semibold hover:bg-black/15 shrink-0"
          >
            Got it
          </button>
        </div>
      )}

      {/* Resume-in-Context Banner after Student Interrupts */}
      {resumeContext && (
        <div
          data-testid="resume-lecture-banner"
          className="rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs md:text-sm"
          style={{
            backgroundColor: 'var(--alert-emerald-bg)',
            border: '1px solid var(--alert-emerald-border)',
            color: 'var(--alert-emerald-text)',
          }}
        >
          <span>
            <strong>Question answered!</strong> Ready to resume where we paused: <em>{resumeContext.title}</em>
          </span>
          <button
            type="button"
            onClick={handleResumeAfterQuery}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[var(--accent-gold)] text-[#070B14] text-xs font-bold hover:brightness-105"
          >
            <Play className="w-3.5 h-3.5" />
            Resume Lecture
          </button>
        </div>
      )}

      {/* Main Split Workspace: Board Canvas(es) + Right Tutor Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-9 space-y-4">
          {/* AI Teaching Board (Strictly Read-Only — User Cannot Draw or Write Here) */}
          {(boardSurfaceMode === 'ai' || boardSurfaceMode === 'split') && (
            <div className="pixar-card rounded-3xl overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-muted)]">
                  <Lock className="w-3.5 h-3.5 text-[var(--accent-cobalt)]" />
                  <span>AI Teaching Board (Read-Only · Full-Canvas Left-to-Right)</span>
                </div>
                <div className="flex items-center gap-2">
                  {(lesson.quiz?.length ?? 0) > 0 && (
                    <button
                      type="button"
                      data-testid="pop-quiz-button"
                      onClick={() => {
                        const nextQ =
                          (lesson.quiz ?? []).find((q) => q.selectedIndex === undefined) ?? lesson.quiz?.[0];
                        if (nextQ) {
                          setIsPlaying(false);
                          setActiveQuizPopup(nextQ);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg space-pill-btn text-xs font-semibold text-[var(--accent-gold)]"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      Pop Live MCQ
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setBoardSurfaceMode(boardSurfaceMode === 'split' ? 'ai' : 'scratchpad')}
                    className="text-xs font-semibold text-[var(--accent-cobalt)] hover:underline"
                  >
                    {boardSurfaceMode === 'split' ? 'Focus AI Board' : 'Open My Scratchpad →'}
                  </button>
                </div>
              </div>

              <div className="relative notebook-paper aspect-[5/3] w-full select-none">
                <svg
                  ref={svgRef}
                  data-testid="whiteboard-svg"
                  viewBox={`0 0 ${BOARD_WIDTH} ${BOARD_HEIGHT}`}
                  className="w-full h-full pointer-events-none"
                >
                  <defs>
                    <marker id="ah-arrow" markerWidth="11" markerHeight="11" refX="8" refY="4" orient="auto">
                      <polygon points="0 0, 9 4, 0 8" fill="currentColor" />
                    </marker>
                  </defs>
                  {visiblePrimitives.map((prim) => (
                    <BoardPrimitiveRenderer key={`${prim.id}_${activeStepIndex}`} prim={prim} />
                  ))}
                </svg>

                {/* Live Quiz MCQ Pop-Up Overlay on the Board (Pauses Lecture & Stopwatch!) */}
                {activeQuizPopup && (
                  <div
                    role="dialog"
                    aria-modal="true"
                    data-testid="live-quiz-popup"
                    className="absolute inset-0 bg-[#0B1024]/82 backdrop-blur-sm flex items-center justify-center p-4 md:p-8 z-20"
                  >
                    <div className="w-full max-w-2xl rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-2xl p-6 md:p-7 space-y-4 text-[var(--text-ink)]">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <span className="text-xs font-bold text-[var(--accent-gold)]">
                            Live Checkpoint Quiz · Lecture Paused
                          </span>
                          <h2 className="font-display text-lg md:text-xl font-bold leading-snug">
                            {activeQuizPopup.question}
                          </h2>
                        </div>
                        <button
                          type="button"
                          onClick={handleResumeFromQuizPopup}
                          aria-label="Skip quiz and resume lecture"
                          className="text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-ink)] px-2 py-1"
                        >
                          Skip
                        </button>
                      </div>

                      <fieldset className="space-y-2.5">
                        <legend className="sr-only">Choose the best answer</legend>
                        {activeQuizPopup.options.map((opt, idx) => {
                          const answered = activeQuizPopup.selectedIndex !== undefined;
                          const isSelected = activeQuizPopup.selectedIndex === idx;
                          const isCorrect = activeQuizPopup.correctIndex === idx;
                          return (
                            <label
                              key={idx}
                              className={`flex items-center gap-3.5 w-full px-4 py-3 rounded-2xl border cursor-pointer transition-all text-sm ${
                                answered && isCorrect
                                  ? 'border-emerald-500/70 bg-emerald-500/15 font-semibold'
                                  : answered && isSelected && !isCorrect
                                    ? 'border-rose-500/70 bg-rose-500/15'
                                    : isSelected
                                      ? 'border-[var(--accent-gold)] bg-[var(--bg-elevated)]'
                                      : 'border-[var(--border-subtle)] bg-[var(--bg-input)] hover:bg-[var(--bg-elevated)]'
                              }`}
                            >
                              <input
                                type="radio"
                                name={`live_mcq_${activeQuizPopup.id}`}
                                value={idx}
                                checked={isSelected}
                                onChange={() => handleSelectQuizAnswer(activeQuizPopup.id, idx)}
                                className="w-4 h-4 accent-[#FFD24C] shrink-0"
                              />
                              <span className="w-7 h-7 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center text-xs font-bold shrink-0">
                                {OPTION_LETTERS[idx] || idx + 1}
                              </span>
                              <span className="flex-1">{opt}</span>
                              {answered && isCorrect && <CheckCircle2 className="w-4 h-4 text-[var(--accent-emerald)] shrink-0" />}
                              {answered && isSelected && !isCorrect && <XCircle className="w-4 h-4 text-[var(--accent-coral)] shrink-0" />}
                            </label>
                          );
                        })}
                      </fieldset>

                      {activeQuizPopup.selectedIndex !== undefined && (
                        <div className="rounded-2xl p-3.5 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs leading-relaxed space-y-1">
                          <p>
                            <strong className="text-[var(--accent-emerald)]">Explanation:</strong> {activeQuizPopup.explanation}
                          </p>
                          <p className="text-[var(--text-muted)]">
                            <strong>Trap to avoid:</strong> {activeQuizPopup.trapNote}
                          </p>
                        </div>
                      )}

                      <div className="flex items-center justify-end gap-3 pt-1">
                        <button
                          type="button"
                          data-testid="quiz-resume-button"
                          onClick={handleResumeFromQuizPopup}
                          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent-gold)] text-[#070B14] text-xs font-bold hover:brightness-105 transition-all"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Resume Lecture
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Socratic Nudge Bar in Homework Mode */}
                {currentStep?.socraticPrompt && !activeQuizPopup && (
                  <div className="absolute bottom-3 left-3 right-3 bg-[#0D1433]/95 backdrop-blur-xs border border-[#FFD24C]/55 rounded-2xl px-4 py-2.5 shadow-lg flex items-center justify-between gap-3 text-slate-100">
                    <p className="text-xs md:text-sm font-medium">
                      <span className="font-hand text-base text-[var(--accent-gold)] mr-1.5">Your turn:</span>
                      {currentStep.socraticPrompt}
                    </p>
                    <button
                      type="button"
                      onClick={() => setInterruptInput('I think we should ')}
                      className="px-3 py-1.5 rounded-lg bg-[var(--accent-gold)] text-[#070B14] text-xs font-bold whitespace-nowrap shrink-0"
                    >
                      Reply
                    </button>
                  </div>
                )}
              </div>

              {/* Playback & Step Scrubber Controls */}
              <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsPlaying(false);
                      setActiveStepIndex((i) => Math.max(0, i - 1));
                    }}
                    disabled={activeStepIndex === 0}
                    aria-label="Previous step"
                    className="p-2 rounded-xl space-pill-btn disabled:opacity-40 transition-all"
                  >
                    <SkipBack className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    data-testid="lecture-play-pause"
                    onClick={() => setIsPlaying((p) => !p)}
                    aria-label={isPlaying ? 'Pause lecture' : 'Play lecture'}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent-gold)] text-[#070B14] text-xs font-bold hover:brightness-105 transition-all whitespace-nowrap shrink-0"
                  >
                    {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {isPlaying ? 'Pause' : 'Play'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsPlaying(false);
                      setActiveStepIndex((i) => Math.min(lesson.steps.length - 1, i + 1));
                    }}
                    disabled={activeStepIndex >= lesson.steps.length - 1}
                    aria-label="Next step"
                    className="p-2 rounded-xl space-pill-btn disabled:opacity-40 transition-all"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveStepIndex(0);
                      setElapsedSeconds(0);
                      setIsPlaying(true);
                    }}
                    aria-label="Restart lecture from step 1"
                    className="p-2 rounded-xl space-pill-btn transition-all"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </div>

                {/* Step Chips */}
                <div className="flex items-center gap-1.5 overflow-x-auto max-w-full">
                  {lesson.steps.map((step, idx) => (
                    <button
                      key={`${step.id}_${idx}`}
                      type="button"
                      onClick={() => {
                        setIsPlaying(false);
                        setActiveStepIndex(idx);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        idx === activeStepIndex
                          ? 'bg-[var(--accent-gold)] text-[#070B14] font-bold'
                          : idx < activeStepIndex
                            ? 'bg-[var(--bg-elevated)] text-[var(--text-ink)]'
                            : 'text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]'
                      }`}
                    >
                      {idx + 1}. {step.title}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Separate Student Scratchpad Board */}
          {(boardSurfaceMode === 'scratchpad' || boardSurfaceMode === 'split') && (
            <div className="pixar-card rounded-3xl p-4">
              <UserScratchpad
                title={lesson.title}
                annotations={scratchpadAnnotations}
                onChangeAnnotations={onUpdateScratchpad}
              />
            </div>
          )}
        </div>

        {/* Right Zone: Live Tutor Transcript, Interrupt & Quiz Deck */}
        <aside className="lg:col-span-3 space-y-4">
          <div className="pixar-card rounded-3xl p-4 space-y-4">
            <div className="flex items-center gap-1 p-1 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl">
              <button
                type="button"
                onClick={() => setSideTab('transcript')}
                className={`flex-1 py-2 px-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  sideTab === 'transcript' ? 'bg-[var(--bg-elevated)] text-[var(--text-ink)]' : 'text-[var(--text-muted)]'
                }`}
              >
                Tutor &amp; Ask
              </button>
              <button
                type="button"
                onClick={() => setSideTab('quiz')}
                className={`flex-1 py-2 px-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  sideTab === 'quiz' ? 'bg-[var(--bg-elevated)] text-[var(--text-ink)]' : 'text-[var(--text-muted)]'
                }`}
              >
                Quiz ({lesson.quiz?.length ?? 0})
              </button>
            </div>

            {sideTab === 'transcript' ? (
              <div className="space-y-3">
                <div className="max-h-[380px] overflow-y-auto space-y-2.5 pr-1">
                  {lesson.transcript.map((entry) => (
                    <div
                      key={entry.id}
                      className={`rounded-2xl px-3.5 py-2.5 text-xs md:text-sm leading-relaxed border ${
                        entry.speaker === 'student'
                          ? 'bg-[var(--bg-elevated)] border-[var(--accent-cobalt)]/35 text-[var(--text-ink)] ml-4'
                          : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-ink)] mr-2'
                      }`}
                    >
                      <span className="block text-[11px] font-semibold text-[var(--accent-cobalt)] mb-0.5">
                        {entry.speaker === 'student' ? 'You' : 'Ahaboard Tutor'}
                      </span>
                      {entry.text}
                    </div>
                  ))}
                </div>

                {errorBanner && (
                  <p
                    role="alert"
                    className="text-xs rounded-xl px-3 py-2"
                    style={{
                      backgroundColor: 'var(--alert-rose-bg)',
                      border: '1px solid var(--alert-rose-border)',
                      color: 'var(--alert-rose-text)',
                    }}
                  >
                    {errorBanner}
                  </p>
                )}

                <form onSubmit={handleInterruptSubmit} className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                  <label htmlFor="interrupt-question" className="text-xs font-semibold text-[var(--text-muted)] block">
                    Ask a question mid-lecture (pauses &amp; resumes)
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={toggleVoiceMic}
                      aria-label={isListening ? 'Stop voice question' : 'Speak question'}
                      className={`p-2.5 rounded-xl border transition-colors shrink-0 ${
                        isListening
                          ? 'bg-rose-500/20 border-rose-400 text-rose-300'
                          : 'space-pill-btn text-[var(--text-muted)]'
                      }`}
                    >
                      {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    </button>
                    <input
                      id="interrupt-question"
                      type="text"
                      value={interruptInput}
                      onChange={(e) => setInterruptInput(e.target.value)}
                      placeholder="Wait, why does..."
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl space-input text-xs focus:outline-none focus:ring-2 focus:ring-[var(--accent-cobalt)]"
                    />
                    <button
                      type="submit"
                      disabled={!interruptInput.trim() || isInterrupting}
                      aria-label="Send mid-lesson question"
                      className="p-2.5 rounded-xl bg-[var(--accent-gold)] text-[#070B14] disabled:opacity-40 hover:brightness-105 shrink-0"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              <div className="space-y-4 max-h-[470px] overflow-y-auto pr-1">
                {(lesson.traps?.length ?? 0) > 0 && (
                  <div
                    className="rounded-2xl p-3.5 space-y-2"
                    style={{
                      backgroundColor: 'var(--alert-amber-bg)',
                      border: '1px solid var(--alert-amber-border)',
                      color: 'var(--alert-amber-text)',
                    }}
                  >
                    <p className="text-xs font-bold flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Common Traps
                    </p>
                    <ul className="space-y-1 text-xs list-disc pl-4">
                      {lesson.traps!.map((trap, i) => (
                        <li key={i}>{trap}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {(lesson.quiz?.length ?? 0) === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-4 text-center">
                    Quiz checkpoints appear automatically as the lecture progresses.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {lesson.quiz!.map((q, qIdx) => {
                      const answered = q.selectedIndex !== undefined;
                      return (
                        <div key={q.id} className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 space-y-2.5">
                          <p className="text-xs font-bold leading-snug">
                            Q{qIdx + 1}. {q.question}
                          </p>
                          <div className="space-y-1.5">
                            {q.options.map((opt, optIdx) => {
                              const isSelected = q.selectedIndex === optIdx;
                              const isRight = q.correctIndex === optIdx;
                              return (
                                <label
                                  key={optIdx}
                                  className={`flex items-center gap-2.5 w-full px-3 py-2 rounded-xl text-xs border cursor-pointer transition-colors ${
                                    answered && isRight
                                      ? 'border-emerald-500/60 bg-emerald-500/15 font-semibold'
                                      : answered && isSelected && !isRight
                                        ? 'border-rose-500/60 bg-rose-500/15'
                                        : 'border-[var(--border-subtle)] bg-[var(--bg-input)] hover:bg-[var(--bg-elevated)]'
                                  }`}
                                >
                                  <input
                                    type="radio"
                                    name={`sidebar_mcq_${q.id}`}
                                    checked={isSelected}
                                    onChange={() => handleSelectQuizAnswer(q.id, optIdx)}
                                    className="accent-[#FFD24C]"
                                  />
                                  <span className="font-bold text-[var(--accent-cobalt)]">{OPTION_LETTERS[optIdx]}.</span>
                                  <span className="flex-1">{opt}</span>
                                </label>
                              );
                            })}
                          </div>
                          {answered && (
                            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                              {q.explanation}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {lesson.syllabusOutline && lesson.syllabusOutline.length > 0 && (
            <div className="pixar-card rounded-3xl p-4 space-y-2">
              <p className="text-xs font-bold text-[var(--accent-cobalt)] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Lecture Chapters
              </p>
              <ul className="space-y-1 text-xs text-[var(--text-muted)]">
                {lesson.syllabusOutline.map((ch, idx) => (
                  <li key={idx}>{ch}</li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
