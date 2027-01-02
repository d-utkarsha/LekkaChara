# LekkaChara

> **Your daily lekkha, made effortless.**  
> A fast, colourful, offline-ready personal expense, mutual budget, analytics, home widget, and shared trip/split tracker built as an installable PWA for **Android, iOS, and Windows**.

- **Live App (Vercel)**: [https://lekka-chara.vercel.app/](https://lekka-chara.vercel.app/)
- **Repository**: [https://github.com/d-utkarsha/LekkaChara](https://github.com/d-utkarsha/LekkaChara)
- **Project Report PDF**: [docs/LekkaChara_Project_Report.pdf](./docs/LekkaChara_Project_Report.pdf)
- **UI Screenshots**: [screenshots/](./screenshots/)

---

## Core Modules

### 1. Daily Expenses (`Expenses`)
- **Minimalist Hero Strip**: Instant view of **Today’s Spend**, **Max Allowed**, and **Daily Avg**.
- **2-Second Entry & BHIM Quick Fill**: Add `Daily` or `Extra` expenses with category emojis, payment modes (`BHIM UPI`, `UPI`, `Cash`, `Card`, `NetBanking`), `#tags`, receipt images, or paste a payment SMS to auto-fill.
- **Smart Filters & Pagination**: Filter by category, `Daily` / `Extra`, **payment method**, search query, or calendar day heatmap, with scalable *"Show Older Expenses"* pagination for multi-year logs and **Try Sample Data** for first-time visitors.

### 2. Mutual Budget & Allowance (`Budget`)
- **Unified Monthly Spend & Target Engine**: Tracks **Daily**, **Extra**, **Total**, **Today’s Spend** (highlighted above **Max Allowed / Day**), and **Actual Daily Average**.
- **Two-Way Mutual Sync**: Edit daily goal or monthly cap and the other automatically adjusts to exact month days (`28 / 29 / 30 / 31`).
- **Recurring Bills & Exports**: Auto-logs monthly bills on their due day and exports **Monthly PDF** or **Excel (`.xlsx`)**.

### 3. Analytics & Year Archive (`Analytics`)
- **Prev-Month Delta & Charts**: Compare month-over-month spend (`+/- vs last month`), inspect Daily Spend Trend, Monthly Comparison (Daily + Extra), and Category Breakdown.
- **Interactive Click-to-Filter**: Tap any category or month bar to jump straight into **Expenses** filtered to that slice.
- **Report Hub**: Export **Monthly PDF**, **Yearly PDF**, **Excel Workbook**, **Google Sheets CSV**, or Copy TSV.

### 4. Trips, 1-on-1s & Groups (`Splits`)
- **Isolated Shared Ledgers**: Separate `1-on-1`, `Trips`, and `Groups` tabs with Pay & Receive portfolio overview.
- **Real-Time Invite & Sync**: Invite codes (`?join=CODE`) preserve state across sign-in/OAuth, show 3 clear invite states (**Grey** `Not Shared` → **Yellow** `Invited` → **Green** `Joined`), push closed-app notifications when peers add bills, and support **Pay UPI** (`upi://pay`) + **Partial / Full Settlements**.
- **Dedicated Split Analysis & Overview**: Includes *Who Paid vs Fair Share*, category donut, WhatsApp share summary, PDF, and Excel exports.

### 5. Daily Home Widget (`WidgetView` / KWGT)
- Compact **`2×2`** and **`2×4`** home-screen widgets showing live **Today's Spend**, **Max Allowed**, one-tap **Refresh**, **Splits(1-1)**, and **Add Expense**, plus KWGT JSON formulas and PNG icon download.

### 6. Security, Multi-Device Sync, Notifications & Settings (`Settings`)
- **Auto-Stay Signed In + Google OAuth**: Persistent PKCE auth (`lekkachara_auth_token`), `BroadcastChannel` + `storage` cross-tab lock preventing widget/app logout races, **Continue with Google**, and **Forgot / Change Password**.
- **App Lock Hardening**: **4-digit or 6-digit PBKDF2 PIN Lock** (with wrong-PIN cooldown), optional **Device Biometrics (Fingerprint / Face ID / Windows Hello)** via WebAuthn, **Auto-Lock After Inactivity**, Privacy Mode (`Hide ₹`), and strict HTTP security headers (`vercel.json`).
- **Closed-App Push & Email Reports**: 10 PM daily nudges, instant split push alerts, and 1st-of-month previous-month PDF email reports (+ Jan 1 yearly PDF) to multi-email recipient lists.
- **Interactive Spotlight Tour**: Theme-synced splash screen + 6-step guided tour with **Skip** option (re-openable anytime via **App Guide**).

---

## Project Structure

```text
LekkaChara/
├── .github/workflows/ci.yml       # Automated Vitest + oxlint + Vite build CI
├── docs/
│   └── LekkaChara_Project_Report.pdf  # Complete What / Why / When / Where / How report
├── public/
│   ├── icon-192.png               # App icon (192x192)
│   ├── icon-512.png               # App icon (512x512)
│   ├── icon-maskable.png          # Android adaptive maskable icon
│   ├── manifest.webmanifest       # PWA manifest
│   └── sw.js                      # Offline caching & background push Service Worker
├── screenshots/                   # Mobile & widget UI verification screenshots
├── src/
│   ├── components/                # Section UIs, Modals, WidgetView & Interactive Tour
│   ├── hooks/useExpenseStore.ts   # Cloud + cross-tab BroadcastChannel + offline queue store
│   ├── lib/                       # Finance math, PBKDF2/WebAuthn, parsers, PDF, push helpers
│   ├── types/index.ts             # Shared TypeScript interfaces
│   ├── App.tsx                    # Responsive shell, lazy chunks, auto-lock & A11y landmarks
│   ├── index.css                  # Tailwind v4 themes, fonts & accessible focus styles
│   └── main.tsx                   # Entry point & splash dismissal
├── .env.example                   # Required Supabase environment variables
├── vercel.json                    # Strict CSP/HSTS security headers & SPA rewrites
├── vite.config.ts                 # Vite 8 build with Rolldown vendor/chart/PDF chunks
└── package.json
```

---

## Local Setup & Scripts

```bash
cd LekkaChara
npm install
cp .env.example .env   # Add VITE_SUPABASE_URL & VITE_SUPABASE_PUBLISHABLE_KEY
npm run dev            # Start local dev server
npm test               # Run 26 Vitest unit & integration tests
npm run lint           # Run oxlint (0 errors/warnings)
npm run build          # Type-check & build lazy-split production bundle
```

### Enabling Optional Free Features
1. **Google 1-Click Sign-In**: In Supabase Dashboard → **Authentication → Sign In / Providers → Google**, toggle enabled and add `https://lekka-chara.vercel.app/` to **Redirect URLs**.
2. **Monthly Auto-Email Reports**: Configure `GMAIL_USER`, `GMAIL_APP_PASSWORD`, and push secrets in Supabase Edge Functions (`send-monthly-reports`, `send-daily-reminders`, `notify-split-expense`).
