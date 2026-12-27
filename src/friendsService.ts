import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type { FriendshipRecord, LeaderboardEntry } from '../types/game.ts';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import { isValidUsername } from './validation.ts';

export function buildFriendshipKey(uid1: string, uid2: string): {
  friendshipId: string;
  userA: string;
  userB: string;
} {
  const [userA, userB] = uid1 < uid2 ? [uid1, uid2] : [uid2, uid1];
  return {
    friendshipId: `${userA}_${userB}`,
    userA,
    userB,
  };
}

export function subscribeFriendships(
  userId: string,
  onChange: (records: FriendshipRecord[]) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'friendships'),
    where('participantIds', 'array-contains', userId),
    limit(100),
  );
  return onSnapshot(
    q,
    (snap) => {
      onChange(snap.docs.map((d) => d.data() as FriendshipRecord));
    },
    (err) => {
      if (onError) {
        onError(err);
      } else {
        handleFirestoreError(err, OperationType.LIST, 'friendships');
      }
    },
  );
}

export async function searchPlayersByUsername(searchTerm: string): Promise<LeaderboardEntry[]> {
  const trimmed = searchTerm.trim();
  if (!trimmed) return [];
  const path = 'leaderboard';
  try {
    const q = query(
      collection(db, path),
      where('displayName', '>=', trimmed),
      where('displayName', '<=', `${trimmed}\uf8ff`),
      limit(20),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as LeaderboardEntry);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function sendFriendRequest(params: {
  fromUid: string;
  fromName: string;
  toUid: string;
  toName: string;
}): Promise<void> {
  if (params.fromUid === params.toUid) {
    throw new Error('You cannot add yourself as a friend.');
  }
  if (!isValidUsername(params.fromName) || !isValidUsername(params.toName)) {
    throw new Error('Both players need a valid alphanumeric username.');
  }

  const { friendshipId, userA, userB } = buildFriendshipKey(params.fromUid, params.toUid);
  const userAName = userA === params.fromUid ? params.fromName : params.toName;
  const userBName = userB === params.fromUid ? params.fromName : params.toName;
  const path = `friendships/${friendshipId}`;

  try {
    await setDoc(doc(db, 'friendships', friendshipId), {
      friendshipId,
      userA,
      userB,
      userAName,
      userBName,
      participantIds: [userA, userB],
      requestedBy: params.fromUid,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function acceptFriendRequest(friendshipId: string): Promise<void> {
  const path = `friendships/${friendshipId}`;
  try {
    await updateDoc(doc(db, 'friendships', friendshipId), {
      status: 'accepted',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removeFriendship(friendshipId: string): Promise<void> {
  const path = `friendships/${friendshipId}`;
  try {
    await deleteDoc(doc(db, 'friendships', friendshipId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function getFriendPeer(
  record: FriendshipRecord,
  myUid: string,
): { uid: string; name: string } {
  if (record.userA === myUid) {
    return { uid: record.userB, name: record.userBName };
  }
  return { uid: record.userA, name: record.userAName };
}
