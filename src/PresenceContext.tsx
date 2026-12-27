import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { playRevealSound, playStrikeSound } from '../lib/audio.ts';
import type {
  IncomingInvite,
  OnlinePlayerSummary,
  PublicRoomState,
  TriviaCategory,
} from '../types/game.ts';
import { useAuth } from './AuthContext.tsx';

interface PresenceContextValue {
  wsConnected: boolean;
  onlinePlayers: OnlinePlayerSummary[];
  onlineById: Record<string, OnlinePlayerSummary>;
  queueCount: number;
  searching: boolean;
  incomingChallenge: IncomingInvite | null;
  room: PublicRoomState | null;
  highlightRank: number | null;
  wsError: string | null;
  wsNotice: string | null;
  clearMessages: () => void;
  joinQueue: () => void;
  leaveQueue: () => void;
  challengeFriend: (targetPlayerId: string, category?: TriviaCategory) => void;
  acceptChallenge: (inviteId: string) => void;
  declineChallenge: () => void;
  sendRoomGuess: (guess: string) => void;
  requestRematch: () => void;
  leaveRoom: () => void;
}

const PresenceContext = createContext<PresenceContextValue | null>(null);

export function PresenceProvider({
  children,
  onEnterMatch,
}: {
  children: ReactNode;
  onEnterMatch?: () => void;
}) {
  const { user, profile, needsUsername } = useAuth();
  const [wsConnected, setWsConnected] = useState(false);
  const [onlinePlayers, setOnlinePlayers] = useState<OnlinePlayerSummary[]>([]);
  const [queueCount, setQueueCount] = useState(0);
  const [searching, setSearching] = useState(false);
  const [incomingChallenge, setIncomingChallenge] = useState<IncomingInvite | null>(null);
  const [room, setRoom] = useState<PublicRoomState | null>(null);
  const [highlightRank, setHighlightRank] = useState<number | null>(null);
  const [wsError, setWsError] = useState<string | null>(null);
  const [wsNotice, setWsNotice] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const lastFeedIdRef = useRef<string | null>(null);
  const onEnterMatchRef = useRef(onEnterMatch);
  onEnterMatchRef.current = onEnterMatch;

  const myPlayerId = user && !needsUsername ? user.uid : '';
  const myName = profile?.displayName || '';

  useEffect(() => {
    if (!myPlayerId || !myName) return;

    let cancelled = false;
    let reconnectTimer: number | null = null;

    function connect() {
      if (cancelled) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = socket;

      socket.onopen = () => {
        if (cancelled) {
          socket.close();
          return;
        }
        setWsConnected(true);
        setWsError(null);
        socket.send(
          JSON.stringify({
            type: 'presence:register',
            playerId: myPlayerId,
            playerName: myName,
          }),
        );
      };

      socket.onclose = () => {
        if (cancelled) return;
        setWsConnected(false);
        setSearching(false);
        reconnectTimer = window.setTimeout(connect, 2500);
      };

      socket.onerror = () => {
        if (!cancelled) {
          setWsError('Real-time connection interrupted.');
        }
      };

      socket.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data));
          if (msg.type === 'presence:update') {
            setOnlinePlayers((msg.online || []) as OnlinePlayerSummary[]);
            setQueueCount(Number(msg.queueCount || 0));
          } else if (msg.type === 'queue:status') {
            setSearching(Boolean(msg.searching));
            setQueueCount(Number(msg.queueCount || 0));
          } else if (msg.type === 'invite:received') {
            setIncomingChallenge(msg.invite as IncomingInvite);
          } else if (msg.type === 'invite:declined') {
            setRoom(null);
            setWsNotice(msg.message || 'Challenge declined.');
          } else if (msg.type === 'room:joined') {
            setSearching(false);
            setIncomingChallenge(null);
            setRoom(msg.state as PublicRoomState);
            setWsError(null);
            setWsNotice(null);
            onEnterMatchRef.current?.();
          } else if (msg.type === 'room:state') {
            const next = msg.state as PublicRoomState;
            const newest = next.feed[next.feed.length - 1];
            if (newest && newest.id !== lastFeedIdRef.current) {
              lastFeedIdRef.current = newest.id;
              if (newest.correct && newest.rank) {
                setHighlightRank(newest.rank);
                playRevealSound(newest.rank);
              } else {
                playStrikeSound();
              }
            }
            setRoom(next);
          } else if (msg.type === 'room:error') {
            setWsError(msg.message || 'Match error.');
          } else if (msg.type === 'room:notice') {
            setWsNotice(msg.message);
          }
        } catch {
          // ignore malformed messages
        }
      };
    }

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
      setWsConnected(false);
      setSearching(false);
    };
  }, [myPlayerId, myName]);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    } else {
      setWsError('Connecting to match server. Try again in a moment.');
    }
  }, []);

  const clearMessages = useCallback(() => {
    setWsError(null);
    setWsNotice(null);
  }, []);

  const joinQueue = useCallback(() => {
    setWsError(null);
    setWsNotice(null);
    sendWs({ type: 'queue:join' });
  }, [sendWs]);

  const leaveQueue = useCallback(() => {
    sendWs({ type: 'queue:leave' });
  }, [sendWs]);

  const challengeFriend = useCallback(
    (targetPlayerId: string, category?: TriviaCategory) => {
      setWsError(null);
      setWsNotice(null);
      sendWs({
        type: 'invite:send',
        targetPlayerId,
        ...(category && category !== 'mixed' ? { category } : {}),
      });
    },
    [sendWs],
  );

  const acceptChallenge = useCallback(
    (inviteId: string) => {
      setWsError(null);
      setWsNotice(null);
      sendWs({ type: 'invite:accept', inviteId });
      setIncomingChallenge(null);
    },
    [sendWs],
  );

  const declineChallenge = useCallback(() => {
    if (incomingChallenge) {
      sendWs({ type: 'invite:decline', inviteId: incomingChallenge.inviteId });
    }
    setIncomingChallenge(null);
  }, [incomingChallenge, sendWs]);

  const sendRoomGuess = useCallback(
    (guess: string) => {
      setWsError(null);
      setWsNotice(null);
      sendWs({ type: 'room:guess', guess });
    },
    [sendWs],
  );

  const requestRematch = useCallback(() => {
    sendWs({ type: 'room:rematch' });
  }, [sendWs]);

  const leaveRoom = useCallback(() => {
    sendWs({ type: 'room:leave' });
    setRoom(null);
    setWsError(null);
    setWsNotice(null);
    lastFeedIdRef.current = null;
  }, [sendWs]);

  const onlineById = useMemo(() => {
    const map: Record<string, OnlinePlayerSummary> = {};
    for (const p of onlinePlayers) {
      map[p.id] = p;
    }
    return map;
  }, [onlinePlayers]);

  const value: PresenceContextValue = {
    wsConnected,
    onlinePlayers,
    onlineById,
    queueCount,
    searching,
    incomingChallenge,
    room,
    highlightRank,
    wsError,
    wsNotice,
    clearMessages,
    joinQueue,
    leaveQueue,
    challengeFriend,
    acceptChallenge,
    declineChallenge,
    sendRoomGuess,
    requestRematch,
    leaveRoom,
  };

  return <PresenceContext.Provider value={value}>{children}</PresenceContext.Provider>;
}

export function usePresence(): PresenceContextValue {
  const ctx = useContext(PresenceContext);
  if (!ctx) throw new Error('usePresence must be used inside PresenceProvider.');
  return ctx;
}
