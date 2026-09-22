# SpawniX — Live Streaming Platform

## 1. Project Overview

SpawniX is a scalable live-streaming and creator platform inspired by products such as Twitch and Kick.

The platform should support:
- Professional live streaming
- OBS-based streaming using stream keys
- Real-time chat
- Creator profiles and dashboards
- VODs and clips
- Creator monetization
- Communities
- Discovery and recommendations
- Real-time notifications
- Analytics
- Moderation
- A scalable event-driven backend

The goal is to build SpawniX as a production-oriented, scalable platform rather than a simple CRUD college project.

---

# 2. Product Vision

SpawniX should combine:

**LIVE + COMMUNITY + CLIPS + CREATOR ECONOMY**

The platform should feel modern, fast, premium, creator-focused, and highly responsive.

Do not blindly copy Twitch/Kick UI. Use them as product references while creating a distinct SpawniX identity.

---

# 3. Design System / Visual Direction

## Primary Theme

The entire application should use a **neutral black-and-white visual foundation**.

Primary colors:
- Black
- White
- Shades of gray
- Off-white / muted neutrals

Accent:
- A **dark, muted shade of peach** should be used as the primary accent color.
- Peach should be used selectively for CTAs, active states, highlights, badges, focus states, and important visual emphasis.
- Do NOT make the entire interface peach.
- The overall interface must remain predominantly neutral.

The design should feel:
- Minimal
- Premium
- Modern
- Clean
- Slightly edgy
- Creator/gaming oriented without becoming overly neon
- High contrast
- Professional

Avoid:
- Excessive gradients
- Excessive glassmorphism
- Neon gaming aesthetics
- Too many colors
- Visually noisy dashboards
- Generic SaaS-looking layouts

## UI Framework

Use **shadcn/ui** as the primary UI foundation.

Multiple UI/component libraries may be used where appropriate, but:
- shadcn/ui should remain the primary design system.
- Libraries must be visually integrated rather than making the application feel like several unrelated products.
- Prefer reusable components.
- Avoid unnecessary dependency bloat.
- Do not introduce a UI library just for a single simple component unless there is a strong reason.

Potential supporting libraries can include libraries for:
- Icons
- Charts
- Animations
- Rich text
- Date/time
- Data tables
- Media/player UI
- Specialized interactions

Always prioritize consistency with the SpawniX design language.

---

# 4. Core Product Areas

## 4.1 Landing Page

The landing page should communicate:

> SpawniX is a next-generation live streaming platform for creators and communities.

Possible sections:
- Hero
- Featured live streams
- Trending creators
- Popular categories
- Clips
- Creator monetization
- Platform features
- Community
- CTA to start streaming
- Footer

The page should have strong visual hierarchy and high-quality spacing/typography.

---

# 5. Authentication

Support:
- Sign up
- Login
- Logout
- Email verification
- Forgot password
- Reset password
- OAuth/social login if implemented
- Session management
- Account security

Possible roles:
- Viewer
- Creator
- Moderator
- Admin

Authentication and authorization must be handled securely.

---

# 6. User Profiles

Users should have:
- Avatar
- Username
- Display name
- Bio
- Banner
- Social links
- Followers
- Following
- Badges
- Account creation date
- Activity/content where appropriate

Creator profiles should additionally include:
- Live status
- Stream schedule
- Latest VODs
- Clips
- Popular videos
- Community posts
- Subscriber information where appropriate

---

# 7. Live Streaming

Live streaming is a core feature.

## OBS Support

Creators must be able to stream directly from OBS using a stream key.

Creator dashboard should provide:

- RTMP server URL
- Stream key
- Copy button
- Reveal/hide stream key
- Regenerate stream key
- Stream status
- Connection status where possible

Example:

Server:
`rtmp://ingest.spawnix.com/live`

Stream Key:
`sk_live_xxxxxxxxxxxxxxxxx`

OBS should be configured using:

`Settings → Stream → Service: Custom`

## Stream Key Requirements

Stream keys must:
- Be cryptographically random
- Be treated as secrets
- Never be exposed unnecessarily
- Be stored securely (preferably hashed)
- Support regeneration
- Invalidate the old key after regeneration
- Never be used as a user password

---

# 8. Streaming Architecture

The application should NOT send video through the normal REST API.

Recommended conceptual pipeline:

OBS
↓
RTMP
↓
Load Balancer
↓
RTMP Ingest Cluster
↓
Transcoding
↓
Packaging
↓
CDN
↓
Viewers

