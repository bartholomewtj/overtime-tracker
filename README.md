# Clinical Overtime Tracker

A prototype for tracking nursing overtime requests, rolling fatigue hours and two-level sign-off. Client-side only — open it in a browser; it saves to `localStorage`.

**This is a specification carrier, not a system.** No server, no sign-in, no audit integrity. It exists to settle the workflow, the data model and the safety rules before a real build.

This public repo is the run-kit: the five product files, tests, and this README. Staff names and overtime notes are synthetic.

## Run it

Open `index.html` in a browser, or the [live demo](https://bartholomewtj.github.io/overtime-tracker/). **Reset seed data** in the header clears `localStorage` and reloads the seed.

The seed is a fake mental-health triage unit: 10 staff, 45 requests, 6 leave records. Dates are offsets from today so the rolling window stays meaningful.

## Tests

```
node --test
```

Node 18 or newer. Nothing to install. 78 tests against `rules.js` and `seedData.js`.

## Files

| File | Purpose |
|---|---|
| `index.html` | Screens |
| `rules.js` | Hours, overlaps, rolling window, who may act |
| `app.js` | Rendering and events |
| `seedData.js` | Fake directory, profiles, requests, leave, audit |
| `rules.test.js` | Tests |

## Data model

Requests store `staffId` only. Sign-offs, comments and audit store user ids. Hours are computed on read, never stored.

| Entity | Fields |
|---|---|
| `overtime_request` | `id`, `createdAt`, `staffId`, `requestKind`, `date`, `shiftType`, `startTime`, `endTime`, `normalStartTime`, `normalEndTime`, `reasonCode`, `note`, `fatigueAllowanceFlag`, `status`, `approvedById`, `approvedAt`, `approvedById2`, `approvedAt2`, `tlOverride` |
| `request_comment` | `id`, `requestId`, `actorId`, `at`, `text` |
| `audit_event` | `id`, `timestamp`, `actorId`, `entity`, `entityId`, `action`, `fromStatus`, `toStatus`, `reason`, `detail` |
| `leave` | `id`, `staffId`, `leaveDate`, `leaveType` |
| `profile` | `staffId`, `stream`, `employment`, `fte` |

`requestKind` (`LATE_FINISH`, `EARLY_START`, `EXTRA_SHIFT`) is stored so extra-shift hours still split at 76/38. The form does not ask for it.

## Who may act

Access is `levels` on the picker user (`[]` / `[0]` / `[0, 1]`), not directory role. CCC / in-charge or a team leader can give the first sign-off; only a team leader the second. A team leader may give both — recorded as a TL override.

| Action | Staff (own requests) | CCC / in-charge | Team leader |
|---|---|---|---|
| Sign 1st | — | `PENDING_APPROVAL` | `PENDING_APPROVAL` |
| Sign 2nd | — | — | `PARTIALLY_APPROVED` |
| Return / reject | — | — | `PENDING_APPROVAL`, `PARTIALLY_APPROVED` |
| Cancel | own `DRAFT`, `PENDING_APPROVAL` | live statuses | same as CCC |
| Confirm worked | — | `APPROVED` dated today or earlier | same as CCC |
| Edit | own `DRAFT` | `DRAFT` | `DRAFT` |

Cancel of a future shift becomes `CANCELLED`; today or earlier becomes `NOT_WORKED`.

## Status

| From | Action | To |
|---|---|---|
| *(new)* | Create as staff / CCC / TL | `PENDING_APPROVAL` / `PARTIALLY_APPROVED` / `APPROVED` |
| `DRAFT` | Resubmit | `PENDING_APPROVAL` |
| `PENDING_APPROVAL` | 1st sign-off | `PARTIALLY_APPROVED` |
| `PARTIALLY_APPROVED` | 2nd sign-off | `APPROVED` |
| awaiting | Return / reject | `DRAFT` / `REJECTED` |
| live | Cancel | `CANCELLED` or `NOT_WORKED` |
| `APPROVED` dated today or earlier | Confirm worked | `WORKED` |

`WORKED`, `NOT_WORKED`, `CANCELLED` and `REJECTED` are end states.

Pay-overtime (not ordinary extra-shift hours) is summed in a 14-day rolling window. Extra shifts are ordinary until 76 hours (permanent) or 38 hours (casual), then overtime. Late finishes and early starts are overtime from the first hour. The 16-hour fatigue cap and the 16-hour single-shift cap warn; they do not block.

## Known limitations

These are deliberate.

- **No roster feed.** Rest and clash checks see overtime requests only.
- **Manual leave.** If leave is not entered, the sick-leave warning fails silently.
- **No real sign-in.** *Signed in as* is a picker anyone can change.
- **No audit integrity.** Records live in browser storage on one device. Reset clears them. The Audit screen shows the workflow an audit trail needs. It is not evidence.
