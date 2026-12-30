# LekkaChara

> **Your daily lekkha, made effortless.**  
> A minimalist, colourful, cloud-synced personal expense, budget, analytics, and trip/split tracker built as an installable PWA for **Android, iOS, and Windows**.

- **Live App**: [https://d-utkarsha.github.io/LekkaChara/](https://d-utkarsha.github.io/LekkaChara/)
- **Repository**: [https://github.com/d-utkarsha/LekkaChara](https://github.com/d-utkarsha/LekkaChara)

---

## Features

### 1. Daily Expenses (`Expenses`)
- **Quick Entry & Smart BHIM / UPI Paste**: Log expenses with realistic category icons, `Daily` vs `Extra` toggle, payment mode (`BHIM UPI`, `UPI`, `Cash`, `Card`, `NetBanking`), `#tags`, and receipt photo attachments.
- **BHIM / UPI SMS Parser & URL Deep-Link**: Paste any payment SMS to auto-fill amount, merchant, date, and category, or launch `?add=1&amount=240&note=Zomato&method=BHIM%20UPI`.
- **Daily Spend Heatmap**: Interactive monthly calendar with configurable week start (`Sunday` / `Monday`) and tap-to-filter by day.

### 2. Budget & Daily Allowance (`Budget`)
- **Dynamic Safe Spend Engine**: Tracks Regular vs Extra spend, elapsed-day average, **Max Allowed / Day Remaining**, and consecutive under-budget streak days.
- **Recurring Bills & Subscriptions**: Auto-logs monthly items on their scheduled day (safely clamping day `31` on shorter months and leap years).
- **Direct Exports**: Export **Monthly PDF Statement**, **Excel (`.xlsx`)**, **Google Sheets (`.csv`)**, or copy TSV right from the Budget tab.

### 3. Analytics, Year Archive & Excel Sync (`Analytics`)
- **Year Archive (`2026 ↔ 2027`)** + precise Month/Year selector across Sections 1–3.
- **Interactive Charts**: Daily Spend Trend (with target pace line), Monthly Comparison (Daily + Extra stacked), Category Breakdown donut, and Full-Year 365-Day Overview.
- **Import & Export**: 1-click import of `Expense_Tracker_Final 2026.xlsx` and BHIM/bank CSVs, plus **PDF**, **Excel (`.xlsx`)**, and **Google Sheets (`.csv`)** exports.

### 4. Trips, Roommates & Shared Splits (`Splits`)
- **Separate Workspace**: Completely isolated from personal expenses—create **Trips**, **1-on-1 Tabs**, or **Multi-Person Groups** with 32+ realistic avatars and optional trip budgets.
- **Flexible Splitting with Member Checkboxes**: Tick/untick specific members to include or exclude on any bill; supports **`100%`** (default for 1-on-1), **Equal**, **Exact ₹**, and **Percent %**.
- **3 Dedicated Sub-Tabs**:
  - **Ledger**: Bills, Settle Up suggestions, WhatsApp summary, Edit & global **Undo**.
  - **Analysis**: *Who Paid vs Fair Share* bar chart, category donut, and trip spend timeline.
  - **Overview**: Filterable member-by-member table + **PDF Report** & **Excel (`.xlsx`)** export.
- **Live Multi-User Sharing**: Generate an invite link (`?join=CODE`) so friends can join from their own phone and sync changes in real time via Supabase Realtime.

### 5. Settings, Privacy & Offline Support (`Settings`)
- **Offline-First Cloud Sync**: Powered by Supabase (Auth + Postgres + RLS + Storage) with an automatic offline queue that syncs when mobile data/Wi-Fi reconnects.
- **Customisable Preferences**: Display name, default monthly budget, default payment mode, warning alert threshold (`70% / 80% / 90%`), week start day, date format, decimals toggle, compact mode, Light/Dark/System themes, accent colour mood, Privacy eye toggle, 4-digit PIN lock, Custom Category Studio, and JSON Backup/Restore.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4
- **Charts & Exports**: Recharts, SheetJS (`xlsx`), jsPDF
- **Icons & Fonts**: Lucide React, Calvino (with Cormorant Garamond fallback), Raleway, Josefin Sans, Poppins, and DM Sans (numerals)
- **Backend (Free Tier)**: Supabase (Auth, Postgres with RLS, Realtime, Private Storage)
- **Hosting**: GitHub Pages (PWA with offline Service Worker)

---

## Project Structure

```text
expense-tracker/
├── .github/workflows/deploy.yml   # GitHub Pages workflow
├── public/
│   ├── icon-192.png               # App icon (192x192)
│   ├── icon-512.png               # App icon (512x512)
│   ├── icon-maskable.png          # Android adaptive maskable icon
│   ├── manifest.webmanifest       # PWA manifest
│   └── sw.js                      # Offline caching service worker
├── src/
│   ├── components/                # Section UIs & modals (Expenses, Budget, Analytics, Splits, Settings)
│   ├── hooks/useExpenseStore.ts   # Cloud-synced + offline-queued state & Undo stack
│   ├── lib/
│   │   ├── __tests__/             # Vitest unit & integration tests
│   │   ├── constants.ts           # Realistic categories, avatars & theme presets
│   │   ├── finance.ts             # Allowance, leap-year math, split & debt calculations
│   │   ├── parsers.ts             # BHIM/UPI SMS parser & Excel/CSV import-export
│   │   ├── pdfExport.ts           # Monthly & Split PDF statement generator
│   │   └── supabase.ts            # Supabase client
│   ├── types/index.ts             # Shared TypeScript interfaces
│   ├── App.tsx                    # Responsive shell (Mobile bottom nav + Windows sidebar)
│   ├── index.css                  # Tailwind v4 & pastel theme styles
│   └── main.tsx                   # Entry point + Service Worker registration
├── .env.example                   # Required Supabase environment variables
└── package.json
```

---

## Local Development

```bash
cd expense-tracker
npm install
cp .env.example .env   # Add your VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY
npm run dev            # Start dev server
```

### Scripts

```bash
npm test               # Run Vitest unit & Excel integration tests
npm run lint           # Run oxlint
npm run build          # Type-check (tsc -b) and build production bundle
npm run preview        # Preview production bundle locally
```
