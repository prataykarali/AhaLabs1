import React, { useMemo, useState } from 'react';
import JSZip from 'jszip';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FolderArchive,
  Github,
  Heart,
  Layers,
  Loader2,
  Lock,
  Play,
  Plus,
  Rocket,
  Search,
  Sparkles,
  Unlock,
  Video,
} from 'lucide-react';
import type {
  ByokKeys,
  MascotTone,
  NextWorkCatalogItem,
  RoadmapMilestone,
  RoadmapPlan,
  RoadmapPlanMode,
  RoadmapProject,
} from '../shared/types';
import { ClientApiError, apiPostJson } from '../lib/apiClient';
import { NEXTWORK_CATALOG_ITEMS, SAMPLE_ROADMAP } from '../data/demoPresets';
import {
  applyMilestoneCompletion,
  buildPortfolioSummary,
  calculateDailyUsage,
  calculateWeeklyUsage,
  canCompleteMilestone,
  computeRoadmapProgress,
  getTodayDateKey,
} from '../utils/pacing';
import {
  buildLocalMcpBridgeScript,
  buildVsCodeMcpConfig,
  sanitizeRelativeFilePath,
  toSafeHttpUrl,
} from '../utils/whiteboardMath';
import { RoadmapCreatorModal } from './RoadmapCreatorModal';
import { RoadmapSplitBuilder } from './RoadmapSplitBuilder';
import { AppleScrollyCanvas, type ScrollyBeatChapter } from './AppleScrollyCanvas';
import { ScrollReveal } from './ScrollReveal';

const ROADMAP_DISCOVER_CHAPTERS: ScrollyBeatChapter[] = [
  { id: 'rm-hero', label: '01 · Studio Hero', targetPercent: 0 },
  { id: 'rm-catalog', label: '02 · Project Tracks', targetPercent: 0.48 },
  { id: 'rm-launch', label: '03 · Custom Track CTA', targetPercent: 0.94 },
];

const ROADMAP_WORKSPACE_CHAPTERS: ScrollyBeatChapter[] = [
  { id: 'rm-ws-top', label: '01 · Track Header', targetPercent: 0 },
  { id: 'rm-ws-study', label: '02 · Videos & Docs', targetPercent: 0.5 },
  { id: 'rm-ws-ship', label: '03 · Tasks & Check', targetPercent: 0.95 },
];

interface RoadmapStudioProps {
  roadmap: RoadmapPlan | null;
  studentName: string;
  mcpToken: string;
  byok: ByokKeys;
  initialSubTab?: 'roadmap' | 'vscode';
  isGeneratingPlan: boolean;
  onSetGeneratingPlan: (busy: boolean) => void;
  onSetRoadmap: (next: RoadmapPlan) => void;
  onTeachOnBoard: (prompt: string) => Promise<void>;
  onByokNeeded: (err: ClientApiError, retry: () => void, highlight?: 'nvidia' | 'tavily' | 'github') => void;
  onMascotReact: (mood: string, message: string, tone?: MascotTone) => void;
}

