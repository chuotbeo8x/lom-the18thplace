# LOM System Architecture

## 1. Product identity

LOM is the operational management system for The 18th Place. It manages real-world operations across one or more Locations under an Organization.

It is not designed around hotel-industry abstractions first. The product model is intentionally broader: Locations contain operational resources, people and business episodes.

## 2. Core hierarchy

```text
Organization
  └── Location
      ├── Space
      ├── Asset
      ├── Inventory
      ├── People / Access
      ├── Maintenance
      ├── Task
      ├── Activity
      └── Booking
          └── Booking-originated operations
```

### Organization

Top-level ownership boundary. Contains memberships and one or more Locations.

### Location

Primary data, management and authorization boundary.

A Location owns or scopes operational resources such as Spaces, Assets, Tasks, Maintenance, stock locations and Bookings.

### Booking

Primary operational/business episode for guest or reservation-driven work.

A Booking may generate operational work, but Booking is **not** the root of the whole data model.

Examples of valid standalone operations with no `booking_id`:

- preventive maintenance;
- internal inspection;
- stocktake;
- facility task;
- asset repair;
- internal operational block.

## 3. Data ownership principles

1. Every operational entity must be traceable to an Organization and usually a Location.
2. Cross-Location references are invalid unless explicitly modeled.
3. Booking-originated records may carry `booking_id` in addition to Location scope.
4. Authorization derives from Organization membership + Location assignment/role.
5. Browser state is never authoritative for canonical financial, booking, stock or lifecycle integrity.

## 4. Spaces and reservations

Space occupancy/conflict is modeled through canonical Postgres reservation rows, not application locks.

`space_reservations` contains interval reservations with a `reservation_kind`, including booking, maintenance and internal block use cases.

Canonical collision protection is a Postgres exclusion constraint over:

- `space_id` equality;
- overlapping `tstzrange` intervals;
- active reservations only.

This replaces the historical Firestore `SpaceLock` model completely.

## 5. Booking lifecycle

Canonical Booking states:

```text
draft
inquiry
pending
confirmed
checked_in
checked_out
cancelled
no_show
```

Allowed transitions are enforced in trusted database lifecycle logic. The browser must not bypass them with direct table updates.

Important operational effects include:

- blocking reservation activation for pending/confirmed/checked_in;
- release on checked_out/cancelled/no_show as defined by database logic;
- check-in occupancy updates;
- checkout vacancy + dirty housekeeping state;
- operational task generation for arrival/checkout lifecycle.

## 6. Task model

Tasks may refer to:

- a Location;
- optional Space;
- optional Booking;
- optional Asset;
- optional Maintenance issue.

Cross-reference validation must keep these references within the same Location/Organization boundary.

Task creation, core update, checklist mutation and completion are canonical trusted operations. Completion is a dedicated lifecycle action and must not be simulated through a generic direct Task update.

## 7. Maintenance model

Maintenance issues may target a Location, Space and/or Asset.

Critical Space maintenance can create a canonical maintenance reservation and change Space operational state. Resolution reverses the reservation/state where appropriate.

This is a database lifecycle, not a UI convention.

## 8. Inventory model

Inventory is composed from:

- `inventory_categories`;
- `inventory_items`;
- `stock_locations`;
- `location_inventory_settings`;
- `stock_balances`;
- `stock_movements`.

Stock balance mutation is not generic CRUD. Canonical movement goes through trusted `record_stock_movement` logic so balance and movement history stay atomic.

Pure frontend/domain calculations such as low-stock summaries are allowed, but they do not mutate canonical stock state.

## 9. People and access

A Person is an operational profile. Authentication identity and authorization membership are separate concerns.

Authorization comes from Organization membership and Location assignment/roles/capabilities. Do not assume that arbitrary Person records are authenticated users.

Client capability checks improve UX, but RLS and trusted database functions remain authoritative.

## 10. Activity / audit

Activity is intended to explain operational state changes.

When a trusted lifecycle RPC already creates canonical activity rows, frontend code must not write the same activity again. Duplicate audit trails are considered defects.

## 11. Realtime model

Supabase Realtime is used to observe canonical tables. The current frontend intentionally uses a simple debounced full-bootstrap refresh after relevant changes.

This can be optimized later only if a concrete performance problem is demonstrated. Do not prematurely introduce parallel local caches or client-owned projections that become a second source of truth.

## 12. Architectural anti-patterns

Do not introduce:

- Firebase fallback;
- second persistence store;
- client-side locking as canonical concurrency control;
- direct canonical stock balance writes;
- direct Booking lifecycle updates;
- direct Task completion writes;
- direct Maintenance lifecycle writes;
- authorization based only on UI state;
- duplicated activity logging;
- cross-Location references without an explicit supported model.
