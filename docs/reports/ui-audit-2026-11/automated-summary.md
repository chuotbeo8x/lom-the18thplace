# UI audit — automated results

Screens: 354

## axe-core (WCAG 2.2 AA)

| Rule | Impact | Screens | Nodes | Help |
|---|---|---|---|---|
| `select-name` | critical | 129 | 291 | Select element must have an accessible name |
| `button-name` | critical | 114 | 114 | Buttons must have discernible text |
| `label` | critical | 6 | 12 | Form elements must have labels |
| `color-contrast` | serious | 342 | 10020 | Elements must meet minimum color contrast ratio thresholds |
| `scrollable-region-focusable` | serious | 34 | 34 | Scrollable region must have keyboard access |

### Examples
- `label`: phone/gate-signed_out: input[type="email"]; phone/gate-password_change_required: input:nth-child(4); tablet/gate-signed_out: input[type="email"]; tablet/gate-password_change_required: input:nth-child(4)
- `button-name`: phone/owner-today: .group; phone/owner-locations: .gap-2\.5.text-left.group; phone/owner-calendar: .group; phone/owner-bookings: .group
- `color-contrast`: phone/owner-today: div:nth-child(1) > .space-y-2 > .bg-slate-50\/50.min-\[430px\]\:items-center.items-stretch:nth-child(1) > .flex-1.min-w-0 > .mt-0\.5.text-\[11px\]; phone/owner-locations: .gap-x-4 > .break-words:nth-child(1); phone/owner-calendar: .hover\:bg-slate-50\/50:nth-child(1) > .left-0.z-10.sm\:px-4 > .mt-0\.5.text-slate-400.break-words; phone/owner-bookings: .hover\:bg-slate-50\/80:nth-child(1) > .max-w-56 > .text-slate-400.text-\[11px\].break-words
- `scrollable-region-focusable`: phone/owner-today: .max-h-\[380px\]; phone/location_manager-today: .max-h-\[380px\]; phone/reception-today: .max-h-\[380px\]; phone/reception-locations: .max-h-\[380px\]
- `select-name`: phone/owner-locations: select; phone/owner-bookings: select:nth-child(1); phone/owner-tasks: .outline-hidden.focus\:ring-2.px-3:nth-child(1); phone/owner-maintenance: select:nth-child(1)

## Touch targets (phone/tablet)

| Screen | <24px (AA fail) | <44px | Interactive | Samples |
|---|---|---|---|---|
| phone/owner-today | 17 | 23 | 44 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| phone/owner-tasks | 31 | 46 | 56 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| phone/owner-l1-loc_tasks | 24 | 36 | 45 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| phone/location_manager-today | 14 | 20 | 40 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| phone/location_manager-tasks | 24 | 36 | 45 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| phone/location_manager-l1-loc_tasks | 24 | 36 | 45 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| phone/reception-today | 14 | 20 | 40 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| phone/reception-locations | 14 | 20 | 40 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| phone/reception-tasks | 24 | 29 | 34 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| phone/reception-assets | 14 | 20 | 40 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| phone/reception-activity | 14 | 20 | 40 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| phone/reception-l1-loc_tasks | 24 | 29 | 34 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| phone/housekeeping-tasks | 24 | 32 | 36 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| phone/housekeeping-l1-loc_tasks | 24 | 32 | 36 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| phone/maintenance-tasks | 31 | 36 | 40 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| phone/maintenance-l1-loc_tasks | 24 | 29 | 33 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| tablet/owner-today | 17 | 34 | 54 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| tablet/owner-tasks | 31 | 57 | 66 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| tablet/owner-l1-loc_tasks | 24 | 46 | 54 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| tablet/location_manager-today | 14 | 31 | 50 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| tablet/location_manager-tasks | 24 | 47 | 55 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| tablet/location_manager-l1-loc_tasks | 24 | 46 | 54 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| tablet/reception-today | 14 | 28 | 47 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| tablet/reception-locations | 14 | 28 | 47 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| tablet/reception-tasks | 24 | 37 | 41 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| tablet/reception-assets | 14 | 28 | 47 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| tablet/reception-activity | 14 | 28 | 47 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| tablet/reception-l1-loc_tasks | 24 | 37 | 41 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| tablet/housekeeping-tasks | 24 | 39 | 42 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| tablet/housekeeping-l1-loc_tasks | 24 | 39 | 42 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| tablet/maintenance-tasks | 31 | 44 | 47 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |
| tablet/maintenance-l1-loc_tasks | 24 | 37 | 40 | input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 ""; input 16x16 "" |

## Horizontal overflow


## Runtime errors

