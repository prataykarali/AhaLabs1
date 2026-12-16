import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, BookOpen, Layers, Plus, Rocket, ShieldAlert, X } from 'lucide-react';
import type { ByokKeys, RoadmapPlanMode } from '../shared/types';
import { uploadAndExtractFile } from '../lib/apiClient';

interface RoadmapCreatorModalProps {
  open: boolean;
  byok: ByokKeys;
  onClose: () => void;
  onContinue: (payload: {
    topic: string;
    planMode: RoadmapPlanMode;
    attachmentText?: string;
    attachmentName?: string;
  }) => void;
}

const TOPIC_SUGGESTIONS = [
  'Build an AI Workspace Agent with MCP',
  'Distributed Cloud Telemetry Pipeline',
  'Course × Project: Full-Stack AI Engineering',
  'Deploy Microservices on AWS & Docker',
  'Neural Networks & PyTorch from Scratch',
];

export function RoadmapCreatorModal({ open, byok, onClose, onContinue }: RoadmapCreatorModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [topic, setTopic] = useState('');
  const [planMode, setPlanMode] = useState<RoadmapPlanMode>('course_x_project');
  const [attachmentName, setAttachmentName] = useState<string | undefined>();
  const [attachmentText, setAttachmentText] = useState<string | undefined>();
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    try {
      const extracted = await uploadAndExtractFile(file, byok);
      setAttachmentName(extracted.fileName);
      setAttachmentText(extracted.extractedText);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload blocked by security guard.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim() && !attachmentText) return;
    onContinue({
      topic: topic.trim() || `Project from ${attachmentName || 'attached brief'}`,
      planMode,
      attachmentText,
      attachmentName,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="nw-create-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl rounded-3xl p-6 sm:p-7 space-y-5 border shadow-2xl text-[#F5F2EB]"
        style={{ backgroundColor: 'var(--nw-surface)', borderColor: 'var(--nw-border)' }}
      >
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h2 id="nw-create-title" className="font-display text-2xl font-bold text-[#F5F2EB]">
              Create your own project or course track
            </h2>
            <p className="text-xs text-[#A8A29E]">
              Choose a focused single side project like NextWork.ai, or a full Course × Project study curriculum with live video lectures.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Create dialog"
            className="p-2 rounded-xl text-[#A8A29E] hover:text-[#F5F2EB] hover:bg-[#272421]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Selector: Single Side Project vs Course x Project vs Multi-Project */}
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#A8A29E]">Choose Build Format</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {[
              {
                id: 'single_project' as const,
                title: 'Single Side Project',
                desc: '1 focused build · 30–90 min NextWork sprint',
                icon: Rocket,
              },
              {
                id: 'course_x_project' as const,
                title: 'Course × Project',
                desc: 'Multi-course study + video lectures + hands-on builds',
                icon: BookOpen,
              },
              {
                id: 'multi_project' as const,
                title: 'Multi-Project Roadmap',
                desc: '2–4 progressive portfolio projects over weeks',
                icon: Layers,
              },
            ].map((item) => {
              const Icon = item.icon;
              const active = planMode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`mode-${item.id}`}
                  onClick={() => setPlanMode(item.id)}
                  className={`rounded-2xl p-3.5 text-left border transition-all space-y-1 ${
                    active
                      ? 'bg-[#2B2621] border-[#F5B942] text-[#F5F2EB]'
                      : 'bg-[#171513] border-[#332F2B] text-[#A8A29E] hover:text-[#F5F2EB]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-bold">
                    <Icon className={`w-4 h-4 ${active ? 'text-[#F5B942]' : 'text-[#A8A29E]'}`} />
                    {item.title}
                  </div>
                  <p className="text-[11px] leading-snug opacity-85">{item.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* NextWork-style "What do you want to learn?" input */}
        <div className="rounded-2xl p-4 space-y-3 border bg-[#171513] border-[#332F2B]">
          <textarea
            rows={3}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="What do you want to learn or build? (e.g. Build a real-time RAG document assistant with React + TypeScript)"
            className="w-full bg-transparent text-sm text-[#F5F2EB] placeholder:text-[#78716C] focus:outline-none resize-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#2E2A26]">
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                title="Attach syllabus, PDF, or screenshot"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#272421] border border-[#3B3631] text-xs font-semibold text-[#E7E5E4] hover:bg-[#332F2B]"
              >
                <Plus className="w-3.5 h-3.5" />
                {uploading ? 'Scanning…' : attachmentName ? attachmentName : 'Add PDF / Image'}
              </button>
            </div>
            <span className="text-[11px] text-[#78716C]">Goldfish Guard checks attachments</span>
          </div>
        </div>

        {uploadError && (
          <div className="rounded-xl px-3.5 py-2.5 text-xs flex items-center gap-2 bg-[#3A161A] border border-[#7F1D1D] text-[#FECDD3]">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{uploadError}</span>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {TOPIC_SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setTopic(s)}
              className="px-3 py-1.5 rounded-xl bg-[#272421] border border-[#332F2B] text-xs text-[#D6D3D1] hover:border-[#F5B942] hover:text-[#F5F2EB] transition-colors"
            >
              {s}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-xs font-semibold text-[#A8A29E] hover:text-[#F5F2EB]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!topic.trim() && !attachmentText}
            data-testid="nw-create-continue"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#F5F2EB] text-[#141312] text-xs font-bold hover:brightness-95 disabled:opacity-40"
          >
            Continue
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
