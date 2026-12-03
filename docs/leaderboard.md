# XP & leaderboard at scale

Designed for ~1M users earning XP continuously (watch-time heartbeats + chat). Code lives in
`packages/xp-engine` (shared by the API and the WebSocket gateway).

## Why the old design couldn't scale

| Old behaviour | At 1M users (~33k awards/s from watch heartbeats) |
|---|---|
| Each award: Postgres transaction (log insert + read-modify-write of `xp`) | ~33k write transactions/s; concurrent awards overwrote each other (lost XP) |
| Each award: 2 extra `ORDER BY xp LIMIT 3` queries to detect top-3 changes | ~66k extra queries/s |
| Each leaderboard page: `COUNT(*)` + a `count(xp > ...)` to compute rank | full-table work per request, slower the deeper you page |

## Design

```
award ──Lua (1 RTT, atomic)──▶ Redis
                               ├─ {xp}:lb       ZSET  userId → XP      (ranking)
                               ├─ {xp}:pending  HASH  userId → Δ       (not yet in Postgres)
                               └─ {xp}:pendlog  HASH  user|action → Δ  (aggregated logs)
                                        │ every 2s, one node (lock)
                                        ▼
                    XpFlusher: rotate → per-5k-user transactions:
                    UPDATE profiles … FROM unnest(ids, deltas) + level fixes
                    + 1 log row per user/action/window + ledger row (exactly-once)
reads ──▶ ZREVRANGE / ZREVRANK / ZCARD + cached name/avatar cards (+1s per-node memo for top ranks)
top-3 ──▶ broadcaster: 1×/s on one node, publishes only on change
```

- **No lost updates.** `ZINCRBY` + `HINCRBY` run in one Lua script.
- **Postgres load is O(active users per flush window), not O(awards).** 200k awards become one
  aggregated log row per user and action, plus one bulk UPDATE per 5k users.
- **Exactly-once.** Every flush chunk inserts an `xp_flush_batches` row in the same transaction. If the
  flusher crashes after commit, the retry sees the row and only cleans up Redis.
- **Reads cost O(log N)** whatever the rank. `GET /api/v1/leaderboard/me` returns the caller's rank and neighbours.
- **Cluster-ready.** All XP keys share the `{xp}` hash tag.

## Failure modes

| Situation | Behaviour |
|---|---|
| Redis down | Awards switch to atomic Postgres increments. Reads switch to Postgres (count cached 30s). When Redis returns, affected scores are re-synced (`ZADD GT`). |
| Redis restarted with persistence | Scores and pending deltas survive (see below). |
| Redis data lost | Up to one flush window of XP (≈2s) is lost; the ZSET is rebuilt from Postgres on startup (`ZADD NX`, ~12s per 1M users). |
| Flusher crash mid-batch | Batch stays in Redis (`{xp}:flushing`), retried next tick; ledger prevents double apply. |
| User deleted/banned | Dropped from the ZSET the first time a page would show them. |

## Production requirements

- Redis with **`maxmemory-policy noeviction`** (an evicting cache would silently drop scores and pending XP),
  and **AOF `appendfsync everysec`**. Budget about **105 MB per 1M users** for the ZSET, plus name/avatar cards (6h TTL).
- One Redis primary handles the award rate below. Past that, shard by hash tag (e.g. per season or region).
- Profile reads (`/auth/me`, profiles) show Postgres XP, which lags Redis by at most one flush interval.
  Leaderboard and `/xp/me` read Redis.
- Ties: equal XP is ordered by userId (descending).

| Env | Default | |
|---|---|---|
| `XP_FLUSH_INTERVAL_MS` | 2000 | write-behind cadence |
| `LEADERBOARD_TOP3_INTERVAL_MS` | 1000 | top-3 change detection / broadcast |

## Verification

- `apps/backend/src/modules/xp/__tests__/leaderboard.integration.test.ts`: real Redis + Postgres:
  2,000 concurrent awards with no loss, seeding, exactly-once flush with awards racing it, crash replay,
  ordering/cursors/ranks, deleted-user cleanup, Postgres fallback.
- `npx tsx apps/backend/scripts/bench-leaderboard.ts [users] [awards] [concurrency]`: creates throwaway
  users, measures everything below, and cleans up.

### Benchmark (1,000,000 users, local machine, single Node process)

| Measurement | Result |
|---|---|
| Rebuild ZSET from Postgres (1,000,035 users) | 8.3 s, **104.7 MB** Redis memory |
| XP awards, 500 concurrent, one Node process | **117,897 awards/s**, p50 4.1 ms, p99 6.9 ms |
| Page of 20 at rank 1,000 / 500,017 / 1,000,010 | p50 **0.10 ms** at every depth (p99 ≤ 0.64 ms) |
| "My rank" + neighbours, random user | p50 3.8 ms, p99 15 ms |
| Flush 200k awards (181,320 distinct users) to Postgres | **17.2 s**, XP awarded = XP applied (exact) |
| *Old:* `COUNT(*)` per page / rank via `count(xp > …)` | 25 ms / 36 ms each, with only 1M rows |
| *Old:* top-3 query, run twice per award | 0.4 ms each × 2 × every award |

### Sizing the flush interval

The flusher applies about **10k users/s** (4 parallel chunk transactions, local Postgres). Postgres row
writes per second = `min(award rate, active users / flush interval)`, because several awards to the same user
inside one window merge into a single update.

At 1M concurrent watchers with a 30 s heartbeat (~33k awards/s):

| `XP_FLUSH_INTERVAL_MS` | Users per flush | Postgres row updates/s | Fits ~10k/s? | Worst-case XP lost if Redis *data* is lost |
|---|---|---|---|---|
| 2 000 (dev default) | ~66k | ~33k | no | 2 s |
| 30 000 | ~1M | ~33k | no | 30 s |
| 60 000 | ~1M | ~16.7k | borderline | 60 s |
| 300 000 | ~1M | ~3.3k | yes | 5 min (AOF makes real loss ≈ 1 s) |

**Production recommendation at 1M users:** `XP_FLUSH_INTERVAL_MS` = 60–300 s, AOF on, and a production-grade
Postgres. Leaderboard freshness doesn't depend on this, because Redis is always live.

**Follow-up for 1M users:** `user_xp_logs` gets one row per user, per action, per flush window. Roll it up
per user per day (upsert on `userId, action, day`), or partition it by month, before launch.

