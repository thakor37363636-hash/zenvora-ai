# VISHWA AI — Companion Architecture Preparation

> **Status Classification:** `ARCHITECTURAL DESIGN ONLY — NOT IMPLEMENTED OR ACTIVE IN WEB RUNTIME`
> Paid billing, automatic financial execution, and native Android APK automation are **disabled** and **not deployed** in this server container. Every external commitment or financial action requires explicit user confirmation.

---

## 1. Android Accessibility & Intent Companion Architecture

### Purpose
Allow an Android user who explicitly pairs their device with their verified VISHWA AI Firebase UID workspace to delegate permitted mobile workflows while preserving phone privacy, lock-screen safety, and human-in-the-loop approval.

### Component Architecture
1. **Android Companion App (Kotlin / Jetpack Compose — External Mobile Target)**
   - **Foreground Companion Service (`VishwaBridgeService`)**: Maintains an encrypted HTTPS / WebSocket polling connection to `/api/tasks` authenticated exclusively via Firebase Auth ID token (`Authorization: Bearer <token>`).
   - **Accessibility Service (`VishwaAccessibilityAgent`)**: Opt-in by user inside Android System Settings (`AccessibilityServiceInfo` scoped dynamically). Reads sanitized semantic UI tree nodes (`ViewId`, `ContentDescription`, `ClassName`, `Bounds`) and executes permitted gestures (`GLOBAL_ACTION_BACK`, `ACTION_CLICK`, `ACTION_SCROLL_FORWARD`).
   - **Intent Launcher (`VishwaIntentRouter`)**: Opens permitted Android Intents (`ACTION_VIEW`, `ACTION_SENDTO` draft-only, app deep links) strictly from an allowlist approved by the user.
2. **On-Device Privacy & Redaction Guard (Before Any Cloud/Server Upload)**
   - Automatically skips or masks nodes flagged with `isPassword == true`, OTP SMS notifications, banking/UPI package names (`com.google.android.apps.nbu.paisa.user`, banking apps, password managers), and `FLAG_SECURE` windows.
   - Never transmits keystrokes, cookies, or screen recordings; uploads only redacted UI summaries.
3. **Two-Layer Approval Gate**
   - Any action touching `Send`, `Pay`, `Transfer`, `Delete`, `Uninstall`, `Grant Permission`, or `Purchase` triggers a local Android System Overlay confirmation **plus** a `task_approvals` record in the web Task Manager (`waiting_for_approval`).
4. **Power & Lifecycle Constraints**
   - No background wake-locks when idle; companion polling activates only while an active Android-targeted `AutonomousTask` exists for the signed-in UID.

---

## 2. Approval-Gated Money Making Brain Architecture

### Purpose
Enable ethical, zero-paid-billing income workflow assistance (research, freelance proposal drafting, digital product outlines, SEO/market analysis) without ever spending money, creating paid accounts, or submitting transactions automatically.

### Pipeline Stages
1. **Goal & Constraint Intake (`Master Brain`)**
   - Captures user skill profile, language (`en` / `hi` / `gu`), zero-cost constraints, and available hours from SQLite `Memory Vault`.
2. **Market & Opportunity Discovery (`Research Agent` + `Browser Agent`)**
   - Uses `webResearch.ts` and read-only `browserAgent.ts` to inspect public market demand, open freelance categories, and competitor pricing — citing only verified URLs.
3. **Strategy & Asset Drafting (`Coding Agent` / `Problem Solver Agent`)**
   - Produces concrete deliverables (landing page drafts, client outreach templates, microservice prototypes, pricing tables) in SQLite.
4. **Verification & Compliance Audit (`Verification Agent`)**
   - Checks every claim against verified sources, rejects fabricated revenue guarantees, and flags platform ToS / legal disclosures.
5. **Immutable Human Approval Gate (`Task Manager` / `task_approvals`)**
   - **Hard Rule:** Zero autonomous account creation, zero automated bidding/spamming, zero payment/wallet access, zero paid API subscriptions.
   - Any external publish, form submission, or client message pauses in `waiting_for_approval` and executes **only** after explicit user approval in the UI.
6. **Audit & Outcome Learning**
   - Logs all decisions and outcomes to `autonomous_tasks.audit_log` and SQLite `memories` so future plans improve based on real user feedback.
