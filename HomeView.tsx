import { ArrowRight, Calendar, Swords, Trophy, Users } from 'lucide-react';
import type { TriviaCategory } from '../types/game.ts';
import type { AppView } from './TopBar.tsx';
import { WorldCupGraphic } from './WorldCupGraphic.tsx';

type PoolCategory = Exclude<TriviaCategory, 'mixed'>;

interface HomeViewProps {
  onNavigate: (view: AppView) => void;
  onPlayCategory: (category: PoolCategory) => void;
  dailyCompleted: boolean;
}

const TOPICS: {
  id: PoolCategory;
  title: string;
  subtitle: string;
  meta: string;
  image?: string;
}[] = [
  {
    id: 'champions-league',
    title: 'Champions League',
    subtitle: 'All-time scorers, knockout nights, European Cup dynasties, and assist leaders.',
    meta: '1955–2025 archive',
    image: '/src/assets/images/cat_champions_league_1798005077704.jpg',
  },
  {
    id: 'world-cup',
    title: 'World Cup History',
    subtitle: 'Golden Boot winners, final appearances, legendary nations, and tournament records.',
    meta: '1930–2026 archive',
  },
  {
    id: 'top-5-leagues',
    title: 'Top 5 Leagues',
    subtitle: 'Premier League, La Liga, Serie A, Bundesliga, and Ligue 1 milestones.',
    meta: 'Five domestic pyramids',
    image: '/src/assets/images/cat_top5_leagues_1798005079235.jpg',
  },
];

export function HomeView({ onNavigate, onPlayCategory, dailyCompleted }: HomeViewProps) {
  return (
    <div className="space-y-12 pb-16">
      {/* Hero Banner with Floodlit Night Stadium */}
      <section className="relative rounded-2xl overflow-hidden border border-white/[0.08] min-h-[380px] sm:min-h-[430px] flex items-end">
        <div className="absolute inset-0 bg-gradient-to-br from-[#0e1c16] to-[#0a1116]">
          <img
            src="/src/assets/images/hero_stadium_night_1798005078221.jpg"
            alt="European football stadium illuminated under night floodlights"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center opacity-75"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0a1116] via-[#0a1116]/65 to-[#0a1116]/25" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0a1116]/90 via-[#0a1116]/45 to-transparent" />
        </div>

        <div className="relative z-10 p-6 sm:p-10 lg:p-12 max-w-2xl space-y-5">
          <div className="text-xs sm:text-sm font-medium text-emerald-400">
            Tenable Top 10 Format · Solo Play · Live Multiplayer
          </div>
          <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-[#f1f5f2] leading-[1.03] text-balance">
            Name the Top 10. Prove you know ball.
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
            Every round draws a fresh Top 10 football board from World Cup, Champions League, and
            Top 5 League history. Clear all ten slots before hitting three strikes—solo or live
            against friends.
          </p>
          <div className="flex flex-wrap items-center gap-4 pt-1">
            <button
              onClick={() => onNavigate('solo')}
              className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-[#06130d] bg-emerald-400 rounded-lg hover:bg-emerald-300 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>Play Solo</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              onClick={() => onNavigate('daily')}
              className="inline-flex items-center gap-2 px-4 py-3 text-sm font-medium text-[#f1f5f2] hover:text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Calendar className="w-4 h-4 text-amber-400" />
              <span>{dailyCompleted ? 'View Daily Standings' : 'Play Daily Challenge'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Choose a competition */}
      <section className="space-y-5">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#f1f5f2] tracking-tight">
              Pick a competition
            </h2>
            <p className="text-sm text-slate-400 mt-0.5">
              Each category has its own dedicated pool of Top 10 questions. Jump straight into one below.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {TOPICS.map((topic) => (
            <button
              key={topic.id}
              onClick={() => onPlayCategory(topic.id)}
              className="group text-left bg-[#111a21] border border-white/[0.08] rounded-xl overflow-hidden hover:border-emerald-400/45 transition-all cursor-pointer flex flex-col"
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-[#0e171e] relative">
                {topic.image ? (
                  <img
                    src={topic.image}
                    alt={topic.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                ) : (
                  <WorldCupGraphic className="w-full h-full group-hover:scale-[1.03] transition-transform duration-300" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#111a21] via-transparent to-transparent" />
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between gap-2">
                <div>
                  <div className="text-xs text-slate-400 mb-1">{topic.meta}</div>
                  <h3 className="font-display text-2xl font-bold text-[#f1f5f2] group-hover:text-emerald-400 transition-colors">
                    {topic.title}
                  </h3>
                  <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">{topic.subtitle}</p>
                </div>
                <div className="text-xs font-medium text-emerald-400 pt-2">
                  Play {topic.title} →
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Modes & Format Strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-8 pt-8 border-t border-white/[0.08]">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-emerald-400 text-sm font-semibold">
            <Swords className="w-4 h-4" />
            <span>Pure Tenable Rules</span>
          </div>
          <p className="text-sm text-slate-400 leading-relaxed">
            Ten ranked slots and three strikes. Deeper picks (#6–#10) score higher points, so pull
            off the obscure names to run up your score.
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-2 text-amber-400 text-sm font-semibold">
            <Users className="w-4 h-4" />
            <span>Live Multiplayer Matches</span>
          </div>
          <p className="text-sm text-slate-400 leading-relaxed">
            Play a random head-to-head matchup or add friends, see when they are online, and
            challenge them anytime with no countdown timer.
          </p>
          <button
            onClick={() => onNavigate('multiplayer')}
            className="text-sm font-medium text-[#f1f5f2] hover:text-emerald-400 transition-colors cursor-pointer pt-1 inline-block"
          >
            Open Multiplayer →
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-2 text-sky-400 text-sm font-semibold">
            <Trophy className="w-4 h-4" />
            <span>Global Rankings & Form</span>
          </div>
          <p className="text-sm text-slate-400 leading-relaxed">
            Track category accuracy, win streaks, daily challenge consistency, and climb the global
            standings with every finished board.
          </p>
          <button
            onClick={() => onNavigate('leaderboard')}
            className="text-sm font-medium text-[#f1f5f2] hover:text-emerald-400 transition-colors cursor-pointer pt-1 inline-block"
          >
            View Global Leaderboard →
          </button>
        </div>
      </section>
    </div>
  );
}
