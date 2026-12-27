import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { AuthGate } from './components/AuthGate.tsx';
import { ChallengeBanner } from './components/ChallengeBanner.tsx';
import { CoinsView } from './components/CoinsView.tsx';
import { DailyView } from './components/DailyView.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { HomeView } from './components/HomeView.tsx';
import { LeaderboardView } from './components/LeaderboardView.tsx';
import { LegalModal, type LegalTab } from './components/LegalModal.tsx';
import { MultiplayerArena } from './components/MultiplayerArena.tsx';
import { SoloArena } from './components/SoloArena.tsx';
import { StatsView } from './components/StatsView.tsx';
import { TopBar, type AppView } from './components/TopBar.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { PresenceProvider } from './context/PresenceContext.tsx';
import { WalletProvider } from './context/WalletContext.tsx';
import type { TriviaCategory } from './types/game.ts';

function KnowsBallShell() {
  const { user, authReady, needsOnboarding } = useAuth();
  const [view, setView] = useState<AppView>('home');
  const [soloCategory, setSoloCategory] = useState<TriviaCategory>('mixed');
  const [dailyCompleted, setDailyCompleted] = useState(false);
  const [legalOpen, setLegalOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTab>('terms');

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#0a1116] text-[#f1f5f2] flex items-center justify-center gap-3 text-sm text-slate-300">
        <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
        <span>Loading Knows Ball...</span>
      </div>
    );
  }

  if (!user || needsOnboarding) {
    return <AuthGate />;
  }

  function handleNavigate(next: AppView) {
    if (next === 'solo') setSoloCategory('mixed');
    setView(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handlePlayCategory(category: Exclude<TriviaCategory, 'mixed'>) {
    setSoloCategory(category);
    setView('solo');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <PresenceProvider onEnterMatch={() => setView('multiplayer')}>
      <div className="min-h-screen flex flex-col bg-[#0a1116] text-[#f1f5f2]">
        <TopBar activeView={view} onNavigate={handleNavigate} />

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-12 md:pt-8">
          {view === 'home' && (
            <HomeView
              onNavigate={handleNavigate}
              onPlayCategory={handlePlayCategory}
              dailyCompleted={dailyCompleted}
            />
          )}
          {view === 'solo' && (
            <SoloArena key={soloCategory} mode="solo" initialCategory={soloCategory} autoStart />
          )}
          {view === 'multiplayer' && <MultiplayerArena />}
          {view === 'daily' && (
            <DailyView onCompletedChange={(done) => setDailyCompleted(done)} />
          )}
          {view === 'leaderboard' && <LeaderboardView />}
          {view === 'stats' && <StatsView />}
          {view === 'coins' && <CoinsView />}
        </main>

        <ChallengeBanner />

        <footer className="border-t border-white/[0.06] py-6 mt-auto">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
            <span>Knows Ball · Football Tenable Trivia · 18+</span>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => {
                  setLegalTab('terms');
                  setLegalOpen(true);
                }}
                className="hover:text-slate-300 transition-colors cursor-pointer"
              >
                Terms
              </button>
              <button
                type="button"
                onClick={() => {
                  setLegalTab('privacy');
                  setLegalOpen(true);
                }}
                className="hover:text-slate-300 transition-colors cursor-pointer"
              >
                Privacy
              </button>
              <button
                type="button"
                onClick={() => {
                  setLegalTab('guidelines');
                  setLegalOpen(true);
                }}
                className="hover:text-slate-300 transition-colors cursor-pointer"
              >
                Fair Play
              </button>
            </div>
          </div>
        </footer>

        <LegalModal
          open={legalOpen}
          activeTab={legalTab}
          onChangeTab={setLegalTab}
          onClose={() => setLegalOpen(false)}
        />
      </div>
    </PresenceProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <WalletProvider>
          <KnowsBallShell />
        </WalletProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
