# Frontend Runtime — Supabase-only

## 1. Runtime stack

Frontend:

- React 19
- Vite 6
- TypeScript
- Tailwind
- Supabase JS client

The application is **not** Next.js and should not be migrated to Next.js as part of hardening.

## 2. Environment

Local/browser runtime expects:

```env
VITE_SUPABASE_URL="https://nuqvsubteppsopuubgza.supabase.co"
VITE_SUPABASE_PUBLISHABLE_KEY="..."
```

Only publishable/browser-safe Supabase keys belong in Vite env.

Never expose service-role or secret keys to the frontend.

There is no `VITE_DATA_BACKEND`. The app does not support Firebase fallback.

## 3. App entrypoint

`src/App.tsx` always wraps the UI in `SupabaseAppProvider`.

Expected shape:

```tsx
<SupabaseAppProvider>
  <MainRouter />
</SupabaseAppProvider>
```

Do not reintroduce lazy-loaded Firebase providers, backend selectors or migration toggles.

## 4. Shared App context

`src/context/AppContextRuntime.tsx` defines the runtime contract consumed by existing UI.

`src/context/AppContext.tsx` is a small re-export surface.

This separation exists to keep UI/domain contracts clean, not to support multiple backends.

If the contract changes, update UI and provider coherently. Do not add no-op legacy actions to make old code compile.

Historical actions intentionally removed include:

- persona switching;
- reset-to-demo-data.

## 5. Supabase client

`src/lib/supabase.ts` creates the browser Supabase client and provides configuration guards.

Session behavior is browser-oriented:

- session persistence enabled;
- auto token refresh enabled;
- auth redirect/session detection enabled.

The client should remain browser-safe.

## 6. Authentication and access gate

`SupabaseAppProvider` owns the runtime access gate.

Possible bootstrap states:

- `signed_out`
- `needs_organization`
- `no_access`
- `ready`
- local provider state `loading` / `error`

Business UI must not render with demo state while access is unresolved.

### signed_out

Shows real Supabase email/password authentication.

### needs_organization

Allowed only when trusted database logic says the first Organization can be bootstrapped.

### no_access

User is authenticated but lacks valid membership/access.

### ready

Loads canonical operational snapshot and renders the product UI.

## 7. Bootstrap flow

`src/services/supabaseBootstrapService.ts` is responsible for initial authenticated data loading.

High-level flow:

1. resolve Supabase session;
2. claim pending membership invitation through trusted RPC;
3. load active Organization membership;
4. if no membership, ask trusted bootstrap-availability logic whether first Organization creation is allowed;
5. load membership Location assignments;
6. load Organization and current Person;
7. load accessible People + memberships;
8. load Locations, Spaces, Bookings and operational data;
9. return one coherent `ready` snapshot.

Do not replace this with demo seed hydration or local-storage authoritative state.

## 8. Repository/service boundaries

### Booking

`SupabaseBookingRepository` reads Bookings and routes canonical lifecycle writes through trusted RPCs.

### Location / Space

Dedicated Supabase readers/actions handle normal RLS-controlled CRUD where that CRUD is legitimately canonical.

### Tasks / Maintenance / Inventory

Services route lifecycle-sensitive operations through trusted RPCs.

Do not flatten all services into direct `supabase.from(...).update(...)` calls just because that appears simpler.

## 9. Realtime behavior

`SupabaseAppProvider` subscribes to operational tables and debounces a full `refresh()` after changes.

Current design intentionally prioritizes correctness and one canonical snapshot over fine-grained client cache complexity.

Audit for:

- duplicate subscriptions;
- channel cleanup failure;
- auth transition leakage;
- refresh loops;
- excessive repeated reads.

Do not optimize merely on aesthetic grounds. Change the model only when a measurable issue is reproduced.

## 10. Auth revocation and stale state

When auth or membership state changes, refresh must be able to transition from `ready` to `no_access`/`signed_out` and clear prior canonical data.

Stale data from a previously authorized Organization/Location must not remain visible after access is lost.

## 11. Current user

`currentUser` is derived from the authenticated membership-linked Person when available, with a controlled fallback representation when necessary.

The runtime no longer supports selecting arbitrary People as the current user.

UI must not treat `people[]` as a persona switch list.

## 12. UI philosophy

The existing UI is a retained product asset.

During post-migration hardening:

- fix broken UI behaviors caused by real backend/runtime changes;
- do not redesign navigation;
- do not replace component structure wholesale;
- do not add migration banners or backend selectors;
- preserve domain terminology.

## 13. Activity logging

Frontend may call generic activity logging for operations whose trusted DB path does not already emit the canonical activity.

For trusted lifecycle RPCs that already log, frontend must not duplicate entries.

Task create/update is an example where duplicate client logging was intentionally removed.

Audit other lifecycle paths for the same mistake before adding new logs.

## 14. Booking status vs payment status

`updateBookingStatus` is a lifecycle operation. Do not silently couple payment-state mutation into it unless current UI semantics and trusted database design explicitly require that behavior.

If a payment-status issue is reproduced, trace call sites and define a trusted canonical mutation rather than smuggling payment changes through unrelated status logic.

## 15. Local execution gate

The historical `bun.lock` was removed because it represented the Firebase-era dependency graph and did not contain the correct Supabase dependency state.

The post-merge audit regenerated and committed a real `bun.lock` for the Supabase dependency graph. Use the repository's Bun workflow:

```bash
bun install
bun run lint
bun test
bun run build
```

Do not claim build/test green until these commands actually execute successfully against the final branch/head.
