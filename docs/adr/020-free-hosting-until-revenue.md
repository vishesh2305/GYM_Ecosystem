# 020. Free hosting until gyms pay

- Status: accepted
- Date: 2026-12-06

## Context

The AWS setup of ADR 019 bills by the hour (load balancer, firewall, NAT gateway, Fargate, Valkey) and needs
a card. There is no budget and no card yet, and no gym pays yet. Text messages in India need DLT registration
(a fee per operator) and a fee per message. Members found their gym in the app only through a verified phone.

## Decision

Run staging and the first pilot gyms on free plans (`infra/render/README.md`):

- **One Render Free web service** (`render.yaml`, `apps/api/Dockerfile.render`) runs `all-in-one.ts`: database
  migrations, then the API and the worker in one process, with Valkey in the same container. One process,
  because the free plan has no background workers and 750 hours a month cover one always-on service. An
  outside ping every 5 minutes keeps it from sleeping.
- **Redis is not durable there.** At start-up the process restores sign-outs still inside the access-token
  lifetime and relays the last day's events again (`republishRecent`; handlers that ran are skipped through
  `handled_events`). A hosted Redis was rejected: the free one (500,000 commands a month) is smaller than the
  worker's polling.
- **Text messages can be off** (`SMS_PROVIDER=off`, allowed in production): SMS codes and SMS staff invites are
  refused with a message pointing to email or Google; test numbers still work. The member directory links
  member records by verified email as well as verified phone (migration 0074).
- **The database in Mumbai** (Supabase), so stored personal data stays in India (ADR 019). Render has no
  India region: the API runs in Singapore, about 30 ms away, and its Redis holds short-lived data there.

## Consequences

- Costs nothing, but: about 0.1 CPU and 512 MB, a restart now and then (about 25 seconds), 5 GB of traffic a
  month, 500 MB of data, no Supabase backups. Fit for staging and a few pilot gyms, not for 30.
- Personal data passes through Singapore (the API and its Redis), though it is stored in Mumbai. Check with
  a lawyer before real members' data goes there; move to ADR 019's Mumbai setup when revenue allows.
- AWS (ADR 019) stays the target; nothing there changed. `Dockerfile` and `Dockerfile.render` share their
  build steps and must change together.
