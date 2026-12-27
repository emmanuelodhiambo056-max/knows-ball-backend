import { ShieldCheck, X } from 'lucide-react';
import {
  CURRENT_TERMS_VERSION,
  GUIDELINES_SECTIONS,
  PRIVACY_SECTIONS,
  TERMS_SECTIONS,
} from '../data/legal.ts';

export type LegalTab = 'terms' | 'privacy' | 'guidelines';

interface LegalModalProps {
  open: boolean;
  activeTab: LegalTab;
  onChangeTab: (tab: LegalTab) => void;
  onClose: () => void;
}

const TABS: { id: LegalTab; label: string }[] = [
  { id: 'terms', label: 'Terms & Conditions' },
  { id: 'privacy', label: 'Privacy Policy' },
  { id: 'guidelines', label: 'Fair Play' },
];

export function LegalModal({ open, activeTab, onChangeTab, onClose }: LegalModalProps) {
  if (!open) return null;

  const sections =
    activeTab === 'terms'
      ? TERMS_SECTIONS
      : activeTab === 'privacy'
        ? PRIVACY_SECTIONS
        : GUIDELINES_SECTIONS;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Legal agreements and policies"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] bg-[#111a21] border border-white/[0.12] rounded-2xl flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
            <div>
              <h2 className="font-display text-2xl font-bold text-[#f1f5f2] leading-tight">
                Knows Ball Policies
              </h2>
              <p className="text-xs text-slate-400">Version {CURRENT_TERMS_VERSION} · Effective immediately</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal policies"
            className="p-2 rounded-lg text-slate-400 hover:text-[#f1f5f2] hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 pt-3 pb-2 border-b border-white/[0.06] flex items-center gap-1 overflow-x-auto">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-emerald-400 text-[#06130d]'
                  : 'text-slate-400 hover:text-[#f1f5f2]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 text-sm leading-relaxed text-slate-300">
          {sections.map((section) => (
            <section key={section.heading} className="space-y-1.5">
              <h3 className="font-semibold text-[#f1f5f2]">{section.heading}</h3>
              {section.body.map((para, idx) => (
                <p key={idx} className="text-slate-300/90 text-[13px] leading-relaxed">
                  {para}
                </p>
              ))}
            </section>
          ))}
        </div>

        <div className="px-6 py-3.5 border-t border-white/[0.08] bg-[#0d151b] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 text-xs font-semibold text-[#06130d] bg-emerald-400 rounded-lg hover:bg-emerald-300 transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