Potential media infrastructure:
- MediaMTX
- SRS
- OvenMediaEngine
- Other production-grade media servers

The application backend should manage:
- Stream metadata
- Creator identity
- Stream keys
- Permissions
- Stream lifecycle
- Analytics
- Notifications
- Discovery
- Chat integration

The media layer should handle actual video transport.

---

# 9. Adaptive Streaming

Support multiple quality levels where possible:

- 1080p
- 720p
- 480p
- 360p

Use adaptive bitrate streaming.

The player should support:
- Quality selection
- Auto quality
- Fullscreen
- Picture-in-picture where supported
- Volume
- Mute
- Theater mode
- Live indicator
- DVR/rewind where supported

---

# 10. Stream Lifecycle

A stream should have states such as:

- OFFLINE
- STARTING
- LIVE
- ENDING
- ENDED
- ERROR

When OBS connects:
- Validate stream key
- Identify creator
- Create/update stream session
- Mark creator as live
- Publish a STREAM_STARTED event

When OBS disconnects:
- Mark stream as ended
- Publish STREAM_ENDED
- Start VOD processing if enabled
- Update analytics

---

# 11. Pub/Sub and Event-Driven Architecture

Use an event-driven architecture for scalable communication between services.

Examples:

`STREAM_STARTED`
`STREAM_ENDED`
`USER_FOLLOWED`
`SUBSCRIPTION_CREATED`
`CHAT_MESSAGE_CREATED`
`CLIP_CREATED`
`DONATION_RECEIVED`
`VOD_READY`
`NOTIFICATION_CREATED`

Concept:

Service A
↓
Message Broker / Pub/Sub
↓
Multiple consumers

Potential infrastructure:
- Redis Pub/Sub / Redis Streams
- Kafka
- NATS
- RabbitMQ
- Cloud messaging services

Choose the appropriate technology based on scale and durability requirements.

Do not introduce Kafka simply because it is popular. Start with the simplest infrastructure that meets the actual requirements and design the system so it can evolve.

---

# 12. Real-Time Chat

Chat should use WebSockets or another appropriate real-time transport.

Features:
- Real-time messages
- Emotes
- Custom emotes
- Mentions
- Replies
- Slow mode
- Followers-only mode
- Subscribers-only mode
- Moderators
- VIPs
- Message deletion
- Timeouts
- Bans
- Banned words
- Spam detection
- Link filtering
- Rate limiting
- Chat reactions
- Polls
- Predictions where appropriate

Potential architecture:

Viewer
↓
WebSocket Gateway
↓
Chat Service
↓
Redis / Pub/Sub
↓
WebSocket servers
↓
Connected viewers

Chat must be designed for large concurrent audiences.

---

# 13. Chat Replay

A VOD should optionally retain synchronized chat history.

Example:

VOD timestamp:
`01:24:31`

Chat shown at:
`01:24:31`

This allows viewers to experience the conversation that happened during the original live stream.

---

# 14. VOD System

Automatically create VODs from eligible live streams.

VOD features:
- Thumbnail
- Title
- Description
- Category
- Tags
- Duration
- View count
- Likes/reactions
- Chapters
- Chat replay
- Visibility controls
- Delete
- Publish/unpublish

---

# 15. Clips

Users should be able to create short clips from live streams/VODs.

Clip features:
- Select start/end point
- Preview
- Title
- Creator attribution
- Shareable URL
- View count
- Likes
- Comments/reactions where appropriate

Future AI functionality:
- Automatically detect interesting moments
- Generate clips
- Detect clutches
- Detect funny moments
- Detect high chat activity
- Generate clip titles

AI-generated clips should be reviewable before publishing.

---

# 16. Short-Form Content

Consider a dedicated short-form feed.

Example:

`SpawniX Clips`

Users can discover:
- Funny moments
- Gaming highlights
- Creator moments
- Stream highlights
- Trending clips

The recommendation system can eventually use:
- Watch time
- Completion rate
- Likes
- Shares
- Follows
- Categories
- Creator affinity
- Viewer history

---

# 17. Creator Dashboard

Creator Studio should include:

- Overview
- Stream
- Analytics
- Content
- VODs
- Clips
- Schedule
- Monetization
- Community
- Moderation
- Settings

Stream dashboard:
- Stream key
- RTMP URL
- Current status
- Current viewers
- Stream health
- Bitrate
- Resolution
- FPS
- Stream duration
- Chat
- Recent events