export function RoadmapStudio({
  roadmap,
  studentName,
  mcpToken,
  byok,
  initialSubTab = 'roadmap',
  isGeneratingPlan,
  onSetGeneratingPlan,
  onSetRoadmap,
  onTeachOnBoard,
  onByokNeeded,
  onMascotReact,
}: RoadmapStudioProps) {
  const activeRoadmap = roadmap ?? SAMPLE_ROADMAP;
  const [studioMode, setStudioMode] = useState<'discover' | 'create_split' | 'workspace'>(
    initialSubTab === 'vscode' ? 'workspace' : roadmap ? 'workspace' : 'discover'
  );
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [splitInitPayload, setSplitInitPayload] = useState<{
    topic: string;
    planMode: RoadmapPlanMode;
    attachmentText?: string;
  } | null>(null);

  // Discover filters
  const [searchQuery, setSearchQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<'all' | 'single_project' | 'course_x_project'>('all');
  const [bookmarkedCatalog, setBookmarkedCatalog] = useState<Record<string, boolean>>({});

  // Workspace state
  const [selectedProjectId, setSelectedProjectId] = useState<string>(activeRoadmap.projects[0]?.id ?? '');
  const [selectedMilestoneId, setSelectedMilestoneId] = useState<string>(
    activeRoadmap.projects[0]?.milestones[0]?.id ?? ''
  );
  const [stretchOverride, setStretchOverride] = useState(false);
  const [showAnswerHint, setShowAnswerHint] = useState(false);
  const [reflectionInput, setReflectionInput] = useState('');
  const [troubleshootingInput, setTroubleshootingInput] = useState('');
  const [limitNotice, setLimitNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [studioTab, setStudioTab] = useState<'learn' | 'vscode' | 'portfolio'>(
    initialSubTab === 'vscode' ? 'vscode' : 'learn'
  );
  const [scaffoldBusy, setScaffoldBusy] = useState(false);
  const [githubPushBusy, setGithubPushBusy] = useState(false);
  const [githubRepoUrl, setGithubRepoUrl] = useState<string | null>(null);
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);

  const selectedProject: RoadmapProject | undefined =
    activeRoadmap.projects.find((p) => p.id === selectedProjectId) ?? activeRoadmap.projects[0];
  const selectedMilestone: RoadmapMilestone | undefined =
    selectedProject?.milestones.find((m) => m.id === selectedMilestoneId) ??
    selectedProject?.milestones[0] ??
    activeRoadmap.projects[0]?.milestones[0];

  const todayKey = getTodayDateKey();
  const dailyUsage = useMemo(() => calculateDailyUsage(activeRoadmap, todayKey), [activeRoadmap, todayKey]);
  const weeklyUsage = useMemo(
    () => calculateWeeklyUsage(activeRoadmap, selectedMilestone?.weekNumber ?? 1),
    [activeRoadmap, selectedMilestone?.weekNumber]
  );
  const overallProgress = useMemo(() => computeRoadmapProgress(activeRoadmap), [activeRoadmap]);
  const portfolioMarkdown = useMemo(
    () => activeRoadmap.portfolioSummary || buildPortfolioSummary(activeRoadmap, studentName),
    [activeRoadmap, studentName]
  );

  const filteredCatalog = useMemo(() => {
    return NEXTWORK_CATALOG_ITEMS.filter((item) => {
      if (modeFilter !== 'all' && item.planMode !== modeFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          item.title.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          item.author.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [modeFilter, searchQuery]);

  const handleOpenCatalogItem = (item: NextWorkCatalogItem) => {
    onSetRoadmap(item.roadmap);
    const firstProj = item.roadmap.projects[0];
    if (firstProj) {
      setSelectedProjectId(firstProj.id);
      if (firstProj.milestones[0]) setSelectedMilestoneId(firstProj.milestones[0].id);
    }
    setStudioMode('workspace');
    setStudioTab('learn');
    onMascotReact(
      item.planMode === 'single_project' ? 'Side Project Ready' : 'Course × Project Ready',
      `Opened "${item.title}" with live videos, study guides, and VS Code MCP support.`,
      'celebrate'
    );
  };

  const handleGenerateParallelPlan = async (params: {
    goal: string;
    planMode: RoadmapPlanMode;
    skillLevel: string;
    attachmentText?: string;
  }) => {
    onSetGeneratingPlan(true);
    setErrorMsg(null);
    setLimitNotice(null);

    const run = async () => {
      try {
        const res = await apiPostJson<{ roadmap: RoadmapPlan; tavilyNotice?: string }>(
          '/api/roadmap/generate',
          {
            goal: params.goal,
            planMode: params.planMode,
            skillLevel: params.skillLevel,
            dailyLimitMinutes: 60,
            dailyTaskCap: 2,
            weeklyHourCap: 6,
            projectCount: params.planMode === 'single_project' ? 1 : 3,
            attachmentText: params.attachmentText,
          },
          byok
        );
        onSetRoadmap(res.roadmap);
        const firstProj = res.roadmap.projects[0];
        if (firstProj) {
          setSelectedProjectId(firstProj.id);
          if (firstProj.milestones[0]) setSelectedMilestoneId(firstProj.milestones[0].id);
        }
        setStudioMode('workspace');
        setStudioTab('learn');
        onMascotReact(
          'Track Ready',
          `Generated "${res.roadmap.title}" via parallel NVIDIA Architect lane!`,
          'celebrate'
        );
      } catch (err) {
        if (err instanceof ClientApiError && err.isByokRecoverable) {
          onByokNeeded(err, () => void run(), err.provider || 'nvidia');
        } else {
          setErrorMsg(err instanceof Error ? err.message : 'Failed to generate roadmap.');
        }
      } finally {
        onSetGeneratingPlan(false);
      }
    };
    await run();
  };

  const handleCompleteMilestone = () => {
    if (!selectedMilestone) return;
    const check = canCompleteMilestone(activeRoadmap, selectedMilestone.id, todayKey, stretchOverride);
    if (!check.allowed) {
      setLimitNotice(check.reason);
      onMascotReact('Pacing Guard', check.reason || 'Daily limit reached.', 'warning');
      return;
    }
    const updated = applyMilestoneCompletion(
      activeRoadmap,
      selectedMilestone.id,
      todayKey,
      reflectionInput.trim() || undefined,
      troubleshootingInput.trim() || undefined
    );
    onSetRoadmap(updated);
    setReflectionInput('');
    setTroubleshootingInput('');
    setLimitNotice(null);
    onMascotReact('Milestone Complete', `Logged "${selectedMilestone.title}" to your portfolio!`, 'celebrate');
  };

  const handleDownloadStarterZip = async () => {
    if (!selectedProject) return;
    setScaffoldBusy(true);
    try {
      let files = selectedProject.scaffoldFiles ?? [];
      if (files.length === 0) {
        const res = await apiPostJson<{ files: Array<{ path: string; language: string; content: string }> }>(
          '/api/roadmap/scaffold',
          {
            projectTitle: selectedProject.title,
            summary: selectedProject.summary,
            techStack: selectedProject.techStack,
            milestones: selectedProject.milestones,
          },
          byok
        );
        files = res.files;
      }

      const zip = new JSZip();
      for (const f of files) {
        zip.file(sanitizeRelativeFilePath(f.path), f.content);
      }
      const origin = window.location.origin;
      zip.file('.vscode/mcp.json', buildVsCodeMcpConfig(origin, mcpToken));
      zip.file('ahaboard-mcp-bridge.mjs', buildLocalMcpBridgeScript(origin, mcpToken));
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${selectedProject.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      if (err instanceof ClientApiError && err.isByokRecoverable) {
        onByokNeeded(err, () => void handleDownloadStarterZip());
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to package starter kit.');
      }
    } finally {
      setScaffoldBusy(false);
    }
  };

  const handlePushToGithub = async () => {
    if (!selectedProject || githubPushBusy) return;
    setGithubPushBusy(true);
    setErrorMsg(null);
    try {
      const files = selectedProject.scaffoldFiles?.length
        ? selectedProject.scaffoldFiles
        : [{ path: 'README.md', language: 'markdown', content: `# ${selectedProject.title}\n\n${selectedProject.summary}\n` }];
      const res = await apiPostJson<{ repoUrl?: string; htmlUrl?: string }>(
        '/api/roadmap/export-github',
        {
          repoName: selectedProject.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48),
          description: selectedProject.summary,
          files,
        },
        byok
      );
      const createdUrl = res.repoUrl || res.htmlUrl || '';
      setGithubRepoUrl(createdUrl);
      onMascotReact('Pushed to GitHub', `Created repository ${createdUrl}`, 'celebrate');
    } catch (err) {
      if (err instanceof ClientApiError && err.isByokRecoverable) {
        onByokNeeded(err, () => void handlePushToGithub(), 'github');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'GitHub push failed.');
      }
    } finally {
      setGithubPushBusy(false);
    }
  };

  const copyText = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedLabel(label);
      window.setTimeout(() => setCopiedLabel(null), 1600);
    } catch {
      // Ignore
    }
  };

  const videos = (selectedMilestone?.resources ?? []).filter((r) => r.type === 'video');
  const studyDocs = (selectedMilestone?.resources ?? []).filter((r) => r.type !== 'video');

  if (studioMode === 'create_split' && splitInitPayload) {
    return (
      <RoadmapSplitBuilder
        initialTopic={splitInitPayload.topic}
        planMode={splitInitPayload.planMode}
        initialAttachmentText={splitInitPayload.attachmentText}
        byok={byok}
        isGeneratingPlan={isGeneratingPlan}
        onCancel={() => setStudioMode('discover')}
        onOpenCatalogItem={handleOpenCatalogItem}
        onGenerateFinalPlan={handleGenerateParallelPlan}
        onByokNeeded={(err, retry) => onByokNeeded(err, retry, 'nvidia')}
      />
    );
  }

  return (
    <AppleScrollyCanvas
      frameSet="roadmaps"
      chapters={studioMode === 'discover' ? ROADMAP_DISCOVER_CHAPTERS : ROADMAP_WORKSPACE_CHAPTERS}
    >
      <div className="min-h-[calc(100vh-4rem)] text-[var(--nw-ink)] pb-16">
        {/* BEAT 1: Open-Air Top-Left Editorial Hero Over Sunlit Pixar Treehouse (COSMIC-1 rocket & desk clear on right) */}
        <section
          className={`max-w-7xl mx-auto px-4 md:px-8 pt-6 pb-6 flex flex-col justify-between ${
            studioMode === 'discover' ? 'min-h-[76dvh]' : ''
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-6 hero-open-text">
            <div className="space-y-2.5 max-w-xl mr-auto">
              <p className="font-mono-tabular text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--nw-amber)]">
                NextWork Project &amp; Course Studio · Parallel NVIDIA Architect
              </p>
              <h1 className="font-display text-3xl sm:text-5xl font-bold text-[var(--nw-ink)] tracking-tight text-balance leading-[1.06]">
                {studioMode === 'discover' ? 'Discover Projects & Course × Project Tracks' : activeRoadmap.title}
              </h1>
              <p className="text-xs sm:text-sm text-[var(--nw-ink)] opacity-90 leading-relaxed font-medium">
                Pick a focused Single Side Project or a multi-week Course × Project curriculum with live YouTube lectures, official docs, daily pacing caps, and VS Code MCP sync.
              </p>
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {isGeneratingPlan && (
                  <span className="inline-flex items-center gap-2 px-3 py-2 rounded-xl sheer-dock border border-[var(--accent-gold)]/50 text-xs font-semibold text-[var(--nw-amber)]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Building track in background…
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setStudioMode(studioMode === 'discover' ? 'workspace' : 'discover')}
                  className="px-4 py-2.5 rounded-xl sheer-dock text-xs font-bold text-[var(--nw-ink)] hover:brightness-105"
                >
                  {studioMode === 'discover' ? 'Open Active Workspace' : 'Browse Project Library'}
                </button>
                <button
                  type="button"
                  data-testid="nw-open-creator-modal"
                  data-cursor-label="Create"
                  onClick={() => setCreatorOpen(true)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--accent-gold)] text-[#2c2119] text-xs font-bold hover:brightness-105 shadow-md"
                >
                  <Plus className="w-4 h-4" />
                  Create Your Own Project
                </button>
              </div>
            </div>
          </div>

          {studioMode === 'discover' && (
            <div className="sheer-dock rounded-3xl p-4 grid grid-cols-1 md:grid-cols-3 gap-4 mt-14">
              {[
                {
                  step: '01 · Pick Scope',
                  title: 'Side Project or Course × Project',
                  text: 'Build a focused 60-minute portfolio app or combine multi-week theory courses with progressive milestones.',
                },
                {
                  step: '02 · Tailor & Watch',
                  title: 'Live Video + Study Guides',
                  text: 'Each milestone pairs YouTube walkthroughs, official study references, and one-click Whiteboard deep dives.',
                },
                {
                  step: '03 · Ship Cleanly',
                  title: 'VS Code MCP & GitHub Export',
                  text: 'Download runnable starter ZIPs with .vscode/mcp.json pre-wired or push directly to GitHub.',
                },
              ].map((item) => (
                <div key={item.step} className="space-y-1">
                  <p className="font-mono-tabular text-[11px] font-semibold uppercase tracking-wider text-[var(--nw-amber)]">
                    {item.step}
                  </p>
                  <h2 className="font-semibold text-sm text-[var(--nw-ink)]">{item.title}</h2>
                  <p className="text-xs text-[var(--nw-muted)] leading-snug">{item.text}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="max-w-7xl mx-auto px-4 md:px-8 pt-4 space-y-10">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl px-4 py-3 text-xs"
              style={{
                backgroundColor: 'var(--alert-rose-bg)',
                border: '1px solid var(--alert-rose-border)',
                color: 'var(--alert-rose-text)',
              }}
            >
              {errorMsg}
            </div>
          )}

          {/* VIEW A: NextWork Discover Grid + Final Story Beat */}
          {studioMode === 'discover' && (
            <>
              <section className="space-y-6 min-h-[85dvh]">
                <div className="sheer-dock rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { id: 'all' as const, label: 'All Tracks' },
                      { id: 'single_project' as const, label: 'Single Side Projects' },
                      { id: 'course_x_project' as const, label: 'Course × Project' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setModeFilter(f.id)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                          modeFilter === f.id
                            ? 'bg-[var(--text-ink)] text-[var(--bg-canvas)] shadow-xs'
                            : 'space-pill-btn text-[var(--nw-muted)] hover:text-[var(--nw-ink)]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative w-full sm:w-72">
                    <Search className="w-4 h-4 text-[var(--nw-muted)] absolute left-3.5 top-3" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search projects or courses…"
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl space-input text-xs"
                    />
                  </div>
                </div>

                {roadmap && (
                  <ScrollReveal>
                    <div className="nw-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 border-[var(--accent-gold)]/55">
                      <div className="space-y-1">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--nw-amber)]">
                          Your Active Custom Track · {roadmap.planMode === 'single_project' ? 'Single Side Project' : 'Course × Project'}
                        </p>
                        <h2 className="font-display text-lg font-bold">{roadmap.title}</h2>
                        <p className="text-xs text-[var(--nw-muted)]">
                          {overallProgress.completedMilestones}/{overallProgress.totalMilestones} milestones completed ({overallProgress.percent}%)
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStudioMode('workspace')}
                        className="px-4 py-2.5 rounded-xl bg-[var(--accent-gold)] text-[#2c2119] text-xs font-bold shadow-xs"
                      >
                        Continue Building
                      </button>
                    </div>
                  </ScrollReveal>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filteredCatalog.map((item, idx) => (
                    <ScrollReveal key={item.id} delayMs={(idx % 3) * 70}>
                      <article className="nw-card rounded-3xl overflow-hidden flex flex-col justify-between group hover:border-[var(--accent-gold)]/75 transition-all h-full shadow-lg">
                        <div>
                          <div className="relative h-48 overflow-hidden">
                            <img
                              src={item.coverImage}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                            />
                            <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-[var(--bg-canvas)]/90 text-[var(--text-ink)] text-[11px] font-bold shadow-xs">
                              {item.difficulty}
                            </span>
                            <button
                              type="button"
                              aria-label={`Bookmark ${item.title}`}
                              onClick={() => setBookmarkedCatalog((p) => ({ ...p, [item.id]: !p[item.id] }))}
                              className="absolute top-3 right-3 w-8 h-8 rounded-full bg-[var(--bg-canvas)]/80 text-[var(--text-ink)] flex items-center justify-center shadow-xs"
                            >
                              <Heart className={`w-4 h-4 ${bookmarkedCatalog[item.id] ? 'fill-rose-500 text-rose-500' : ''}`} />
                            </button>
                            <span className="absolute bottom-3 right-3 px-2.5 py-1 rounded-lg bg-[var(--bg-canvas)]/88 text-[var(--text-ink)] text-[11px] font-mono-tabular font-semibold shadow-xs">
                              {item.durationLabel}
                            </span>
                          </div>

                          <div className="p-5 space-y-2">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--nw-amber)]">
                              {item.planMode === 'single_project' ? 'Single Side Project' : 'Course × Project'} · {item.category}
                            </p>
                            <h3 className="font-display text-lg font-bold text-[var(--nw-ink)] leading-snug">{item.title}</h3>
                            <p className="text-xs text-[var(--nw-muted)]">
                              {item.author} · {item.completions} completions · {item.publishedDate}
                            </p>
                          </div>
                        </div>

                        <div className="px-5 pb-5">
                          <button
                            type="button"
                            onClick={() => handleOpenCatalogItem(item)}
                            className="w-full py-2.5 rounded-xl space-pill-btn text-xs font-bold hover:bg-[var(--accent-gold)] hover:text-[#2c2119] transition-colors"
                          >
                            Start {item.planMode === 'single_project' ? 'Side Project' : 'Course × Project'}
                          </button>
                        </div>
                      </article>
                    </ScrollReveal>
                  ))}
                </div>
              </section>

              {/* Final Open-Air Story CTA Beat Over Pixar Treehouse Sunset */}
              <section className="min-h-[55dvh] flex items-center justify-center py-10">
                <ScrollReveal>
                  <div className="max-w-2xl text-center space-y-4 hero-open-text px-4">
                    <p className="font-mono-tabular text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--accent-cobalt)]">
                      Ready When You Are
                    </p>
                    <h2 className="font-display text-3xl sm:text-4xl font-bold text-balance">
                      Architect a <span className="italic font-normal highlighter-mark">Custom Track</span> in 3 Prompts
                    </h2>
                    <p className="text-sm text-[var(--nw-ink)] opacity-90 leading-relaxed font-medium">
                      Tell our parallel NVIDIA Architect what stack or course syllabus you want to master, pick Single Side Project or Course × Project, and sync milestones directly to VS Code.
                    </p>
                    <div className="flex flex-wrap justify-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => setCreatorOpen(true)}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent-gold)] text-[#2c2119] text-xs font-bold shadow-md hover:brightness-105"
                      >
                        <Rocket className="w-4 h-4" />
                        Launch Project Creator
                      </button>
                      <button
                        type="button"
                        onClick={() => setStudioMode('workspace')}
                        className="px-5 py-2.5 rounded-xl sheer-dock text-xs font-semibold text-[var(--nw-ink)]"
                      >
                        Explore Active Sample Track
                      </button>
                    </div>
                  </div>
                </ScrollReveal>
              </section>
            </>
          )}

          {/* VIEW B: Active Workspace (Course x Project / Single Project + Live Videos + VS Code MCP) */}
          {studioMode === 'workspace' && (
            <div className="space-y-6">
              <div className="nw-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--nw-muted)]">
                    <span className="font-bold text-[var(--nw-amber)] uppercase">
                      {activeRoadmap.planMode === 'single_project' ? 'Single Side Project' : activeRoadmap.planMode === 'course_x_project' ? 'Course × Project' : 'Multi-Project Roadmap'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Today: {dailyUsage.tasksCompletedToday}/{activeRoadmap.dailyTaskCap} tasks ({dailyUsage.minutesCompletedToday}/{activeRoadmap.dailyLimitMinutes} min)</span>
                    <span aria-hidden="true">·</span>
                    <span>Week {selectedMilestone?.weekNumber ?? 1}: {weeklyUsage.hoursCompletedThisWeek}/{activeRoadmap.weeklyHourCap}h</span>
                  </div>
                  <p className="text-xs text-[var(--nw-ink)] max-w-3xl">{activeRoadmap.goal}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStretchOverride((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border ${
                      stretchOverride
                        ? 'bg-[var(--accent-gold)] text-[#2c2119] border-[var(--accent-gold)]'
                        : 'space-pill-btn'
                    }`}
                  >
                    {stretchOverride ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                    {stretchOverride ? 'Stretch Mode On' : 'Pacing Guard On'}
                  </button>

                  {(['learn', 'vscode', 'portfolio'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setStudioTab(tab)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold ${
                        studioTab === tab
                          ? 'bg-[var(--text-ink)] text-[var(--bg-canvas)]'
                          : 'space-pill-btn text-[var(--nw-muted)] hover:text-[var(--nw-ink)]'
                      }`}
                    >
                      {tab === 'learn' ? 'Build & Study' : tab === 'vscode' ? 'VS Code MCP' : 'Portfolio'}
                    </button>
                  ))}
                </div>
              </div>

              {studioTab === 'learn' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <div className="lg:col-span-4 space-y-4">
                    <div className="nw-card rounded-2xl p-4 space-y-3">
                      <p className="text-xs font-bold uppercase tracking-wider text-[var(--nw-muted)]">
                        {activeRoadmap.planMode === 'single_project' ? 'Project Steps' : 'Courses & Projects'}
                      </p>
                      <div className="space-y-2">
                        {activeRoadmap.projects.map((proj) => {
                          const active = proj.id === selectedProject?.id;
                          return (
                            <button
                              key={proj.id}
                              type="button"
                              onClick={() => {
                                setSelectedProjectId(proj.id);
                                if (proj.milestones[0]) setSelectedMilestoneId(proj.milestones[0].id);
                              }}
                              className={`w-full text-left p-3 rounded-xl border transition-colors space-y-1 ${
                                active
                                  ? 'bg-[var(--bg-elevated)] border-[var(--accent-gold)] text-[var(--nw-ink)]'
                                  : 'bg-[var(--bg-input)] border-[var(--nw-border)] text-[var(--nw-muted)] hover:text-[var(--nw-ink)]'
                              }`}
                            >
                              <p className="text-xs font-bold">{proj.title}</p>
                              <p className="text-[11px] opacity-80">{proj.weekRange} · {proj.milestones.length} milestones</p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {selectedProject && (
                      <div className="nw-card rounded-2xl p-4 space-y-2.5">
                        <p className="text-xs font-bold uppercase tracking-wider text-[var(--nw-muted)]">Milestones</p>
                        {selectedProject.milestones.map((m) => {
                          const active = m.id === selectedMilestone?.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => {
                                setSelectedMilestoneId(m.id);
                                setShowAnswerHint(false);
                                setLimitNotice(null);
                              }}
                              className={`w-full text-left p-3 rounded-xl border flex items-start gap-2.5 ${
                                active
                                  ? 'bg-[var(--bg-elevated)] border-[var(--accent-gold)]'
                                  : 'bg-[var(--bg-input)] border-[var(--nw-border)] hover:border-[var(--accent-gold)]/55'
                              }`}
                            >
                              <CheckCircle2
                                className={`w-4 h-4 shrink-0 mt-0.5 ${
                                  m.status === 'completed' ? 'text-[var(--accent-emerald)]' : 'text-[var(--nw-muted)]'
                                }`}
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-bold leading-snug">{m.title}</p>
                                <p className="text-[11px] text-[var(--nw-muted)]">{m.estimatedMinutes} min · Day {m.dayNumber}</p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {selectedMilestone && (
                    <div className="lg:col-span-8 space-y-5">
                      <div className="nw-card rounded-2xl p-6 space-y-5">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div className="space-y-1">
                            <p className="text-xs font-mono-tabular font-semibold text-[var(--nw-amber)]">
                              Day {selectedMilestone.dayNumber} · Week {selectedMilestone.weekNumber} · {selectedMilestone.estimatedMinutes} min
                            </p>
                            <h2 className="font-display text-2xl font-bold">{selectedMilestone.title}</h2>
                          </div>
                          <button
                            type="button"
                            onClick={() => void onTeachOnBoard(selectedMilestone.boardPrompt)}
                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--accent-cobalt)] text-white text-xs font-bold hover:brightness-105 shrink-0 shadow-xs"
                          >
                            <Play className="w-3.5 h-3.5" />
                            Teach Concept on Whiteboard
                          </button>
                        </div>

                        <p className="text-sm text-[var(--nw-ink)] leading-relaxed">{selectedMilestone.teachingConcept}</p>

                        <ul className="space-y-2 text-xs text-[var(--nw-muted)]">
                          {selectedMilestone.teachingKeyPoints.map((pt, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <Sparkles className="w-3.5 h-3.5 text-[var(--nw-amber)] shrink-0 mt-0.5" />
                              <span>{pt}</span>
                            </li>
                          ))}
                        </ul>

                        <div className="pt-4 border-t border-[var(--nw-border)] grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="space-y-2.5">
                            <p className="text-xs font-bold uppercase tracking-wider text-[var(--nw-amber)] flex items-center gap-1.5">
                              <Video className="w-3.5 h-3.5" />
                              Live Video Lectures &amp; Walkthroughs
                            </p>
                            {(videos.length > 0 ? videos : selectedMilestone.resources.slice(0, 1)).map((vid) => (
                              <a
                                key={vid.id}
                                href={toSafeHttpUrl(vid.url)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="block p-3 rounded-xl space-input hover:border-[var(--accent-gold)] space-y-1 transition-colors"
                              >
                                <div className="flex items-center justify-between gap-2 text-xs font-bold text-[var(--nw-ink)]">
                                  <span className="truncate">{vid.title}</span>
                                  <ExternalLink className="w-3.5 h-3.5 shrink-0 text-[var(--nw-amber)]" />
                                </div>
                                <p className="text-[11px] text-[var(--nw-muted)] line-clamp-2">{vid.summary}</p>
                              </a>
                            ))}
                          </div>

                          <div className="space-y-2.5">
                            <p className="text-xs font-bold uppercase tracking-wider text-[var(--accent-cobalt)] flex items-center gap-1.5">
                              <BookOpen className="w-3.5 h-3.5" />
                              Study References &amp; Official Docs
                            </p>
                            {(studyDocs.length > 0 ? studyDocs : selectedMilestone.resources).map((docItem) => (
                              <a
                                key={docItem.id}
                                href={toSafeHttpUrl(docItem.url)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="block p-3 rounded-xl space-input hover:border-[var(--accent-cobalt)] space-y-1 transition-colors"
                              >
                                <div className="flex items-center justify-between gap-2 text-xs font-bold text-[var(--nw-ink)]">
                                  <span className="truncate">{docItem.title}</span>
                                  <ExternalLink className="w-3.5 h-3.5 shrink-0 text-[var(--accent-cobalt)]" />
                                </div>
                                <p className="text-[11px] text-[var(--nw-muted)] line-clamp-2">{docItem.summary}</p>
                              </a>
                            ))}
                          </div>
                        </div>

                        <div className="pt-4 border-t border-[var(--nw-border)] space-y-2.5">
                          <p className="text-xs font-bold uppercase tracking-wider text-[var(--nw-muted)]">Hands-On Coding Tasks</p>
                          <ul className="space-y-2">
                            {selectedMilestone.codingTasks.map((task, idx) => (
                              <li
                                key={idx}
                                className="p-3 rounded-xl space-input text-xs text-[var(--nw-ink)] flex items-center gap-2.5"
                              >
                                <Code2 className="w-4 h-4 text-[var(--nw-amber)] shrink-0" />
                                <span>{task}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className="pt-4 border-t border-[var(--nw-border)] space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-[var(--nw-ink)]">
                              Knowledge Check: {selectedMilestone.checkQuestion}
                            </p>
                            <button
                              type="button"
                              onClick={() => setShowAnswerHint((v) => !v)}
                              className="text-xs font-semibold text-[var(--nw-amber)] hover:underline shrink-0"
                            >
                              {showAnswerHint ? 'Hide Hint' : 'Reveal Hint'}
                            </button>
                          </div>
                          {showAnswerHint && (
                            <p className="text-xs text-[var(--nw-ink)] space-input rounded-xl p-3">
                              {selectedMilestone.checkAnswerHint}
                            </p>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <input
                              type="text"
                              value={reflectionInput}
                              onChange={(e) => setReflectionInput(e.target.value)}
                              placeholder="What did you ship or discover?"
                              className="px-3.5 py-2.5 rounded-xl space-input text-xs"
                            />
                            <input
                              type="text"
                              value={troubleshootingInput}
                              onChange={(e) => setTroubleshootingInput(e.target.value)}
                              placeholder="Any bug/fix to remember?"
                              className="px-3.5 py-2.5 rounded-xl space-input text-xs"
                            />
                          </div>

                          {limitNotice && (
                            <p
                              className="text-xs rounded-xl px-3.5 py-2.5"
                              style={{
                                backgroundColor: 'var(--alert-amber-bg)',
                                border: '1px solid var(--alert-amber-border)',
                                color: 'var(--alert-amber-text)',
                              }}
                            >
                              {limitNotice}
                            </p>
                          )}

                          <button
                            type="button"
                            onClick={handleCompleteMilestone}
                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent-gold)] text-[#2c2119] text-xs font-bold hover:brightness-105 shadow-xs"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            {selectedMilestone.status === 'completed' ? 'Completed' : 'Log Milestone & Update Portfolio'}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {studioTab === 'vscode' && selectedProject && (
                <div className="nw-card rounded-2xl p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display text-xl font-bold">VS Code MCP &amp; Starter Repository</h2>
                      <p className="text-xs text-[var(--nw-muted)]">
                        Download the runnable project scaffold pre-wired with `.vscode/mcp.json`, or push straight to GitHub.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2.5">
                      <button
                        type="button"
                        onClick={() => void handleDownloadStarterZip()}
                        disabled={scaffoldBusy}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--accent-gold)] text-[#2c2119] text-xs font-bold shadow-xs"
                      >
                        <FolderArchive className="w-4 h-4" />
                        {scaffoldBusy ? 'Packaging…' : 'Download Starter .ZIP'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePushToGithub()}
                        disabled={githubPushBusy}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl space-pill-btn text-xs font-bold"
                      >
                        <Github className="w-4 h-4" />
                        {githubPushBusy ? 'Pushing…' : 'Push to GitHub'}
                      </button>
                    </div>
                  </div>

                  {githubRepoUrl && (
                    <p className="text-xs text-[var(--accent-emerald)]">
                      Repository created:{' '}
                      <a href={toSafeHttpUrl(githubRepoUrl)} target="_blank" rel="noopener noreferrer" className="underline">
                        {githubRepoUrl}
                      </a>
                    </p>
                  )}

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className="flex items-center gap-1.5">
                          <FileCode2 className="w-4 h-4 text-[var(--nw-amber)]" />
                          .vscode/mcp.json
                        </span>
                        <button
                          type="button"
                          onClick={() => void copyText('mcp', buildVsCodeMcpConfig(window.location.origin, mcpToken))}
                          className="inline-flex items-center gap-1 text-[var(--nw-amber)]"
                        >
                          <Copy className="w-3 h-3" />
                          {copiedLabel === 'mcp' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                      <pre className="rounded-xl bg-[var(--bg-code)] border border-[var(--nw-border)] p-4 text-xs font-mono-tabular text-[var(--text-on-code)] overflow-x-auto">
                        {buildVsCodeMcpConfig(window.location.origin, mcpToken)}
                      </pre>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span>ahaboard-mcp-bridge.mjs (stdio bridge)</span>
                        <button
                          type="button"
                          onClick={() =>
                            void copyText('bridge', buildLocalMcpBridgeScript(window.location.origin, mcpToken))
                          }
                          className="inline-flex items-center gap-1 text-[var(--nw-amber)]"
                        >
                          <Download className="w-3 h-3" />
                          {copiedLabel === 'bridge' ? 'Copied' : 'Copy Script'}
                        </button>
                      </div>
                      <pre className="rounded-xl bg-[var(--bg-code)] border border-[var(--nw-border)] p-4 text-xs font-mono-tabular text-[var(--text-on-code)] overflow-x-auto max-h-[220px]">
                        {buildLocalMcpBridgeScript(window.location.origin, mcpToken)}
                      </pre>
                    </div>
                  </div>
                </div>
              )}

              {studioTab === 'portfolio' && (
                <div className="nw-card rounded-2xl p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-xl font-bold">Compiled Proof-of-Work Portfolio</h2>
                    <button
                      type="button"
                      onClick={() => void copyText('portfolio', portfolioMarkdown)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl space-pill-btn text-xs font-semibold"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copiedLabel === 'portfolio' ? 'Copied Markdown' : 'Copy Markdown'}
                    </button>
                  </div>
                  <pre className="rounded-xl bg-[var(--bg-code)] border border-[var(--nw-border)] p-5 text-xs font-mono-tabular text-[var(--text-on-code)] whitespace-pre-wrap">
                    {portfolioMarkdown}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>

        <RoadmapCreatorModal
          open={creatorOpen}
          byok={byok}
          onClose={() => setCreatorOpen(false)}
          onContinue={(payload) => {
            setCreatorOpen(false);
            setSplitInitPayload({
              topic: payload.topic,
              planMode: payload.planMode,
              attachmentText: payload.attachmentText,
            });
            setStudioMode('create_split');
          }}
        />
      </div>
    </AppleScrollyCanvas>
  );
}
