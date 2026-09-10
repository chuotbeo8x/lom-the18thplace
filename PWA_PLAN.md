# The 18th Place — PWA plan

## Product intent

Make the operations system installable on staff phones/tablets and resilient to short connectivity loss without creating a second source of truth or allowing offline mutations to bypass Supabase authorization, RLS, trusted RPCs, booking concurrency, inventory invariants, or canonical refresh behavior.

## Phase 1 — Installable shell and branding (implemented in this branch)

- Use the supplied The 18th Place logo as the canonical web/PWA brand asset.
- Add Web App Manifest with standalone display, Vietnamese language, theme/background colors, app name and icon.
- Add favicon/PWA metadata and viewport-fit support.
- Register a first-party service worker with a deliberately conservative cache policy.
- Cache only the same-origin application shell/static assets.
- Do not cache Supabase API/auth/realtime traffic.
- Use network-first navigation with a branded offline fallback.
- Preserve all existing Supabase session, RLS, Realtime and mutation behavior.

## Phase 2 — Platform-grade icon set and install UX

- Produce raster icons from the canonical SVG for 180x180, 192x192 and 512x512.
- Produce a maskable 512x512 icon with safe padding for Android launchers.
- Add Apple touch icon metadata.
- Verify Android Chrome, iOS Add to Home Screen and desktop Chromium installation.
- Add an install affordance only if browser support and UX evidence justify it; do not force prompts.

## Phase 3 — Runtime resilience

- Cache immutable Vite build assets using hashed filenames.
- Keep navigation/network behavior fail-safe and easy to invalidate on release.
- Add explicit online/offline status feedback for staff.
- Ensure stale shell assets never make authorization state appear authoritative.

## Phase 4 — Read-only offline experience (optional, separate audit)

Only consider this after product/security review. If implemented, persist a narrowly defined, encrypted-or-low-sensitivity read-only snapshot suitable for operations continuity. Never treat it as canonical and clearly mark stale timestamps.

Do not queue financial, booking, inventory, membership, access-control, maintenance-completion or other invariant-bearing mutations while offline unless a dedicated conflict/concurrency design is approved and validated end-to-end.

## Acceptance criteria

1. App is installable from supported Chromium browsers.
2. Installed app launches standalone and uses The 18th Place branding.
3. A previously opened app can render an offline shell/fallback during network loss.
4. Supabase Auth/PostgREST/Realtime requests are never served from the service-worker cache.
5. Reconnecting restores normal canonical refresh/realtime behavior without a second local source of truth.
6. Existing routing, location scope, permissions, mutations and tests remain unchanged.
