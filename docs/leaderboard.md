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

