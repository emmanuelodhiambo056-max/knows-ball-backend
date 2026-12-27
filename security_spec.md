# Knows Ball Security Specification

## Data Invariants
1. **PII Isolation & Email Integrity**: Email addresses live solely in `/users/{userId}`, must strictly match `request.auth.token.email`, are readable only by the owner (`request.auth.uid == userId`), and `list` is unconditionally denied.
2. **Verified Legal & 18+ Consent**: Account creation and gameplay writes require `ageConfirmed18Plus == true`, `termsAccepted == true`, `privacyAccepted == true`, a valid `termsVersion`, and server-stamped `termsAcceptedAt`.
3. **Leaderboard Integrity & Exact Delta Bounds**: `/leaderboard/{userId}` holds zero PII, requires `isSignedIn()` on all reads, caps list queries at 50, requires `displayName` to match `/users/{userId}`, enforces `wins + losses + draws == gamesPlayed`, `soloWins + multiplayerWins <= wins`, `currentStreak <= bestStreak`, category guess totals `<= totalGuesses`, and restricts per-update increments to at most `1` game, `550` points, `10` correct guesses, `20` total guesses, and `+1` streak/daily streak. Renames (`gamesDelta == 0`) lock all numeric stats unchanged.
4. **Immutable Match History**: `/users/{userId}/matches/{matchId}` caps `list` at 100, requires accepted terms on `/users/{userId}`, strictly enforces `playerScore <= 550` (`<= slotsFound * 100`), `totalSlots == 10`, `strikesUsed <= 3`, `slotsFound <= correctGuesses <= totalGuesses`, and forbids update/delete.
5. **One Daily Attempt Per Day**: `/dailyChallenges/{dateKey}/attempts/{userId}` restricts `dateKey` to `YYYY-MM-DD`, requires `isSignedIn()` on reads, caps `list` at 50, verifies `displayName` matches `/users/{userId}`, enforces `score <= 550` (`<= slotsFound * 100`), and forbids update/delete.
6. **Hardened Persistent Friendships**: `/friendships/{friendshipId}` uses deterministic sorted keys `userA_userB` (`userA < userB`), verifies both accounts accepted terms, checks both usernames against `/leaderboard`, caps `list` at 100 scoped to `request.auth.uid in resource.data.participantIds`, prevents self-friendship and self-acceptance (only recipient may transition `pending -> accepted`), and allows only participants to cancel/decline/remove.
7. **Email Verification & Bounded Sizes**: All client writes require `request.auth.token.email_verified == true`. All IDs match strict regex and length bounds, and all timestamps match `request.time`.

## Red Team Audit Matrix
1. **Identity & Email Spoofing**: Creating `/users/victim` or writing a different `email` than `request.auth.token.email` → `PERMISSION_DENIED`.
2. **Missing 18+ / Terms Consent**: Creating `/users/u1` with `ageConfirmed18Plus: false` or `termsAccepted: false` → `PERMISSION_DENIED`.
3. **Unverified Email Write**: Any write with `email_verified: false` → `PERMISSION_DENIED`.
4. **PII Cross-Read / Scraping**: `get /users/victim` or `list /users` → `PERMISSION_DENIED`.
5. **Shadow Field Injection**: Adding `isAdmin: true` on any collection → `PERMISSION_DENIED`.
6. **Forged Timestamps**: Passing client timestamps instead of `request.time` → `PERMISSION_DENIED`.
7. **Score & Stat Inflation**: Claiming `playerScore: 900`, `totalPoints` jump `> 550`, `wins: 500`, or `dailyStreak: 99` on one update → `PERMISSION_DENIED`.
8. **Stat Tampering During Rename**: Changing `totalPoints` or `currentStreak` while `gamesPlayed` stays constant (`gamesDelta == 0`) → `PERMISSION_DENIED`.
9. **Username Spoofing**: Creating a daily attempt, leaderboard entry, or friend request with a mismatched `displayName` → `PERMISSION_DENIED`.
10. **Self-Acceptance of Friend Request**: Request sender updating `status: 'accepted'` → `PERMISSION_DENIED`.
11. **Unbounded Collection Scans**: Listing `/leaderboard`, `/dailyChallenges/.../attempts`, `/users/.../matches`, or `/friendships` without a valid `limit(...)` within cap → `PERMISSION_DENIED`.
12. **Daily Overwrite & Match Tampering**: Updating/deleting matches or daily attempts → `PERMISSION_DENIED`.
