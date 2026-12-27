import {
  Check,
  Coins,
  Loader2,
  LogOut,
  Search,
  Send,
  Swords,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { usePresence } from '../context/PresenceContext.tsx';
import { useWallet } from '../context/WalletContext.tsx';
import { playWinFanfare } from '../lib/audio.ts';
import {
  acceptFriendRequest,
  buildFriendshipKey,
  getFriendPeer,
  removeFriendship,
  searchPlayersByUsername,
  sendFriendRequest,
  subscribeFriendships,
} from '../lib/friendsService.ts';
import { recordCompletedMatch } from '../lib/statsService.ts';
import {
  CATEGORY_LABELS,
  type FriendshipRecord,
  type LeaderboardEntry,
  type TriviaCategory,
} from '../types/game.ts';
import { AnswerAutocomplete } from './AnswerAutocomplete.tsx';
import { TenableBoard } from './TenableBoard.tsx';

type MultiplayerTab = 'random' | 'friends';

const CHALLENGE_CATEGORIES: { id: TriviaCategory; label: string }[] = [
  { id: 'mixed', label: 'All' },
  { id: 'champions-league', label: 'Champions League' },
  { id: 'world-cup', label: 'World Cup' },
  { id: 'top-5-leagues', label: 'Top 5 Leagues' },
];

interface MultiplayerArenaProps {
  onMatchSaved?: () => void;
}

export function MultiplayerArena({ onMatchSaved }: MultiplayerArenaProps) {
  const { user, profile, refreshProfile } = useAuth();
  const { rewardMatch } = useWallet();
  const {
    wsConnected,
    onlinePlayers,
    onlineById,
    queueCount,
    searching,
    room,
    highlightRank,
    wsError,
    wsNotice,
    clearMessages,
    joinQueue,
    leaveQueue,
    challengeFriend,
    sendRoomGuess,
    requestRematch,
    leaveRoom,
  } = usePresence();

  const [tab, setTab] = useState<MultiplayerTab>('random');
  const [challengeCategory, setChallengeCategory] = useState<TriviaCategory>('mixed');
  const [friendships, setFriendships] = useState<FriendshipRecord[]>([]);
  const [friendsLoading, setFriendsLoading] = useState(true);
  const [friendsError, setFriendsError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<LeaderboardEntry[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [guess, setGuess] = useState('');
  const [coinsEarned, setCoinsEarned] = useState<number | null>(null);

  const savedEndRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const myPlayerId = user?.uid || '';
  const myName = profile?.displayName || 'Player';

  // Live Firestore subscription for all friendships involving this user
  useEffect(() => {
    if (!myPlayerId) return;
    setFriendsLoading(true);
    setFriendsError(null);
    const unsub = subscribeFriendships(
      myPlayerId,
      (records) => {
        setFriendships(records);
        setFriendsLoading(false);
      },
      (err) => {
        setFriendsError(err instanceof Error ? err.message : 'Could not load friends.');
        setFriendsLoading(false);
      },
    );
    return () => unsub();
  }, [myPlayerId]);

  // Focus input on player's turn
  useEffect(() => {
    if (room?.status === 'playing' && room.currentTurnPlayerId === myPlayerId) {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [room?.status, room?.currentTurnPlayerId, myPlayerId]);

  // Clear earned coin badge whenever a new active round starts
  useEffect(() => {
    if (room?.status === 'playing' || !room) {
      setCoinsEarned(null);
    }
  }, [room?.status, room]);

  // Persist finished match stats & award coins to Firestore
  useEffect(() => {
    if (!room || room.status !== 'finished' || !room.board || !room.endedAt) return;
    if (savedEndRef.current === room.endedAt) return;
    savedEndRef.current = room.endedAt;

    const me = room.players.find((p) => p.id === myPlayerId);
    if (!me) return;

    const outcome: 'win' | 'loss' | 'draw' =
      room.winnerId === 'draw' ? 'draw' : room.winnerId === myPlayerId ? 'win' : 'loss';

    if (outcome === 'win') playWinFanfare();
    if (!user) return;

    const rivals = room.players.filter((p) => p.id !== myPlayerId);
    const topRival = rivals.sort((a, b) => b.score - a.score)[0];
    const durationSec = Math.max(
      1,
      Math.round((room.endedAt - (room.startedAt ?? room.endedAt)) / 1000),
    );

    void recordCompletedMatch({
      userId: user.uid,
      displayName: myName,
      mode: 'multiplayer',
      category: room.board.category,
      questionTitle: room.board.title,
      outcome,
      playerScore: me.score,
      opponentScore: topRival?.score ?? 0,
      opponentName: topRival?.name ?? 'Opponent',
      slotsFound: me.slotsFound,
      totalSlots: 10,
      correctGuesses: me.correctGuesses,
      totalGuesses: me.guessesMade,
      strikesUsed: me.strikes,
      durationSec,
    })
      .then((updated) => {
        if (updated) refreshProfile(updated);
        onMatchSaved?.();
        return rewardMatch({
          mode: 'multiplayer',
          outcome,
          slotsFound: me.slotsFound,
          referenceId: `${room.id}_${room.endedAt}`,
        });
      })
      .then((earned) => {
        if (earned > 0) setCoinsEarned(earned);
      })
      .catch((err) => console.error('Failed to save multiplayer result:', err));
  }, [room, myPlayerId, myName, user, refreshProfile, onMatchSaved, rewardMatch]);

  const { acceptedFriends, incomingRequests, outgoingRequests, friendshipByPeerId } = useMemo(() => {
    const accepted: FriendshipRecord[] = [];
    const incoming: FriendshipRecord[] = [];
    const outgoing: FriendshipRecord[] = [];
    const byPeer: Record<string, FriendshipRecord> = {};

    for (const rec of friendships) {
      const peer = getFriendPeer(rec, myPlayerId);
      byPeer[peer.uid] = rec;
      if (rec.status === 'accepted') {
        accepted.push(rec);
      } else if (rec.requestedBy === myPlayerId) {
        outgoing.push(rec);
      } else {
        incoming.push(rec);
      }
    }

    // Sort accepted friends with Online players first, then In match, then Offline
    accepted.sort((a, b) => {
      const peerA = getFriendPeer(a, myPlayerId);
      const peerB = getFriendPeer(b, myPlayerId);
      const statusA = onlineById[peerA.uid];
      const statusB = onlineById[peerB.uid];
      const scoreA = statusA ? (statusA.inMatch ? 1 : 2) : 0;
      const scoreB = statusB ? (statusB.inMatch ? 1 : 2) : 0;
      if (scoreB !== scoreA) return scoreB - scoreA;
      return peerA.name.localeCompare(peerB.name);
    });

    return {
      acceptedFriends: accepted,
      incomingRequests: incoming,
      outgoingRequests: outgoing,
      friendshipByPeerId: byPeer,
    };
  }, [friendships, myPlayerId, onlineById]);

  const onlineFriendsCount = acceptedFriends.filter(
    (rec) => Boolean(onlineById[getFriendPeer(rec, myPlayerId).uid]),
  ).length;

  const otherOnlineCount = onlinePlayers.filter((p) => p.id !== myPlayerId).length;

  async function handleSearchPlayers(e: FormEvent) {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setSearchLoading(true);
    setFriendsError(null);
    setHasSearched(true);
    try {
      const results = await searchPlayersByUsername(q);
      setSearchResults(results.filter((r) => r.userId !== myPlayerId));
    } catch (err) {
      setFriendsError(err instanceof Error ? err.message : 'Failed to search players.');
    } finally {
      setSearchLoading(false);
    }
  }

  async function handleAddFriend(targetUid: string, targetName: string) {
    if (!myPlayerId || busyId) return;
    setBusyId(targetUid);
    setFriendsError(null);
    try {
      await sendFriendRequest({
        fromUid: myPlayerId,
        fromName: myName,
        toUid: targetUid,
        toName: targetName,
      });
    } catch (err) {
      setFriendsError(err instanceof Error ? err.message : 'Could not send friend request.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleAcceptRequest(friendshipId: string) {
    setBusyId(friendshipId);
    setFriendsError(null);
    try {
      await acceptFriendRequest(friendshipId);
    } catch (err) {
      setFriendsError(err instanceof Error ? err.message : 'Could not accept request.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemoveOrCancel(friendshipId: string) {
    setBusyId(friendshipId);
    setFriendsError(null);
    try {
      await removeFriendship(friendshipId);
    } catch (err) {
      setFriendsError(err instanceof Error ? err.message : 'Could not update friendship.');
    } finally {
      setBusyId(null);
    }
  }

  function submitRoomGuess(raw: string) {
    if (!room || room.status !== 'playing') return;
    if (raw.trim().length < 2) return;
    sendRoomGuess(raw.trim());
    setGuess('');
  }

  function handleGuess(e: FormEvent) {
    e.preventDefault();
    submitRoomGuess(guess);
  }

  // ---- Lobby View: Two Modes (Random Match & Friends) ----
  if (!room) {
    return (
      <div className="max-w-4xl mx-auto py-8 sm:py-10 space-y-7 pb-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#f1f5f2]">
              Multiplayer
            </h1>
            <p className="text-sm text-slate-400">
              Jump into a random matchup or add friends to see when they are online and challenge
              them anytime.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-[#111a21] border border-white/[0.08] rounded-lg w-fit shrink-0">
            <button
              type="button"
              onClick={() => {
                clearMessages();
                setTab('random');
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'random'
                  ? 'bg-emerald-400 text-[#06130d]'
                  : 'text-slate-400 hover:text-[#f1f5f2]'
              }`}
            >
              <Swords className="w-3.5 h-3.5" />
              <span>Random Match</span>
            </button>
            <button
              type="button"
              onClick={() => {
                clearMessages();
                setTab('friends');
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === 'friends'
                  ? 'bg-emerald-400 text-[#06130d]'
                  : 'text-slate-400 hover:text-[#f1f5f2]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Friends</span>
              {incomingRequests.length > 0 && (
                <span className="ml-0.5 font-mono text-[10px] px-1.5 py-0.5 rounded-full bg-amber-400 text-[#06130d] font-bold">
                  {incomingRequests.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {wsError && (
          <div className="p-3.5 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-200">
            {wsError}
          </div>
        )}
        {wsNotice && (
          <div className="p-3.5 rounded-lg bg-amber-500/10 border border-amber-400/30 text-sm text-amber-200">
            {wsNotice}
          </div>
        )}

        {tab === 'random' ? (
          <div className="bg-[#111a21] border border-white/[0.08] rounded-xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5">
                  <Swords className="w-3.5 h-3.5" />
                  <span>Random Matchmaking</span>
                </div>
                <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#f1f5f2]">
                  Play the next challenger online
                </h2>
                <p className="text-sm text-slate-400 max-w-xl">
                  Turn-based Top 10 football trivia with no countdown timers. We pair you
                  automatically with the next available player.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-300 bg-[#0d151b] border border-white/[0.08] px-3 py-2 rounded-lg shrink-0">
                <span
                  className={`w-2 h-2 rounded-full ${
                    wsConnected ? 'bg-emerald-400' : 'bg-slate-500'
                  }`}
                />
                <span className="font-mono tabular-nums">
                  {wsConnected ? `${otherOnlineCount} other online` : 'Connecting...'}
                </span>
              </div>
            </div>

            {searching ? (
              <div className="pt-2 space-y-3 max-w-md">
                <div className="flex items-center gap-2.5 text-sm text-emerald-300">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    Searching for an opponent...
                    {queueCount > 1 ? ` (${queueCount} in queue)` : ''}
                  </span>
                </div>
                <button
                  onClick={leaveQueue}
                  className="w-full sm:w-auto px-6 py-2.5 text-sm font-medium text-slate-200 bg-white/10 border border-white/15 rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
                >
                  Cancel Search
                </button>
              </div>
            ) : (
              <div className="pt-2">
                <button
                  onClick={joinQueue}
                  disabled={!wsConnected}
                  className="w-full sm:w-auto px-8 py-3 text-sm font-semibold text-[#06130d] bg-emerald-400 rounded-lg hover:bg-emerald-300 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {wsConnected ? 'Find Match' : 'Connecting...'}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {friendsError && (
              <div className="p-3.5 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-200">
                {friendsError}
              </div>
            )}

            {/* Add Friend Search */}
            <section className="bg-[#111a21] border border-white/[0.08] rounded-xl p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-[#f1f5f2]">Add a friend</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Search by username (case-sensitive prefix) to send a friend request.
                </p>
              </div>

              <form onSubmit={handleSearchPlayers} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Enter player username..."
                    maxLength={20}
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#0d151b] border border-white/10 rounded-lg text-[#f1f5f2] placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searchLoading || searchQuery.trim().length === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-[#06130d] bg-emerald-400 rounded-lg hover:bg-emerald-300 disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {searchLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                  <span>Search</span>
                </button>
              </form>

              {hasSearched && !searchLoading && (
                <div className="divide-y divide-white/[0.06] border border-white/[0.06] rounded-lg overflow-hidden bg-[#0d151b]">
                  {searchResults.length === 0 ? (
                    <div className="p-4 text-xs text-slate-400 text-center">
                      No matching players found. Check capitalization or ask for their exact
                      username.
                    </div>
                  ) : (
                    searchResults.map((player) => {
                      const existing = friendshipByPeerId[player.userId];
                      const liveStatus = onlineById[player.userId];
                      const pairKey = buildFriendshipKey(myPlayerId, player.userId).friendshipId;
                      return (
                        <div
                          key={player.userId}
                          className="px-4 py-3 flex items-center justify-between gap-3 text-sm"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                liveStatus
                                  ? liveStatus.inMatch
                                    ? 'bg-amber-400'
                                    : 'bg-emerald-400'
                                  : 'bg-slate-600'
                              }`}
                            />
                            <div className="min-w-0">
                              <div className="font-medium text-[#f1f5f2] truncate">
                                {player.displayName}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {liveStatus
                                  ? liveStatus.inMatch
                                    ? 'In match'
                                    : 'Online'
                                  : 'Offline'}
                                {' · '}
                                <span className="font-mono tabular-nums">
                                  {player.totalPoints.toLocaleString()} pts
                                </span>
                              </div>
                            </div>
                          </div>

                          {existing ? (
                            existing.status === 'accepted' ? (
                              <span className="text-xs font-medium text-emerald-400 shrink-0">
                                Friends
                              </span>
                            ) : existing.requestedBy === myPlayerId ? (
                              <span className="text-xs text-slate-400 shrink-0">Pending</span>
                            ) : (
                              <button
                                onClick={() => void handleAcceptRequest(existing.friendshipId)}
                                disabled={busyId === pairKey}
                                className="px-3 py-1.5 text-xs font-semibold text-[#06130d] bg-emerald-400 rounded-lg hover:bg-emerald-300 cursor-pointer shrink-0"
                              >
                                Accept
                              </button>
                            )
                          ) : (
                            <button
                              onClick={() => void handleAddFriend(player.userId, player.displayName)}
                              disabled={busyId === player.userId}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-amber-300 bg-amber-500/15 border border-amber-400/40 rounded-lg hover:bg-amber-500/25 cursor-pointer shrink-0 disabled:opacity-50"
                            >
                              <UserPlus className="w-3.5 h-3.5" />
                              <span>Add</span>
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </section>

            {/* Incoming Friend Requests */}
            {incomingRequests.length > 0 && (
              <section className="space-y-2.5">
                <h3 className="text-xs font-semibold text-amber-300">
                  Incoming Friend Requests ({incomingRequests.length})
                </h3>
                <div className="bg-[#111a21] border border-amber-400/35 rounded-xl divide-y divide-white/[0.06] overflow-hidden">
                  {incomingRequests.map((req) => {
                    const peer = getFriendPeer(req, myPlayerId);
                    const live = onlineById[peer.uid];
                    return (
                      <div
                        key={req.friendshipId}
                        className="px-5 py-3.5 flex items-center justify-between gap-3 text-sm"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              live
                                ? live.inMatch
                                  ? 'bg-amber-400'
                                  : 'bg-emerald-400'
                                : 'bg-slate-600'
                            }`}
                          />
                          <span className="font-medium text-[#f1f5f2] truncate">
                            {live?.name || peer.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            onClick={() => void handleAcceptRequest(req.friendshipId)}
                            disabled={busyId === req.friendshipId}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#06130d] bg-emerald-400 rounded-lg hover:bg-emerald-300 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Accept</span>
                          </button>
                          <button
                            onClick={() => void handleRemoveOrCancel(req.friendshipId)}
                            disabled={busyId === req.friendshipId}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-300 bg-white/10 rounded-lg hover:bg-white/15 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Decline</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Accepted Friends List */}
            <section className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm text-slate-300">
                  <Users className="w-4 h-4 text-emerald-400" />
                  <span>Your Friends</span>
                  <span className="font-mono tabular-nums text-xs text-slate-500">
                    ({onlineFriendsCount} online / {acceptedFriends.length})
                  </span>
                </div>

                <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#111a21] border border-white/[0.08] rounded-lg w-fit">
                  {CHALLENGE_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setChallengeCategory(cat.id)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        challengeCategory === cat.id
                          ? 'bg-amber-400 text-[#06130d]'
                          : 'text-slate-400 hover:text-[#f1f5f2]'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-[#111a21] border border-white/[0.08] rounded-xl overflow-hidden">
                {friendsLoading ? (
                  <div className="p-8 flex items-center justify-center gap-2 text-sm text-slate-400">
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                    <span>Loading friends...</span>
                  </div>
                ) : acceptedFriends.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-400">
                    No friends added yet. Search by username above to build your rivals list.
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.06]">
                    {acceptedFriends.map((rec) => {
                      const peer = getFriendPeer(rec, myPlayerId);
                      const live = onlineById[peer.uid];
                      const isOnline = Boolean(live);
                      const isInMatch = Boolean(live?.inMatch);

                      return (
                        <div
                          key={rec.friendshipId}
                          className="px-5 py-3.5 flex items-center justify-between gap-4 text-sm"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                                isOnline
                                  ? isInMatch
                                    ? 'bg-amber-400'
                                    : 'bg-emerald-400'
                                  : 'bg-slate-600'
                              }`}
                            />
                            <div className="min-w-0">
                              <div className="font-medium text-[#f1f5f2] truncate">
                                {live?.name || peer.name}
                              </div>
                              <div
                                className={`text-xs ${
                                  isOnline
                                    ? isInMatch
                                      ? 'text-amber-300'
                                      : 'text-emerald-400'
                                    : 'text-slate-500'
                                }`}
                              >
                                {isOnline ? (isInMatch ? 'In match' : 'Online') : 'Offline'}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {isOnline && !isInMatch ? (
                              <button
                                onClick={() => challengeFriend(peer.uid, challengeCategory)}
                                disabled={!wsConnected}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-[#06130d] bg-amber-400 rounded-lg hover:bg-amber-300 disabled:opacity-50 transition-colors cursor-pointer"
                              >
                                <Swords className="w-3.5 h-3.5" />
                                <span>Challenge</span>
                              </button>
                            ) : (
                              <span className="text-xs text-slate-500 pr-1">
                                {isInMatch ? 'Playing' : 'Away'}
                              </span>
                            )}
                            <button
                              onClick={() => void handleRemoveOrCancel(rec.friendshipId)}
                              disabled={busyId === rec.friendshipId}
                              aria-label={`Remove ${live?.name || peer.name}`}
                              title="Remove friend"
                              className="p-1.5 text-slate-500 hover:text-red-400 transition-colors cursor-pointer"
                            >
                              <UserMinus className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* Outgoing Pending Requests */}
            {outgoingRequests.length > 0 && (
              <section className="space-y-2.5">
                <h3 className="text-xs font-medium text-slate-400">
                  Sent Requests ({outgoingRequests.length})
                </h3>
                <div className="bg-[#111a21] border border-white/[0.08] rounded-xl divide-y divide-white/[0.06] overflow-hidden">
                  {outgoingRequests.map((req) => {
                    const peer = getFriendPeer(req, myPlayerId);
                    const live = onlineById[peer.uid];
                    return (
                      <div
                        key={req.friendshipId}
                        className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              live ? 'bg-emerald-400' : 'bg-slate-600'
                            }`}
                          />
                          <span className="text-slate-200 truncate">
                            {live?.name || peer.name}
                          </span>
                          <span className="text-slate-500">· Pending</span>
                        </div>
                        <button
                          onClick={() => void handleRemoveOrCancel(req.friendshipId)}
                          disabled={busyId === req.friendshipId}
                          className="text-slate-400 hover:text-red-300 cursor-pointer shrink-0"
                        >
                          Cancel
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    );
  }

  const me = room.players.find((p) => p.id === myPlayerId);
  const isMyTurn =
    room.status === 'playing' && room.currentTurnPlayerId === myPlayerId && !me?.eliminated;
  const activePlayer = room.players.find((p) => p.id === room.currentTurnPlayerId);

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
        <div className="flex items-center gap-3 text-sm text-slate-300">
          <span className="font-medium text-[#f1f5f2]">
            {room.board ? CATEGORY_LABELS[room.board.category] : CATEGORY_LABELS[room.category]}
          </span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span className="text-xs text-slate-400">Turn-based · No time limit</span>
        </div>

        <button
          onClick={leaveRoom}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-red-300 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{room.status === 'waiting' ? 'Cancel Challenge' : 'Leave Match'}</span>
        </button>
      </div>

      {/* Waiting for challenged friend or board generation */}
      {(room.status === 'waiting' || room.status === 'generating') && (
        <div className="max-w-xl mx-auto bg-[#111a21] border border-white/[0.08] rounded-xl p-6 sm:p-8 space-y-5 text-center">
          <Loader2 className="w-7 h-7 animate-spin text-emerald-400 mx-auto" />
          <div className="space-y-1.5">
            <h2 className="font-display text-3xl font-bold text-[#f1f5f2]">
              {room.status === 'generating'
                ? 'Loading your Top 10 board...'
                : 'Waiting for your friend to accept'}
            </h2>
            <p className="text-sm text-slate-400">
              {room.status === 'generating'
                ? 'Both players are ready. Kickoff in a second.'
                : 'They have received a live challenge popup right inside Knows Ball.'}
            </p>
          </div>

          {room.errorMessage && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200">
              {room.errorMessage}
            </div>
          )}

          {room.status === 'waiting' && (
            <button
              onClick={leaveRoom}
              className="px-5 py-2.5 text-sm font-medium text-slate-200 bg-white/10 rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
            >
              Cancel Challenge
            </button>
          )}
        </div>
      )}

      {/* Active / Finished Game */}
      {room.board && (room.status === 'playing' || room.status === 'finished') && (
        <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_0.95fr] gap-6 items-start">
          <div className="space-y-4">
            {room.status === 'finished' && (
              <div className="p-5 rounded-xl bg-emerald-500/[0.1] border border-emerald-400/40 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs font-medium text-emerald-300">
                    <span>Full Time</span>
                    {coinsEarned !== null && coinsEarned > 0 && (
                      <>
                        <span aria-hidden="true" className="text-slate-500">·</span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums text-amber-300">
                          <Coins className="w-3.5 h-3.5" />+{coinsEarned} coins
                        </span>
                      </>
                    )}
                  </div>
                  <div className="font-display text-2xl sm:text-3xl font-bold text-[#f1f5f2]">
                    {room.winnerReason}
                  </div>
                </div>
                <button
                  onClick={requestRematch}
                  className="px-4 py-2 text-sm font-semibold text-[#06130d] bg-emerald-400 rounded-lg hover:bg-emerald-300 cursor-pointer"
                >
                  Rematch
                </button>
              </div>
            )}

            <TenableBoard
              board={room.board}
              finished={room.status === 'finished'}
              highlightRank={highlightRank}
              currentPlayerId={myPlayerId}
            />
          </div>

          <div className="space-y-5">
            <div className="bg-[#111a21] border border-white/[0.08] rounded-xl p-5 space-y-4">
              {room.status === 'playing' && (
                <div className="text-xs pb-3 border-b border-white/[0.06] font-medium text-slate-200">
                  {isMyTurn ? 'Your turn' : `Waiting for ${activePlayer?.name || 'opponent'}...`}
                </div>
              )}

              <div className="space-y-2.5">
                {[...room.players]
                  .sort((a, b) => b.score - a.score)
                  .map((p) => {
                    const active = room.status === 'playing' && room.currentTurnPlayerId === p.id;
                    return (
                      <div
                        key={p.id}
                        className={`flex items-center justify-between p-3 rounded-lg border ${
                          active
                            ? 'bg-emerald-500/[0.1] border-emerald-400/50'
                            : 'bg-[#0d151b] border-white/[0.06]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#f1f5f2] truncate">
                            {p.name}{' '}
                            {p.id === myPlayerId && (
                              <span className="text-xs font-normal text-slate-400">(You)</span>
                            )}
                          </div>
                          <div className="text-xs text-slate-400 font-mono tabular-nums">
                            {p.eliminated
                              ? 'Eliminated'
                              : `Strikes: ${p.strikes}/${p.maxStrikes} · ${p.slotsFound} found`}
                          </div>
                        </div>
                        <div className="font-mono text-xl font-bold tabular-nums text-[#f1f5f2]">
                          {p.score}
                        </div>
                      </div>
                    );
                  })}
              </div>

              {room.status === 'playing' && (
                <form onSubmit={handleGuess} className="space-y-2 pt-2">
                  <div className="flex gap-2">
                    <AnswerAutocomplete
                      inputRef={inputRef}
                      value={guess}
                      onChange={setGuess}
                      onSelectSuggestion={(name) => submitRoomGuess(name)}
                      disabled={!isMyTurn}
                      placeholder={
                        isMyTurn ? 'Type a player, club, or country...' : 'Waiting for opponent...'
                      }
                    />
                    <button
                      type="submit"
                      disabled={!isMyTurn || guess.trim().length < 2}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-[#06130d] bg-emerald-400 rounded-lg hover:bg-emerald-300 disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      <Send className="w-4 h-4" />
                      <span>Guess</span>
                    </button>
                  </div>
                  {wsNotice && <p className="text-xs text-amber-300">{wsNotice}</p>}
                  {wsError && <p className="text-xs text-red-400">{wsError}</p>}
                </form>
              )}
            </div>

            <div className="bg-[#111a21] border border-white/[0.08] rounded-xl p-5 space-y-3">
              <div className="text-xs font-medium text-slate-400">Live Feed</div>
              {room.feed.length === 0 ? (
                <p className="text-xs text-slate-500 py-3 text-center">Match underway.</p>
              ) : (
                <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                  {[...room.feed].reverse().map((entry) => (
                    <div
                      key={entry.id}
                      className="text-xs border-b border-white/[0.05] pb-2 last:border-b-0 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-200">{entry.actorName}: </span>
                        <span className="text-slate-300">
                          {entry.correct ? entry.matchedName : entry.guess}
                        </span>
                      </div>
                      <span
                        className={`font-mono tabular-nums whitespace-nowrap shrink-0 ${
                          entry.correct ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {entry.correct ? `#${entry.rank} +${entry.pointsAwarded}` : 'Strike'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