---

# 18. Creator Analytics

Track metrics such as:

- Concurrent viewers
- Peak viewers
- Average viewers
- Watch time
- Followers gained
- Subscribers
- Revenue
- Chat messages
- Engagement
- Retention
- Traffic sources
- Stream duration
- Returning viewers

Useful visualizations:
- Viewer retention
- Concurrent viewers over time
- Follower growth
- Revenue over time
- Chat activity
- Stream performance

---

# 19. Discovery

Homepage should not simply sort streams by viewer count.

Build toward personalized discovery:

- Recommended live streams
- Trending
- Categories
- Followed creators
- Continue watching
- Rising creators
- New creators
- Popular clips
- Recently watched
- Similar creators

Future recommendation system should consider:
- Watch history
- Watch time
- Follows
- Categories
- Engagement
- Viewer retention
- Creator affinity

---

# 20. Categories and Tags

Streams should support:
- Category
- Game
- Tags
- Language
- Content rating
- Custom tags

Examples:

`VALORANT`
`GTA`
`IRL`
`Just Chatting`
`Music`
`Esports`
`Coding`

---

# 21. Communities

Creators can build communities around their content.

Possible features:
- Community feed
- Posts
- Announcements
- Polls
- Events
- Discussion
- Community roles

Future direction can include Discord-like community functionality.

---

# 22. Co-Streaming

Support creator collaboration:

- Guest streams
- Co-hosting
- Split-screen
- Multi-creator streams
- Shared broadcasts

Creators should be able to invite other creators into a stream.

---

# 23. Raids

Creators can send their audience to another live creator.

Flow:

Streamer A ends stream
↓
Selects Streamer B
↓
Audience receives raid notification
↓
Audience joins Streamer B

Future improvement:
Recommend suitable creators based on audience interests.

---

# 24. Watch Parties

Potential future feature:
- Synchronized viewing
- Shared chat
- Reactions
- Polls
- Community interaction

Must account for copyright/licensing constraints.

---

# 25. Creator Monetization

Potential revenue sources:

- Subscriptions
- Paid memberships
- Donations/tips
- Gift subscriptions
- Ads
- Sponsorships
- Affiliate links
- Digital products
- Merch
- Paid events

Implement a proper financial ledger rather than directly treating a balance as a single mutable number.

---

# 26. Wallet / Transactions

Creator financial system should support:

- Earnings
- Pending balance
- Available balance
- Withdrawals
- Transaction history
- Refunds
- Platform fees
- Payment processor fees
- Payout status

All monetary operations should be auditable and idempotent.

---

# 27. Gamification

Potential features:

- Viewer XP
- Levels
- Badges
- Channel points
- Loyalty rewards
- Profile cosmetics
- Viewer streaks

Keep gamification optional and avoid making the interface feel cluttered.

---

# 28. Notifications

Real-time notifications for:

- Creator went live
- New follower
- Subscription
- Gift subscription
- Donation
- Raid
- Community announcement
- Clip interaction
- System events

Channels can eventually include:
- In-app
- Email
- Push
- Browser notifications

---

# 29. Moderation

Moderation must be treated as a core system.

Features:
- User reports
- Content reports
- Bans
- Timeouts
- Moderators
- Roles
- Banned words
- Spam detection
- Bot detection
- Rate limiting
- Raid protection
- Content classification
- Audit logs
- Appeals
- DMCA/copyright workflow
- Age/content controls

AI moderation can assist moderators but should not necessarily be the sole enforcement mechanism.

---

# 30. Admin Panel

Admin features:

- User management
- Creator management
- Stream management
- Reports
- Moderation
- Bans
- Categories
- Payments
- Payouts
- Platform analytics
- System health
- Audit logs
- Feature flags

---

# 31. Security

Security is a first-class requirement.

Implement:
- Secure authentication
- Authorization checks
- RBAC
- Rate limiting
- Input validation
- Output encoding
- CSRF protection where applicable
- CORS configuration
- Security headers
- Secure cookies/tokens
- Password hashing
- Secret management
- Stream-key security
- Audit logs
- Abuse prevention
- Idempotency for sensitive operations

Never trust client-side authorization.

---

# 32. Scalability

Design for horizontal scaling.

Potential components:

Frontend
↓
CDN
↓
Load Balancer
↓
API Gateway
↓
Stateless backend services
↓
Redis / Cache
↓
PostgreSQL
↓
Object Storage
↓
Message Broker
↓
Workers

