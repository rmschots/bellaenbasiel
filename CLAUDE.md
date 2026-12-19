# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Angular 22 single-page website for the Bella & Basiel B&B (served at bellaenbasiel.be). It is a public one-pager plus a lazy-loaded `/admin` area, backed by Firebase. Content (calendar availability, guestbook reviews, gallery) is stored in Firestore and synced from booking.com by scheduled Cloud Functions.

## Commands

Frontend (run from repo root):
- `npm start` — dev server at localhost:4200 (uses the `development` configuration)
- `npm run build` — production build (default configuration) into `dist/bellaenbasiel`
- `npm run watch` — incremental development build
- No unit-test runner is configured: the Angular schematics set `skipTests: true`, no `.spec` files exist, and the unused Karma/Jasmine setup was removed.
- `npm run deploy` — production build + `firebase deploy --only hosting` (uses the pinned `firebase-tools` devDependency). Do **not** use `ng deploy`: the `@angular/fire:deploy` builder crashes on load (broken `import.meta.url` shim in its CJS bundle).

Cloud Functions (run from `functions/`):
- `npm run build` — compile TypeScript (`tsc`) into `lib/`
- `npm run lint` — ESLint (`eslint-config-google`)
- `npm run serve` — build + run Firebase emulator (`firebase emulators:start --only functions`)
- `npm run deploy` — `firebase deploy --only functions`
- `npm run logs` — tail deployed function logs

Functions target Node 22; the frontend toolchain is Angular CLI 22 / TypeScript 6.0 (Angular 22 and typescript-eslint both cap TypeScript below 6.1, so TypeScript 7 is not an option yet; ESLint 10 is blocked by `eslint-plugin-import`, which supports ESLint ≤9). The app is still NgModule-based (not standalone) and uses the `@angular-devkit/build-angular:browser` (webpack) builder. Layout uses `@ngbracket/ngx-layout` (the maintained fork of the deprecated `@angular/flex-layout`), so `fxLayout`/`fxFlex` directives and `MediaObserver` remain available.

## Architecture

### Module structure
Classic NgModule-based app (not standalone components). `AppModule` declares the public one-pager components and provides the Firebase app + Firestore. `/admin` is a lazy-loaded `AdminModule` (`app-routing.module.ts`) that provides Firebase Auth and imports the Material modules and `ngx-layout` directives it uses. `SharedModule` (`SectionComponent`, `SectionTitleComponent`, `BnbDatePipe`, lazy-load directive, Transloco) is imported by both.

**Bundle size**: the public one-pager uses no Material, forms or `ngx-layout`. Keep admin-only dependencies in `AdminModule`, not `SharedModule`, or they land in the initial bundle (Material modules list their standalone components in their injector imports, so importing a module pulls in all its components even if unused). The `initial` budget in `angular.json` is set just above the current size to catch such regressions.

### Firebase data flow — single `data` collection
All site content lives in one Firestore collection named `data`, with one document per concern:
- `calendar` — availability for room 1
- `calendar2` — availability for rooms 2 & 3
- `guestbook` — **legacy** V1 guestbook (`FirebaseGuestbook`)
- `guestbookV2` — **active** guestbook; merged Airbnb + booking.com reviews (`GuestbookEntry[]`)
- `gallery` — picture gallery

`FirebaseService` (`src/app/shared/services/firebase.service.ts`) is the hub: it calls `onSnapshot` on the whole `data` collection once (via `init()`, triggered from `OnepagerComponent`/`AdminComponent` `ngOnInit`) and demultiplexes document changes into per-document `ReplaySubject`s (`calendarData$`, `guestbookDataV2$`, `galleryData$`, etc.). Components subscribe to these observables; they do not query Firestore directly.

### Cloud Functions — booking.com sync
`functions/src/index.ts` defines scheduled functions (all in region `europe-west1`):
- `refreshBookingCalendarRoom1` / `refreshBookingCalendarRoom23` — hourly; fetch booking.com iCal exports, parse them with `ical.js` (`parseCalendar` also fills single-day gaps between bookings as unavailable), and write to `data/calendar` / `data/calendar2`.
- `syncReviews` — daily at midnight; fetches reviews from the booking.com mobile API, maps them to `GuestbookEntry`, and appends new ones to `data/guestbookV2` (dedupes by `source == 'BOOKING'` + `id`).

