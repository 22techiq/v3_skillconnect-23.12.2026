# SkillConnect by McOwino — Vercel deployment package

A global freelance marketplace MVP built with a responsive static frontend, Vercel serverless API gateway, Google Apps Script + Google Sheets backend, and IntaSend hosted checkout. It supports client and freelancer accounts, project posting, proposals, proposal acceptance, contract creation, client funding through IntaSend checkout (M-Pesa/cards where enabled for the merchant/currency), delivery submission, revisions, messaging, completion, commission accounting, disputes, reviews, notifications, withdrawal requests and administrator review actions.

**Production boundary:** This is a complete functional MVP codebase, not a certified escrow, legal, tax, or regulated financial service. The platform records project funding and calculates commission; it does not hold funds in a legally segregated escrow account or automatically pay freelancers. Payout requests are reviewed by an administrator and must be paid through an approved provider workflow. Before accepting live payments, test with IntaSend sandbox keys and validate all business, security, refund, privacy and compliance requirements.

## 1. Deploy directly to Vercel (no GitHub required)

1. Download and extract this ZIP on your computer.
2. Open the extracted `skillconnect-by-mcowino` folder. The folder root must contain `api/`, `apps-script/`, `public/`, and `vercel.json`.
3. In Vercel Dashboard choose **Add New → Project** and use the folder upload/deploy option if shown. If folder upload is not available in your account UI, use Vercel CLI from this folder:

   ```bash
   npm install -g vercel
   vercel
   vercel --prod
   ```

4. Project settings for the CLI/Other framework: Framework Preset **Other**, Build Command blank, Output Directory `public`, Install Command blank. Keep the project root at the folder containing `api/` and `vercel.json` (do not deploy only `public/`).
5. Assign/retain the domain `https://22skillconnect.vercel.app`.

The frontend is configured to call `https://22skillconnect.vercel.app/api`. If you use a different domain, update `API_BASE` at the top of `public/app.js`.

## 2. Create the Google Sheet database

1. Create a new, private Google Spreadsheet. Do not share it publicly.
2. Open Extensions → Apps Script.
3. Replace the editor contents with `apps-script/Code.gs` from this package and save.
4. In Apps Script **Project Settings → Script Properties**, add:

   | Property | Value |
   |---|---|
   | `SPREADSHEET_ID` | ID from your Google Sheet URL |
   | `GATEWAY_SECRET` | Long random secret (at least 32 random characters) |
   | `INTASEND_PUBLISHABLE_KEY` | Your IntaSend publishable key (test key first) |
   | `INTASEND_SECRET_KEY` | Your IntaSend secret key (keep private; not exposed to browser) |
   | `INTASEND_WEBHOOK_CHALLENGE` | The exact challenge string you will configure in IntaSend Webhooks |
   | `PLATFORM_COMMISSION_RATE` | `0.10` for 10% (change as required) |
   | `ADMIN_EMAILS` | Comma-separated administrator email addresses |

5. Select `setup` and click Run. Authorize access. This creates/updates the required tabs and headers.
6. Deploy → New deployment → Web app. Execute as **Me**. Set access to **Anyone** so Vercel can call the web app; the gateway secret is checked on every API request. Copy the deployed URL ending `/exec`.

## 3. Configure Vercel environment variables

In Vercel → Project → Settings → Environment Variables, add:

| Variable | Value |
|---|---|
| `APPS_SCRIPT_URL` | Your Apps Script deployed Web App URL ending `/exec` |
| `GATEWAY_SECRET` | Exactly the same secret as Apps Script `GATEWAY_SECRET` |
| `ALLOWED_ORIGIN` | `https://22skillconnect.vercel.app` |

Apply to Production (and Preview if you test previews), then redeploy. Do not place secrets in `public/app.js`.

## 4. Configure IntaSend

1. Start with sandbox API keys. The current checkout implementation uses IntaSend's hosted checkout endpoint `POST https://api.intasend.com/api/v1/checkout/` with `X-IntaSend-Public-API-Key`. The provider's hosted page presents the methods enabled for the currency and merchant account; KES may show M-Pesa and cards where enabled. USD/EUR/GBP generally support cards and the methods documented by IntaSend.
2. In IntaSend Dashboard → Settings → Webhooks, create a webhook with endpoint:

   `https://22skillconnect.vercel.app/api/webhook`

3. Set the webhook **Challenge** to exactly the same value as Apps Script `INTASEND_WEBHOOK_CHALLENGE`.
4. Subscribe to `collection_event`.
5. Use a test payment and verify the `COMPLETE` event is delivered. The backend checks the challenge, contract reference (`api_ref`), expected amount and currency before marking the contract funded. A browser redirect is never treated as payment proof.

