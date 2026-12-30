# PaperTrail

A local order desk and customer tracker built with TypeScript, React, Express, Zod and SQLite.

## Run after cloning

Use Node.js 22.19 or later with npm. From the repository root run these three commands.

```sh
npm ci
npm test
npm start
```

The last command type-checks, bundles the browser app and starts both servers. Node 22 may print an experimental SQLite warning. Stop with Ctrl+C and restart after editing.

- [Operations](http://127.0.0.1:3100/) opens with 12 orders, 11 open, four late, four at risk and two on hold. Select a reference to make a change. Enter a name for attribution.
- [Customer portal](http://127.0.0.1:3101/) accepts PT-1003 and mei.tanaka@example.com. Try a different email to see the mismatch response.
- The first start imports orders.json into papertrail.sqlite. Subsequent starts ignore existing references, preserving changes. For a fresh demo, stop the server and rename the database file. Tests use an isolated in-memory database.

## Decisions and edge cases

- Change TODAY in rules.ts to move the business calendar. Dates use UTC calendar arithmetic. Saturday receipts start counting Monday. Public holidays count when they fall on weekdays. The due day itself is at risk, and delivered orders are complete regardless of dates.
- A hold keeps the original deadline. Resumption starts a new stage stay on the simulated date. PT-1009 has no imported reason, so staff see a warning and can resume it. New holds require a nonblank reason.
- The reference identifies an order. PT-1007 and PT-1008 might be duplicates, but merging them might lose a real application. Both remain visible. Email matching trims spaces and ignores case.
- History begins at import without reconstructing unknown events. Stage dates use TODAY. Audit timestamps use the actual UTC clock and display in browser local time so changes can be distinguished even on a frozen business date.
- The API accepts actions and a version. It computes destinations, checks for stale updates and saves the change and audit event in one transaction. The customer server exposes only the status lookup. Its response contains reference, service and stage. A failed match never identifies which input was wrong.

## Which ten at 9 am?

Morning 10 ranks open orders by the earlier of the service deadline and the customer’s needed-by date. That protects both the service promise and a customer’s earlier appointment. Ties favor the longest wait in the current stage, then reference for a stable order. The list shows the deciding date and its source. Filters narrow those ten. They never pull lower-ranked work into the selection.

PT-1011 moves up because the customer needs the document on 14 January, eight days before its target. Holds stay eligible because a call could unblock them. This can go wrong if an external agency has already confirmed a long wait. The same blocked order could consume a slot every morning. I’d ask which holds staff can resolve, whether a follow-up uses a slot, and how often the team wants to revisit waiting cases.

## Learning

The API uses Zod in api.ts. TypeScript alone cannot validate JSON received at runtime. The strict change schema rejects an extra stage field. The lookup schema normalizes strings before the database query. A subtle distinction is that a string containing only spaces passes a length check unless trimmed first. The API tests exercise malformed input directly.

**Applicant reflection to complete before sharing** — Identify which tool was genuinely new, how you tried it, and what initially confused you.

## AI use and checks

OpenAI Codex generated the implementation, tests, documentation and captioned demo from the supplied brief. It ran the build, API and rule tests, then exercised the screens in Chrome. The first implementation read sessionStorage when opening an order. A restricted browser context made that fail and blanked the screen. The revised drawer remembers the last operator in memory until refresh.

**Personal verification to add** — Record the workflow you checked yourself and the result.

## Limits and next steps

This is a localhost exercise. Anyone with access to the staff port can act as staff. Before hosting, add staff authentication and authorization, restrict access to that server, rate-limit customer lookups and add stronger customer verification. Next product experiment: let staff set a follow-up date for holds and compare the daily picks with the lead’s choices.

**Time** — Approximately ten minutes of automated implementation and verification. Add your own hands-on review and recording time before submitting.