The functions run as the dedicated `sync-functions@bellaenbasiel.iam.gserviceaccount.com` service account (set in `setGlobalOptions`), which only has `roles/datastore.user`. If a function needs another Google API, grant that SA the specific role rather than falling back to the default compute SA (project Editor).

### One-pager scroll/navigation
`OnepagerComponent` composes sections (welcome, room, pictures, activities, guestbook, contact). Each section wraps itself in `<app-section>`; `SectionComponent` reports its scroll offset to `SectionService`, which tracks the currently-visible section for nav highlighting and drives smooth scrolling via `ngx-page-scroll-core`. The scroll container is set in `AppComponent.ngOnInit`.

### i18n
Uses **Transloco** (`@jsverse/transloco`) — the README's mention of ngx-translate is outdated. Three languages (`en`, `nl`, `fr`) with JSON catalogs in `src/assets/i18n/`. `TranslationService` resolves the active language (localStorage → browser → `en`) and persists it. When editing copy, keep all three locale files in sync.

### Admin
`/admin` requires Google sign-in (Firebase Auth, `signInWithPopup` in `AdminComponent`). It only exposes the guestbook manager — the former picture manager was deleted entirely; only some commented-out gallery methods remain in `FirebaseService`.

### Theming — Material 3
`src/theme.scss` defines a single light M3 theme via `mat.define-theme`, using palettes generated from the brand seed colours into `src/_theme-colors.scss` (`ng generate @angular/material:theme-color`). The deprecated M2 `color="primary|accent|warn"` inputs are **not used**; instead apply the custom classes from `theme.scss` (`button-primary`/`button-tertiary`/`button-error`, `icon-primary`/`icon-tertiary`, `chip-tertiary`), which are built on the `mat.*-overrides` design-token API. M3 maps accent → tertiary and warn → error.

## Conventions & gotchas

- **Named Firestore database**: both frontend (`getFirestore('firestore-eu')`) and functions (`getFirestore('firestore-eu')`) use the named database `firestore-eu`, *not* the default. Its security rules are in `firestore.rules` (public read of `data`, no client writes — the functions write via the Admin SDK); deploy them with `npx firebase deploy --only firestore:rules`. If the admin ever needs to write again, restrict writes to the owner's UID, never just `request.auth != null` (anyone can sign in with Google). The frontend no longer provides Firebase Storage or Functions (nothing used them); if re-added, Storage uses the explicit bucket `gs://bellaenbasiel`.
- **Change detection**: components use `ChangeDetectionStrategy.OnPush` with RxJS observables in templates. Manage subscriptions with `@UntilDestroy()` + `untilDestroyed(this)` (from `@ngneat/until-destroy`), the established pattern here.
- **Hardcoded content**: room prices and image lists live in code (`RoomComponent.roomConfig1/2/3`), not Firestore. Translation keys for room copy are in the i18n files.
- **Environment files**: `environment.ts` is the production config; dev builds replace it with `environment.development.ts` (configured in `angular.json`). The Firebase web config (apiKey etc.) is intentionally public client config.
- **Guestbook versioning**: prefer `guestbookV2` / `GuestbookEntry` for new work; the V1 `FirebaseGuestbook` shape (Airbnb-scraped, snake_case fields) is legacy.
- **lodash-es**: import from `lodash-es` (tree-shakable), not `lodash`.
- **Content-Security-Policy** is set in `firebase.json` (with the other security headers; Firebase's reserved `/__/` URLs are excluded). Scripts are limited to `'self'`, Google Maps and `apis.google.com` (Google sign-in popup) — no inline scripts. When adding a third-party script, font, image host, API or iframe, extend the matching directive or it will be blocked in production (`ng serve` doesn't send the header). Critical-CSS inlining is disabled in the production build (`optimization.styles.inlineCritical: false`) because it injects an inline `<script>` the CSP would block, leaving the stylesheet stuck on `media="print"`.
- **npm `overrides`** in both `package.json` files pin patched versions of vulnerable transitive dependencies (Dependabot alerts) that Angular CLI / firebase-tools pin exactly. Some are scoped by version (`minimatch@>=7.0.0`, `http-proxy-middleware@4`) so older majors with incompatible APIs are left alone. `@angular/fire` → `firebase-tools: $firebase-tools` satisfies its optional peer range (still `^14 || ^15` in @angular/fire 22) with our firebase-tools 16; it only needs firebase-tools for the unused `ng deploy` builder. Re-check them when upgrading Angular or firebase-tools; drop any the upstream packages have caught up with.