Media pipeline should be independently scalable from the API/backend.

Avoid tightly coupling video infrastructure to normal application servers.

---

# 33. Suggested Backend Stack

The exact stack can evolve, but a possible foundation:

### Frontend
- Next.js / React
- TypeScript
- Tailwind CSS
- shadcn/ui
- Framer Motion where appropriate

### Backend
- Node.js
- TypeScript
- Express / Fastify / NestJS depending on architectural needs

### Database
- PostgreSQL

### Cache / Real-time infrastructure
- Redis
- WebSockets

### Event infrastructure
- Redis Streams / Pub/Sub initially
- Kafka or another durable event platform at larger scale if needed

### Storage
- S3-compatible object storage

### Streaming
- RTMP ingest
- MediaMTX / SRS / OvenMediaEngine or equivalent
- HLS/DASH
- CDN

### Infrastructure
- Docker
- CI/CD
- Cloud infrastructure
- Load balancing
- Monitoring/logging
- Infrastructure as code when appropriate

Do not over-engineer the first version.

---

# 34. Database Principles

Use PostgreSQL for transactional application data.

Likely entities:

- users
- profiles
- creators
- stream_keys
- streams
- stream_sessions
- categories
- tags
- follows
- subscriptions
- donations
- transactions
- wallets
- vods
- clips
- chat_messages
- chat_rooms
- moderation_actions
- reports
- notifications
- communities
- community_members
- analytics_events

Use proper:
- Foreign keys
- Indexes
- Constraints
- Transactions
- Unique constraints
- Pagination
- Soft deletion where appropriate

Do not put high-volume ephemeral data unnecessarily into PostgreSQL.

---

# 35. API Design

Use clear, versioned APIs.

Example:

`/api/v1/auth`
`/api/v1/users`
`/api/v1/creators`
`/api/v1/streams`
`/api/v1/categories`
`/api/v1/clips`
`/api/v1/vods`
`/api/v1/chat`
`/api/v1/notifications`
`/api/v1/analytics`
`/api/v1/payments`

Real-time functionality should use WebSockets/events rather than repeatedly polling REST APIs.

---

# 36. Frontend Principles

Use:
- Responsive layouts
- Accessible components
- Loading states
- Skeleton states
- Empty states
- Error states
- Optimistic UI where safe
- Infinite scrolling where appropriate
- Virtualized lists for very large datasets
- Lazy loading
- Code splitting
- Image optimization

The frontend should feel fast even when the backend is processing large amounts of data.

---

# 37. Component Architecture

Build reusable components.

Examples:

- Button
- Dialog
- Drawer
- Dropdown
- Tooltip
- Avatar
- Badge
- Tabs
- Data table
- Video player
- Stream card
- Creator card
- Chat message
- Chat panel
- Live indicator
- Viewer counter
- Stream status
- Notification item
- Analytics chart
- Creator dashboard widgets

Use shadcn/ui as the base wherever possible.

---

# 38. UX Rules

Always prioritize:
1. Clarity
2. Speed
3. Accessibility
4. Consistency
5. Visual hierarchy

Do not create unnecessary UI.

Avoid:
- Huge rounded cards everywhere
- Excessive shadows
- Random gradients
- Too many borders
- Too many colors
- Unnecessary animations
- Overly complex navigation

Animations should support UX rather than distract from content.

---

# 39. Performance

Performance targets should include:

- Fast initial page load
- Efficient video delivery
- Low chat latency
- Low API latency
- Efficient database queries
- CDN caching
- Redis caching
- Background jobs for expensive operations
- Image optimization
- Lazy loading
- Pagination
- Virtualization for high-volume lists

Never perform expensive processing synchronously inside user-facing requests if it can be handled asynchronously.

---

# 40. Observability

Production systems should include:

- Structured logging
- Metrics
- Tracing where useful
- Error tracking
- API latency monitoring
- Database monitoring
- Redis monitoring
- Queue monitoring
- Media server monitoring
- Stream health monitoring
- Alerting

Important streaming metrics:
- Ingest failures
- Stream disconnects
- Bitrate
- FPS
- Transcoding failures
- CDN errors
- Viewer count
- Playback failures
- Rebuffering

---

# 41. Development Philosophy

When implementing SpawniX:

- Prefer production-quality architecture.
- Keep services modular.
- Avoid premature microservices.
- Use clear boundaries between domains.
- Make APIs predictable.
- Make background operations asynchronous.
- Design for horizontal scaling.
- Security should never be an afterthought.
- Do not expose secrets to clients unnecessarily.
- Do not hardcode configuration.
- Use environment variables/secrets.
- Write maintainable TypeScript.
- Prefer reusable components.
- Keep business logic out of UI components.
- Validate all untrusted input.

---

# 42. MVP Priority

Do NOT attempt to build every feature at once.

## Phase 1 — Core MVP

Build:

1. Authentication
2. User profiles
3. Creator profiles
4. Creator dashboard
5. Stream key generation
6. OBS/RTMP ingest
7. Live stream page
8. Video player
9. Stream metadata
10. Real-time chat
11. Follow system
12. Live/offline status
13. Basic VOD
14. Basic discovery
15. Basic moderation
16. Basic analytics

## Phase 2

Add:

- Clips
- Chat replay
- Better discovery
- Notifications
- Creator analytics
- Communities
- Raids
- Scheduling
- Better moderation

## Phase 3

Add:

- Subscriptions
- Donations
- Wallet
- Payouts
- Ads
- Creator monetization
- Advanced analytics

## Phase 4

Add:

- AI clips
- AI summaries
- AI chapters
- Recommendation engine
- Advanced personalization
- Co-streaming
- Watch parties
- Advanced creator tools

---

# 43. Important Engineering Rule

Do not implement features just because Twitch/Kick has them.

For every feature, ask:

- What user problem does this solve?
- Does it improve creator growth?
- Does it improve viewer retention?
- Does it improve discovery?
- Does it improve monetization?
- Does it improve community?
- Does it justify its infrastructure complexity?

SpawniX should have its own identity.

---

# 44. Brand Identity

Product name:

**SpawniX**

Brand direction:
- Gaming/creator oriented
- Modern
- Premium
- Bold
- Minimal
- Community-driven

Visual foundation:
**Black + White + Neutral Gray + Dark Muted Peach Accent**

The brand should not look like a generic Twitch clone.

---

# 45. AI Assistant / Coding Instructions

When working on this project:

1. Understand the existing architecture before making major changes.
2. Do not rewrite working systems unnecessarily.
3. Explain major architectural decisions.
4. Prefer scalable patterns.
5. Keep code modular.
6. Use TypeScript strictly.
7. Avoid `any` unless absolutely necessary.
8. Validate all external input.
9. Never expose secrets.
10. Use proper error handling.
11. Consider concurrency and race conditions.
12. Consider rate limits and abuse.
13. Consider database indexes and query performance.
14. Consider caching where appropriate.
15. Consider horizontal scaling.
16. Use background jobs for expensive operations.
17. Keep real-time systems separate from normal request/response APIs where appropriate.
18. Do not over-engineer prematurely.
19. Maintain the SpawniX visual language.
20. Use shadcn/ui as the primary UI foundation.
21. Use additional UI libraries only when they provide meaningful value.
22. Do not introduce inconsistent styling.
23. Preserve accessibility.
24. Treat OBS/RTMP streaming as a core platform capability.
25. Treat stream keys as secrets.
26. Use Pub/Sub/event-driven patterns where they improve scalability.
27. Prefer PostgreSQL for transactional data.
28. Prefer Redis for caching, ephemeral state, and real-time coordination where appropriate.
29. Keep media/video infrastructure independent from the normal API layer.
30. Build with a path toward horizontal scaling.

---

# 46. Definition of Done

A feature is not considered complete merely because it works in a happy-path demo.

Before considering a feature complete, check:

- Authentication/authorization
- Validation
- Error handling
- Loading states
- Empty states
- Mobile responsiveness
- Accessibility
- Security
- Rate limiting where applicable
- Database constraints
- Indexes
- Concurrency
- Logging
- Monitoring
- Performance
- Failure scenarios
- Scalability
- UI consistency
- Tests where appropriate

---

# 47. North Star

SpawniX should ultimately become a platform where:

**Creators can go live instantly, build communities, grow their audience, turn streams into content, and monetize their audience — while viewers have a fast, personalized and engaging place to discover live creators.**

Core loop:

Creator goes live
↓
Viewers discover stream
↓
Viewers watch + chat
↓
Community forms
↓
Interesting moments become clips
↓
Clips bring new viewers
↓
Viewers follow/subscribe
↓
Creator grows
↓
Creator streams more

This loop should guide product and engineering decisions.






