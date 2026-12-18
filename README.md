# FINDIT — Privacy-Preserving AI Lost & Found Management System

FINDIT is a full-stack college campus lost and found management platform designed around strict privacy:

> **Private Report Submission → Automatic Backend AI Matching → Private Notifications to Both Students → Ownership Verification → Administrator Approval → Item Returned**

There is **never** a public "All Reports" gallery or public browsing of student submissions.

---

## Architecture & Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **Backend:** Node.js, Express.js, Zod validation, Multer + Sharp (EXIF stripping & image optimization)
- **Database:** MongoDB Atlas + Mongoose (indexed candidate queries, unique match & notification constraints)
- **Authentication & Security:** `bcryptjs` password hashing, HTTP-only JWT cookies, session `tokenVersion` revocation, CSRF origin + double-submit token verification, Helmet headers, Express rate limiting, private file storage with path-confinement checks
- **AI Matching Engine:** Server-side TF-IDF + cosine similarity, weighted attribute scoring (Name/Category 25%, Description 25%, Colour 15%, Location 15%, Date/Time 10%, Image Attributes 10%), and optional `@google/genai` (`gemini-4-hydrogen`) physical object attribute extraction (no facial recognition or PII extraction)

---

## Folder Structure

```text
├── server.ts                          # Express + Vite server entrypoint
├── shared/
│   └── constants.ts                   # Shared categories, locations, and status enums
├── server/
│   ├── config/
│   │   ├── env.ts                     # Environment variables & service availability flags
│   │   └── db.ts                      # MongoDB Atlas connection & env admin bootstrap
│   ├── middleware/
│   │   ├── auth.ts                    # HTTP-only JWT verification & RBAC middleware
│   │   ├── csrf.ts                    # Origin & CSRF token validation
│   │   ├── rateLimit.ts               # Auth & API rate limiters
│   │   └── errorHandler.ts            # Centralized safe error handling
│   ├── models/                        # Mongoose schemas (User, Report, Match, Notification, Claim, AuditLog, AbuseReport, MatchJob)
│   ├── routes/                        # REST API routers (health, auth, student, reports, matches, notifications, admin)
│   └── services/
│       ├── tfidf.ts                   # TF-IDF cosine & attribute similarity algorithms
│       ├── geminiVision.ts            # Optional Gemini physical object attribute extraction
│       ├── matchingEngine.ts          # Automatic matching, retry queue, expiry, private notifications
│       ├── storage.ts                 # Private image upload validation, EXIF strip, path confinement
│       ├── email.ts                   # SMTP email verification & password reset via Nodemailer
│       └── audit.ts                   # Non-sensitive administrator & security audit logging
├── scripts/
│   ├── create-admin.ts                # CLI administrator provisioning script
│   └── verify-flow.ts                 # Automated scoring & security verification tests
└── src/
    ├── App.tsx                        # Session bootstrapper & role router
    ├── lib/api.ts                     # Fetch wrapper with CSRF & cookie credentials
    ├── types/api.ts                   # Frontend TypeScript API contracts
    └── components/
        ├── auth/AuthPortal.tsx        # Sign in, Student Registration, Password Reset, First-Run Admin Setup
        ├── student/                   # Dashboard, Lost/Found forms, My Reports, Notifications, Match Review
        ├── admin/AdminWorkspace.tsx   # Protected Admin Console (stats, comparison, claims, users, audit logs)
        └── ui/                        # AccessibleTooltip, StatusBadge, ErrorBoundary
```

---

## Setup & Installation

### 1. Install Dependencies
```bash
npm install
```

### 2. Zero-Configuration Startup (No Environment Variables Required)
FINDIT runs **immediately out of the box** without configuring any `.env` variables:
- **Database:** Automatically uses persistent local embedded SQLite (`storage/findit.sqlite`) when `MONGODB_URI` is not set, and seamlessly switches to **MongoDB Atlas** (via Mongoose) whenever `MONGODB_URI` is provided.
- **JWT Sessions:** Automatically generates a secure cryptographic runtime signing secret when `JWT_SECRET` is not set.
- **Administrator Account:** Use the one-time **Initial Admin Setup** tab right on the login page (or run `npm run setup:admin`).
- **AI Matching:** TF-IDF + cosine similarity and weighted attribute matching run locally on the backend with zero API keys required; `GEMINI_API_KEY` adds optional image attribute extraction.
- **Email Service:** Registration and login work directly without SMTP; add `SMTP_*` variables whenever you want live verification/reset emails delivered.

### 3. Optional Production Environment Variables
To connect external cloud services in production, copy `.env.example` to `.env` and populate:
- `MONGODB_URI`: MongoDB Atlas connection string.
- `JWT_SECRET`: Persistent random secret for HTTP-only session cookies across restarts.
- `GEMINI_API_KEY`: Server-side Gemini API key for optional image attribute extraction.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`: SMTP credentials for verification and password reset emails.
- `ADMIN_BOOTSTRAP_EMAIL` & `ADMIN_BOOTSTRAP_PASSWORD`: Optional env-based initial Administrator provisioning.

### 3. Provision the First Administrator
You can provision the initial administrator in either of two ways:
1. **CLI Script:**
   ```bash
   npm run setup:admin
   ```
2. **First-Run Web Setup:** When `MONGODB_URI` is connected and no administrator exists (and `ADMIN_BOOTSTRAP_PASSWORD` is unset), the **Initial Admin Setup** tab appears once on the sign-in portal and locks permanently after the first admin is created.

### 4. Run the Application
```bash
# Development (Express + Vite middleware on port 3000)
npm run dev

# Production build & start
npm run build
npm start
```

---

## Two-Student End-to-End Testing Procedure

1. **Student A (Lost Item):**
   - Register a new student account (e.g., `student.a@campus.edu`).
   - Open **Report Lost Item**, submit a **Black Leather Bifold Wallet** lost at **Main Library** with private distinguishing features (e.g., *"Contains blue campus transit card and library receipt"*).
2. **Student B (Found Item):**
   - Sign out (or use an incognito window) and register a second student account (`student.b@campus.edu`).
   - Open **Report Found Item**, submit a **Black Wallet** found at **Main Library** with private observations (e.g., *"Silver zipper with a blue transit card inside"*).
3. **Verify Privacy & Automatic Matching:**
   - Check **Notifications** and **Match History** on both Student A and Student B: both receive separate private notifications and a high-confidence match alert without seeing each other's name, email, full report, or private features.
   - Verify neither student can access **All Reports** or inspect the other student's report ID.
4. **Ownership Verification & Admin Approval:**
   - Student A clicks **Accept & Participate in Verification** and submits ownership proof describing the blue transit card and library receipt (`UNDER_ADMIN_REVIEW`).
   - Sign in as **Administrator**, open **Manage AI Matches → Compare & Decide**, inspect both reports and the backend verification comparison score, and click **Approve Claim (VERIFIED)** followed by **Mark Item Returned (RETURNED)**.


## Private match messaging

FINDIT includes private messaging for students who are participants in a match that an administrator has approved. After approval, students can open **Private Messages** from the student workspace and exchange messages without exposing phone numbers or personal email addresses.

- Messages are persisted in the configured application database (SQLite or MongoDB).
- The API checks the signed-in student's identity against the two match participants on every read and send.
- Messaging remains locked until `adminDecision.decision` is `APPROVED`.
- Message bodies are trimmed and limited to 2,000 characters.
- The chat view refreshes messages every five seconds and also offers manual refresh.

No additional API key or third-party chatbot service is required. The messaging feature keeps conversations inside FINDIT rather than sending student messages to an external AI provider.