Provider docs: [IntaSend Checkout](https://developers.intasend.com/guides/collections/checkout/), [Webhooks](https://developers.intasend.com/guides/webhooks/), [API authentication](https://developers.intasend.com/guides/authentication/).

## 5. Marketplace workflow

- Register as a **client** to publish a project.
- Register a separate **freelancer** account to browse and submit proposals.
- Client opens their workspace, views proposals and accepts one. The app creates a contract in `awaiting_payment`.
- Client funds the contract using hosted IntaSend checkout. Only a validated `collection_event` with `state=COMPLETE`, matching `api_ref`, amount and currency marks the contract `in_progress`.
- Freelancer opens the contract workspace, sends messages and submits delivery notes plus an optional HTTPS file link.
- Client can approve completion or request revisions. Completion records the configured platform commission and freelancer net amount.
- Either participant can open a dispute before completion. Admins can resolve disputes and review withdrawal requests.
- Freelancer can submit a withdrawal request against recorded completed-project earnings. An administrator must review and execute the actual payout separately.

## 6. Administrator access

Add admin email addresses to Apps Script `ADMIN_EMAILS`. Admin actions are API-protected. The provided UI exposes the user workspace and the backend includes `admin/overview`, `admin/withdrawal`, and `admin/dispute` endpoints for an administrator console or authorized API client. Do not give administrator credentials to ordinary users.

## 7. Preflight diagnostics

After deploying both Vercel and the Apps Script Web App, open `https://22skillconnect.vercel.app/api/health` in a browser. A healthy response is JSON with `status: "ok"`, `vercel: "online"`, `apps_script: "online"`, and `database: "connected"`. If it reports an error, use its `stage` and `error` fields to identify whether the problem is a missing Vercel variable, Apps Script deployment, or spreadsheet access. This endpoint does not expose secrets.

## 8. Troubleshooting

- **Invalid server response / HTML response:** Confirm Vercel deployed the project root, not only `public/`. Confirm `api/[...path].js` exists in the deployed root and the project domain is correct.
- **API gateway is not configured:** Set `APPS_SCRIPT_URL`, `GATEWAY_SECRET`, and `ALLOWED_ORIGIN` in Vercel, then redeploy.
- **Unauthorized gateway:** The `GATEWAY_SECRET` in Vercel and Apps Script must match exactly.
- **Database not initialized:** Run Apps Script `setup()` and authorize it.
- **Apps Script non-JSON / permission response:** Redeploy the Apps Script web app, execute as Me, allow Anyone, and update Vercel `APPS_SCRIPT_URL` to the active `/exec` deployment URL.
- **Payment gateway not configured:** Add `INTASEND_PUBLISHABLE_KEY` to Apps Script Script Properties. Test keys and live keys are not interchangeable.
- **Webhook challenge failed:** Ensure IntaSend's configured Challenge exactly matches `INTASEND_WEBHOOK_CHALLENGE` in Script Properties. Confirm `collection_event` is enabled.
- **Payment remains pending:** Check IntaSend webhook event delivery and the Payments sheet. A checkout return page is informational only; it does not confirm payment.

## 9. Important security and launch checklist

- Use unique strong secrets; never commit API keys or spreadsheet IDs with public source code.
- The Apps Script database must remain private. Web app requests pass through Vercel and require a gateway secret.
- This Apps Script implementation uses salted iterative SHA-256 (8,000 rounds) for password storage and upgrades accounts created by the earlier single-hash starter at their next successful login. It is not equivalent to Argon2id/bcrypt on a dedicated server; for a high-risk/high-volume commercial launch, migrate authentication to a dedicated auth provider/backend.
- Add email verification, password reset, stronger rate limiting, CAPTCHA, account deletion/export, privacy/terms/refund policies and jurisdiction-specific compliance before public scale.
- Uploaded work is shared using secure HTTPS links; this package does not provide a malware-scanned file storage service.
- Do not claim escrow protection or automatic freelancer payout. Actual payouts must be performed and reconciled through a provider-approved payout flow.
- Reconcile IntaSend payments against provider records; test duplicate webhook delivery, invalid challenge, mismatched amounts, failed/cancelled payments and out-of-order events before live launch.

## Included files

- `public/` — frontend, styling, app logic, favicon and payment-return page
- `api/[...path].js` — Vercel API gateway for nested API routes
- `api/webhook.js` — IntaSend webhook receiver
- `apps-script/Code.gs` — Google Sheets backend and marketplace workflows
- `vercel.json` — Vercel function and cache configuration


## Route parsing correction (important)
This build includes a dedicated `api/health.js` endpoint and a catch-all route parser that falls back to `req.url` when Vercel does not populate `req.query.path`. This addresses the `{"error":"Missing API action."}` response from `/api/health` and nested API routes. Deploy the project root containing `api/`, `public/`, and `vercel.json`, then redeploy after replacing the previous deployment.
