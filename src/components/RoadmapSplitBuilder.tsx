import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Heart,
  Loader2,
  Plus,
  Sparkles,
} from 'lucide-react';
import type { ByokKeys, NextWorkCatalogItem, RoadmapPlan, RoadmapPlanMode } from '../shared/types';
import { ClientApiError, apiPostJson, uploadAndExtractFile } from '../lib/apiClient';
import { NEXTWORK_CATALOG_ITEMS } from '../data/demoPresets';

interface ArchitectQuestion {
  id: string;
  prompt: string;
  options: string[];
}

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
  thoughtProcess?: string;
}

interface RoadmapSplitBuilderProps {
  initialTopic: string;
  planMode: RoadmapPlanMode;
  initialAttachmentText?: string;
  byok: ByokKeys;
  isGeneratingPlan: boolean;
  onCancel: () => void;
  onOpenCatalogItem: (item: NextWorkCatalogItem) => void;
  onGenerateFinalPlan: (params: {
    goal: string;
    planMode: RoadmapPlanMode;
    skillLevel: string;
    attachmentText?: string;
  }) => Promise<void>;
  onByokNeeded: (err: ClientApiError, retry: () => void) => void;
}

export function RoadmapSplitBuilder({
  initialTopic,
  planMode: initialPlanMode,
  initialAttachmentText,
  byok,
  isGeneratingPlan,
  onCancel,
  onOpenCatalogItem,
  onGenerateFinalPlan,
  onByokNeeded,
}: RoadmapSplitBuilderProps) {
  const [planMode, setPlanMode] = useState<RoadmapPlanMode>(initialPlanMode);
  const [turns, setTurns] = useState<ChatTurn[]>([{ role: 'user', content: initialTopic }]);
  const [questions, setQuestions] = useState<ArchitectQuestion[]>([]);
  const [activeQIndex, setActiveQIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [customAnswer, setCustomAnswer] = useState('');
  const [messageInput, setMessageInput] = useState('');
  const [attachmentText, setAttachmentText] = useState<string | undefined>(initialAttachmentText);
  const [expandedThoughts, setExpandedThoughts] = useState<Record<number, boolean>>({});
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [bookmarkedIds, setBookmarkedIds] = useState<Record<string, boolean>>({});
  const fileRef = useRef<HTMLInputElement | null>(null);
  const initializedRef = useRef(false);

  const askArchitect = async (history: ChatTurn[]) => {
    setChatBusy(true);
    setChatError(null);
    const run = async () => {
      try {
        const res = await apiPostJson<{
          thoughtProcess?: string;
          assistantReply: string;
          readyToDraft?: boolean;
          questions?: ArchitectQuestion[];
        }>(
          '/api/roadmap/create-chat',
          {
            topic: initialTopic,
            planMode,
            messages: history.map((t) => ({ role: t.role, content: t.content })),
            attachmentText,
          },
          byok
        );
        setTurns((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: res.assistantReply,
            thoughtProcess: res.thoughtProcess,
          },
        ]);
        if (Array.isArray(res.questions) && res.questions.length > 0) {
          setQuestions(res.questions);
          setActiveQIndex(0);
        }
      } catch (err) {
        if (err instanceof ClientApiError && err.isByokRecoverable) {
          if (history.length <= 1) {
            setTurns((prev) => [
              ...prev,
              {
                role: 'assistant',
                thoughtProcess: 'Structuring interactive clarifying prompts and matching While-we-talk tracks.',
                content: `Great choice! Let’s tailor your ${
                  planMode === 'single_project'
                    ? 'Single Side Project'
                    : planMode === 'course_x_project'
                      ? 'Course × Project curriculum'
                      : 'Multi-Project Roadmap'
                }. Answer the 3 quick prompts below or open a starter project on the right.`,
              },
            ]);
            setQuestions([
              {
                id: 'q1',
                prompt: 'What is your current experience level with this topic?',
                options: ['Brand new beginner', 'Know the basics', 'Built small apps', 'Experienced engineer'],
              },
              {
                id: 'q2',
                prompt: 'How do you prefer to learn & build?',
                options: ['Hands-on coding + video walkthroughs', 'Concept-first lectures + architecture diagrams', 'Fast production sprint'],
              },
              {
                id: 'q3',
                prompt: 'What final outcome do you want to ship?',
                options: ['Deployed web app + GitHub repo', 'Course study portfolio + VS Code MCP kit', 'Exam mastery + reference implementation'],
              },
            ]);
            setActiveQIndex(0);
          } else {
            onByokNeeded(err, () => void run());
          }
        } else {
          setChatError(err instanceof Error ? err.message : 'Unable to reach Roadmap Architect.');
        }
      } finally {
        setChatBusy(false);
      }
    };
    await run();
  };

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    void askArchitect([{ role: 'user', content: initialTopic }]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentQuestion = questions[activeQIndex];

  const handleSelectOption = (optionText: string) => {
    if (!currentQuestion) return;
    const nextAnswers = { ...answers, [currentQuestion.id]: optionText };
    setAnswers(nextAnswers);
    if (activeQIndex + 1 < questions.length) {
      setActiveQIndex(activeQIndex + 1);
      setCustomAnswer('');
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageInput.trim() || chatBusy) return;
    const nextTurns: ChatTurn[] = [...turns, { role: 'user', content: messageInput.trim() }];
    setTurns(nextTurns);
    setMessageInput('');
    await askArchitect(nextTurns);
  };

  const handleAttachFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const extracted = await uploadAndExtractFile(file, byok);
      setAttachmentText((prev) => `${prev ? `${prev}\n` : ''}${extracted.extractedText}`);
      setTurns((prev) => [
        ...prev,
        { role: 'user', content: `Attached verified reference: ${extracted.fileName}` },
      ]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Attachment blocked by Elephant-Goldfish Security Guard.');
    } finally {
      e.target.value = '';
    }
  };

  const handleBuildNow = async () => {
    const answerContext = Object.entries(answers)
      .map(([k, v]) => `${k}: ${v}`)
      .join(' | ');
    const fullGoal = answerContext ? `${initialTopic} (${answerContext})` : initialTopic;
    await onGenerateFinalPlan({
      goal: fullGoal,
      planMode,
      skillLevel: answers.q1 || 'Intermediate Builder',
      attachmentText,
    });
  };

  return (
    <div
      className="min-h-[calc(100vh-4rem)] text-[#F5F2EB] p-4 md:p-6"
      style={{ backgroundColor: 'var(--nw-bg)' }}
    >
      <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* LEFT PANE: Conversational NextWork Architect (matching image_ca56ff8c.png) */}
        <div
          className="lg:col-span-5 rounded-3xl p-5 flex flex-col justify-between min-h-[680px] border"
          style={{ backgroundColor: 'var(--nw-surface)', borderColor: 'var(--nw-border)' }}
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#2E2A26]">
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A8A29E] hover:text-[#F5F2EB]"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Library
              </button>
              <div className="flex items-center gap-1.5">
                {(['single_project', 'course_x_project', 'multi_project'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPlanMode(m)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                      planMode === m ? 'bg-[#F5B942] text-[#141312]' : 'bg-[#272421] text-[#A8A29E] hover:text-[#F5F2EB]'
                    }`}
                  >
                    {m === 'single_project' ? 'Single Project' : m === 'course_x_project' ? 'Course × Project' : 'Multi-Project'}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
              {turns.map((turn, idx) => (
                <div key={idx} className={turn.role === 'user' ? 'flex justify-end' : 'space-y-2'}>
                  {turn.role === 'user' ? (
                    <div className="max-w-[85%] rounded-2xl px-4 py-2.5 bg-[#2A2622] border border-[#3B3631] text-sm text-[#F5F2EB]">
                      {turn.content}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {turn.thoughtProcess && (
                        <button
                          type="button"
                          onClick={() => setExpandedThoughts((p) => ({ ...p, [idx]: !p[idx] }))}
                          className="inline-flex items-center gap-1.5 text-xs text-[#A8A29E] hover:text-[#F5F2EB]"
                        >
                          Thought process
                          {expandedThoughts[idx] ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                        </button>
                      )}
                      {turn.thoughtProcess && expandedThoughts[idx] && (
                        <p className="text-xs text-[#A8A29E] bg-[#171513] border border-[#2E2A26] rounded-xl p-3">
                          {turn.thoughtProcess}
                        </p>
                      )}
                      <p className="text-sm text-[#E7E5E4] leading-relaxed">{turn.content}</p>
                    </div>
                  )}
                </div>
              ))}
              {chatBusy && (
                <p className="text-xs text-[#A8A29E] flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  NVIDIA Architect is tailors your clarifying prompts…
                </p>
              )}
              {chatError && <p className="text-xs text-rose-400">{chatError}</p>}
            </div>

            {/* Interactive 1 of N Question Card matching NextWork screenshot */}
            {currentQuestion && (
              <div className="rounded-2xl p-4 bg-[#181614] border border-[#332F2B] space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-semibold text-[#F5F2EB]">
                    {activeQIndex + 1}. {currentQuestion.prompt}
                  </p>
                  <div className="flex items-center gap-1.5 text-[11px] font-mono-tabular text-[#A8A29E] shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveQIndex((i) => Math.max(0, i - 1))}
                      disabled={activeQIndex === 0}
                      className="p-1 rounded hover:bg-[#272421] disabled:opacity-40"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <span>
                      {activeQIndex + 1} of {questions.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveQIndex((i) => Math.min(questions.length - 1, i + 1))}
                      disabled={activeQIndex >= questions.length - 1}
                      className="p-1 rounded hover:bg-[#272421] disabled:opacity-40"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {currentQuestion.options.map((opt, oIdx) => {
                    const chosen = answers[currentQuestion.id] === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => handleSelectOption(opt)}
                        className={`w-full text-left px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between transition-colors ${
                          chosen
                            ? 'bg-[#2C2720] border-[#F5B942] text-[#F5F2EB]'
                            : 'bg-[#1F1C19] border-[#2E2A26] text-[#D6D3D1] hover:border-[#57534E]'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <span className="w-5 h-5 rounded-md bg-[#2A2622] border border-[#3E3934] flex items-center justify-center text-[11px] font-mono-tabular">
                            {oIdx + 1}
                          </span>
                          {opt}
                        </span>
                      </button>
                    );
                  })}

                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={customAnswer}
                      onChange={(e) => setCustomAnswer(e.target.value)}
                      placeholder="Something else..."
                      className="flex-1 px-3 py-2 rounded-xl bg-[#141312] border border-[#2E2A26] text-xs text-[#F5F2EB] placeholder:text-[#78716C]"
                    />
                    {customAnswer.trim() && (
                      <button
                        type="button"
                        onClick={() => handleSelectOption(customAnswer.trim())}
                        className="px-3 py-2 rounded-xl bg-[#F5B942] text-[#141312] text-xs font-bold"
                      >
                        Use
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        activeQIndex + 1 < questions.length
                          ? setActiveQIndex(activeQIndex + 1)
                          : void handleBuildNow()
                      }
                      className="px-3 py-2 rounded-xl text-xs font-semibold text-[#A8A29E] hover:text-[#F5F2EB]"
                    >
                      Skip
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Message & Build Trigger */}
          <div className="pt-4 space-y-3">
            <button
              type="button"
              data-testid="nw-generate-final-plan"
              onClick={() => void handleBuildNow()}
              disabled={isGeneratingPlan}
              className="w-full py-3 rounded-2xl bg-[#F5B942] text-[#141312] text-sm font-bold hover:brightness-105 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {isGeneratingPlan ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Building {planMode === 'single_project' ? 'Single Project' : planMode === 'course_x_project' ? 'Course × Project' : 'Roadmap'} in Parallel…
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Generate {planMode === 'single_project' ? 'Single Side Project' : planMode === 'course_x_project' ? 'Course × Project Plan' : 'Multi-Project Roadmap'}
                </>
              )}
            </button>

            <form
              onSubmit={handleSendMessage}
              className="flex items-center gap-2 rounded-2xl px-3 py-2 bg-[#141312] border border-[#332F2B]"
            >
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md"
                onChange={(e) => void handleAttachFile(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                aria-label="Attach PDF or image"
                className="p-2 rounded-xl text-[#A8A29E] hover:text-[#F5F2EB] hover:bg-[#272421]"
              >
                <Plus className="w-4 h-4" />
              </button>
              <input
                type="text"
                value={messageInput}
                onChange={(e) => setMessageInput(e.target.value)}
                placeholder="Send a message..."
                className="flex-1 bg-transparent text-xs text-[#F5F2EB] placeholder:text-[#78716C] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!messageInput.trim() || chatBusy}
                aria-label="Send message"
                className="p-2 rounded-xl bg-[#272421] text-[#F5F2EB] hover:bg-[#332F2B] disabled:opacity-40"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>

        {/* RIGHT PANE: "While we talk..." Matching Projects & Course x Project Bundles */}
        <div
          className="lg:col-span-7 rounded-3xl p-6 space-y-5 border"
          style={{ backgroundColor: '#191715', borderColor: 'var(--nw-border)' }}
        >
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-bold text-[#F5F2EB]">While we talk...</h2>
            <p className="text-xs text-[#A8A29E]">
              Launch any curated project or Course × Project curriculum right away—or inspect live video studies while your custom track builds.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {NEXTWORK_CATALOG_ITEMS.map((item) => (
              <article
                key={item.id}
                className="nw-card rounded-2xl overflow-hidden flex flex-col justify-between group hover:border-[#F5B942]/60 transition-colors"
              >
                <div className="relative h-44 overflow-hidden">
                  <img
                    src={item.coverImage}
                    alt={item.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <span className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-[#F5F2EB] text-[#141312] text-[11px] font-bold">
                    {item.difficulty}
                  </span>
                  <button
                    type="button"
                    aria-label="Bookmark project"
                    onClick={() => setBookmarkedIds((p) => ({ ...p, [item.id]: !p[item.id] }))}
                    className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80"
                  >
                    <Heart className={`w-4 h-4 ${bookmarkedIds[item.id] ? 'fill-rose-500 text-rose-500' : ''}`} />
                  </button>
                  <span className="absolute bottom-3 right-3 px-2.5 py-1 rounded-md bg-black/75 text-[#F5F2EB] text-[11px] font-mono-tabular">
                    {item.durationLabel}
                  </span>
                </div>

                <div className="p-4 space-y-3">
                  <div className="space-y-1">
                    <p className="text-[11px] uppercase tracking-wider text-[#F5B942] font-semibold">
                      {item.planMode === 'single_project' ? 'Single Side Project' : 'Course × Project'}
                    </p>
                    <h3 className="font-display text-base font-bold text-[#F5F2EB] leading-snug">{item.title}</h3>
                    <p className="text-xs text-[#A8A29E]">
                      {item.author} · {item.completions} completions · {item.publishedDate}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenCatalogItem(item)}
                    className="w-full py-2 rounded-xl bg-[#272421] border border-[#3B3631] text-xs font-bold text-[#F5F2EB] hover:bg-[#F5B942] hover:text-[#141312] transition-colors"
                  >
                    Open Project
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
