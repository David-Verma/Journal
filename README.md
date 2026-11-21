# RECORD — Private Trading Journal v2.1

RECORD is a manual trading journal for planning stocks at EOD, recording Intraday / Swing / Positional trades, reviewing old dates, tracking P&L and learning from your trading history. It includes email OTP signup verification, email/password login, MongoDB cloud storage per account, password reset and a Grok-powered AI assistant. Date-wise watchlists are organized as reusable workspaces, with a separate permanent Stock Library.

> **Important:** This project is an application starter that you must configure and deploy. The included code does not contain your MongoDB, SMTP or xAI credentials. It will not send real email or connect to MongoDB until you add your own environment values. Test it before using it for important financial records.

## 1. What is included

### Accounts and security
- Sign up with name, email and password, followed by a 6-digit email OTP.
- Login directly with email + password (no login OTP).
- Forgot-password flow using email OTP.
- Passwords stored as bcrypt hashes; raw passwords are not stored.
- Signed JWT session with a 7-day expiry.
- Authenticated API routes; each user's data document is selected by their authenticated MongoDB user ID.
- API rate limiting, Helmet security headers, and server-side secrets.
- Sign out.

### Private user data / cloud sync
- Existing trades, strategies, journal notes, preferences and legacy plans stay in the MongoDB data document keyed by `userId`.
- New watchlists, watchlist stocks and permanent library stocks use separate MongoDB collections scoped to the authenticated account.
- Changes sync to the server automatically and are available after signing in on another device using the same deployed application.
- JSON backup and CSV export remain available.

### Trading journal
- Dashboard, realized P&L, win rate, profit factor, open positions and charts.
- **Date-wise watchlist workspaces:** create a named workspace once for a date and trading type, then add stocks quickly without re-entering either value. The same symbol can be used in different workspaces and is unique within each workspace.
- Historical watchlist cards with date, weekday, type, stock count and status. Pro mode adds date-range, bookmark, symbol, status and sorting filters.
- A permanent, account-owned Stock Library. Deleting a dated stock never deletes its library record; selected library stocks can be added to any dated workspace.
- TradingView-inspired bookmark markers: Red, Green, Yellow, Blue and Purple; click a selected colour again to clear it.
- Optional combined labels: High Priority, Breakout, Breakdown, Support, Resistance, News and Watch Only.
- Planned entry, stop loss, target, quantity, strategy, reason and notes are optional; add a stock first and fill its details later.
- Record an actual trade from a planned stock; Pro mode compares planned stocks with linked trades.
- Basic and Pro are interface modes, not subscription tiers. The signed-in account's selection is saved in its profile and does not change watchlist data.
- EOD daily planning with planned date, entry, stop loss, target, strategy and decision status.
- Actual trade recording and closing; Long / Short; Intraday / Swing / Positional; quantity, charges and exit reason.
- Searchable trade history, date-based calendar, analytics, journal notes and strategy library.
- Basic / Pro display toggle, dark / light theme and responsive layout.

### RECORD AI (Grok)
- AI Assistant page for questions about your recorded journal, trade patterns and risk calculations.
- Your journal summary and a limited recent sample are sent to your backend and then to xAI when you submit a question.
- Grok API key stays on the server and is never placed in browser code.
- AI is educational only; it does not place orders, fetch guaranteed live prices, or guarantee trading outcomes.

## 2. Date-wise watchlist workspaces

Create a workspace with a name, trading date, trading type and optional description. Its weekday is calculated from the selected date, and every stock added inside inherits that date and type. Duplicate symbols are rejected inside one workspace; the same symbol in a different dated workspace is a separate record. Stocks can be edited, bookmarked, labelled, marked with a workflow status or removed individually. Deleting a dated stock does not affect the permanent Stock Library.

Select several library favourites and add them to any dated workspace. Removing a library stock does not remove any dated copy.

Existing flat watchlist records are imported into account-owned workspaces on the first authenticated watchlist request. The import is repeat-safe; the original records remain in the existing account data document and are not deleted.

## 3. Requirements

- Node.js 18 or newer (Node.js 20 LTS recommended).
- A MongoDB Atlas account or another reachable MongoDB deployment.
- An SMTP mailbox/provider that permits application SMTP access.
- An xAI API key if you want the Grok assistant enabled.

## 4. Install dependencies

Open a terminal in the `RECORD` project folder:

```bash
npm install
```

## 5. Configure MongoDB

1. Create a MongoDB Atlas cluster.
2. Create a dedicated database user with a strong password. Do not use your Atlas account password.
3. In Network Access, allow the IP address of the machine/server that will run this backend. Avoid `0.0.0.0/0` for a production database unless you understand the exposure and have compensating controls.
4. Copy the application's MongoDB connection string and replace the username, password, cluster host and database name.
5. Use this in `server/.env` as `MONGODB_URI`.

Example format (replace every placeholder):

```env
MONGODB_URI=mongodb+srv://DB_USER:DB_PASSWORD@YOUR_CLUSTER.mongodb.net/record?retryWrites=true&w=majority
```

If your password contains special characters, URL-encode them before placing them in the URI.

## 6. Configure SMTP email OTP

Copy `server/.env.example` to `server/.env` and fill the values. For Gmail, enable 2-Step Verification on the mailbox and create a Google **App Password**. Use that 16-character app password as `SMTP_PASS`; do not use your normal Gmail password.

```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-email@gmail.com
SMTP_PASS=YOUR_GOOGLE_APP_PASSWORD
MAIL_FROM=RECORD <your-email@gmail.com>
```

Other email providers may require a different host, port, TLS setting and credentials. Use the SMTP settings supplied by your provider. A real email OTP cannot be tested until these values are valid and the backend can reach the SMTP service.

## 7. Configure backend secrets

Generate a long random JWT secret. For example, use a password manager or a secure random generator. Do not reuse your email password or MongoDB password.

Create `server/.env` (the backend loads this exact path; never commit this file):

```env
MONGODB_URI=your_mongodb_connection_string
JWT_SECRET=your_long_random_secret
PORT=4000
CLIENT_ORIGIN=http://localhost:5173
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password
MAIL_FROM=RECORD <your-email@gmail.com>
GROK_API_KEY=
GROK_BASE_URL=https://api.x.ai/v1/chat/completions
GROK_MODEL=grok-3-mini
```

The file `server/.env.example` is a template. Rename/copy it to `server/.env` and replace the placeholders. Never upload `.env` files to GitHub or share them in chat.

## 8. Configure Grok / xAI

1. Create or open your xAI developer account and generate an API key.
2. Put the key only in `server/.env`:

```env
GROK_API_KEY=YOUR_XAI_API_KEY
GROK_BASE_URL=https://api.x.ai/v1/chat/completions
GROK_MODEL=grok-3-mini
```

If your xAI account does not provide the configured model, change `GROK_MODEL` to a model name currently enabled for your account. Restart the backend after changing `.env`. Keep API usage and billing limits in your xAI account under review.

## 9. Configure frontend API URL

For local development, the default is already `http://localhost:4000/api`. If you need to change it, copy the root `.env.example` to `.env` and set:

```env
VITE_API_URL=http://localhost:4000/api
```

For a deployed frontend, set `VITE_API_URL` to your deployed backend's HTTPS API base URL, ending in `/api`.

## 10. Run RECORD locally

Open **two terminals** in the project folder.

Terminal 1 — backend:

```bash
npm run server
```

Terminal 2 — frontend:

```bash
npm run dev
```

Open the Vite URL shown in Terminal 2 (normally `http://localhost:5173`). The backend health check is `http://localhost:4000/api/health`.

Build the frontend:

```bash
npm run build
npm run preview
```

## 11. How user data separation works

- Signup creates a MongoDB `User` record with a unique normalized email and a bcrypt password hash.
- After password + OTP verification, the server issues a signed JWT.
- Every private API request must include that JWT.
- The backend derives the account ID from the verified token. It does **not** accept a user ID supplied by the browser to select another account's data.
- Existing trades, notes, profile preferences and legacy plans remain in a `UserData` document whose unique `userId` is the authenticated account ID.
- New watchlists, stock entries and permanent library stocks use separate MongoDB models with owner-scoped indexes. Each API query uses the authenticated account ID; client-supplied owner IDs are ignored.
- The JSON backup includes both existing journal data and normalized watchlists/library. Restoring adds missing workspace/library entries without deleting existing normalized watchlists.
- This means one user cannot retrieve another user's journal through the normal API by changing a request parameter.

The database administrator / hosting operator can still access the database. Use a trusted MongoDB project, restrict database access, keep backups and protect server credentials.

## 12. Before production deployment

This is a functional starter, not a security-audited financial platform. Before inviting real users:

- Deploy frontend and backend over HTTPS only.
- Use a production SMTP provider with SPF, DKIM and DMARC configured for your sending domain.
- Set `CLIENT_ORIGIN` to the exact deployed frontend origin(s), not `*`.
- Use a strong unique `JWT_SECRET`; plan a secure rotation strategy.
- Keep MongoDB Network Access restricted to the backend host and use least-privilege DB credentials.
- Configure MongoDB automated backups and test restoration.
- Add monitoring, error reporting, log redaction and alerts; never log OTPs, passwords, JWTs or API keys.
- Consider moving OTP payloads to a more tightly controlled short-lived store, add account lockout / abuse monitoring, and use a managed secrets service.
- Review privacy, terms, data retention and applicable legal requirements before public launch.
- Run signup, login, reset, cross-account isolation, backup/restore and concurrent-sync tests.

## 13. Current limitations / future roadmap

- One recorded entry and one exit per trade; partial fills and multiple exits are not yet modelled.
- No broker integration, auto-trading, automatic live market prices or order placement.
- No subscription billing or paid Basic/Pro entitlement system; the Basic/Pro control is a presentation preference.
- AI responses may be inaccurate and should be checked. Do not send sensitive information you do not want processed by the xAI service.
- Data sync is automatic but currently uses a simple last-write-wins document update. For multiple tabs editing simultaneously, add versioning / conflict resolution.
- Add optional authenticator-app MFA, device/session management, account deletion/export workflow, screenshot attachments and advanced risk reports in later releases.

## Financial calculations

- Long gross P&L = (exit - entry) × quantity.
- Short gross P&L = (entry - exit) × quantity.
- Net P&L = gross P&L - manually entered total charges.
- Win rate = winning closed trades / all closed trades.
- Open trades are excluded from closed-trade performance metrics.
- Breakeven trades are neither wins nor losses.

RECORD is a manual journal, not a broker statement, tax calculator or investment recommendation.


## Daily "Add Stock for Tomorrow" workflow (v2.2)

- Use **Add Stock for Tomorrow** to create or open one Intraday workspace dated for the next calendar day.
- Add as many symbols as needed while the list is in the future. The date and weekday are calculated automatically.
- The app refreshes its Today date every 30 seconds while open. When the planned date arrives, those symbols appear in **Today's Stocks** automatically.
- On the planned date, stock details become locked: no adding, editing, deleting or removing stocks. The only allowed action is to set one result: **Win**, **Loss** or **No Trade**.
- After that date passes, the list and its result are read-only.
- The server enforces the date lock too; this is not just a disabled frontend button. The server uses India Standard Time (`Asia/Kolkata`) for the lock date.
- **Export all results** downloads an Excel-compatible CSV with Symbol, Stock Name, Date, Day, Trading Type, Result and Summary columns. Open the CSV in Excel and use Save As `.xlsx` if you need a native workbook.
- Sign-in uses email and password only. Signup still requires email OTP verification, and forgot-password still uses email OTP.

Note: "Tomorrow" means the next calendar date, not an exchange-calendar-aware next trading session. If tomorrow is a market holiday/weekend, the date remains the next calendar day; you can instead use Create Watchlist and select the exact future date you want.

## RECORD v2.3 — Sharing, imports, mobile layout and market calendar

### Share records (account required)
- Signed-in users can create a read-only share link for one watchlist, a day, a Monday–Sunday week, or a calendar month.
- Share links contain an immutable snapshot, not a live connection to the owner's account. Re-create the link to share updated results.
- Anyone with the unguessable link can view the snapshot; do not share sensitive notes or account details. Links do not grant edit access.
- Shared snapshots are stored in MongoDB and currently do not expire automatically.

### Import stocks
- Inside a future watchlist workspace, use **Import stocks from CSV or PDF**.
- CSV supports a header row with `Symbol` (and optional `Stock Name` / `Name`) or a simple two-column symbol/name file.
- PDF import uses text extraction. It works best with text-based PDFs containing one ticker per line (optionally followed by a stock name). Scanned/image-only PDFs require OCR and are not supported by this import path.
- Up to 500 symbols can be imported at a time. Duplicates in the same watchlist are skipped and existing records are not overwritten.
- PDF support adds the `pdf-parse` package. Run `npm install` from the project root after extracting this version so npm can install/update the dependency and lockfile.

### Market calendar
- Saturday and Sunday are skipped when creating the next planned trading watchlist.
- Each signed-in user can mark additional exchange holidays in the Market holiday calendar. The next-day action skips those marked dates as well.
- This is a personal holiday override, not an automatically synchronized official NSE/BSE holiday feed. Update it when an exchange announces a special holiday or trading session.

### Responsive layout
- Watchlist sharing, import, stock cards, result actions and controls have responsive tablet/mobile layouts.
- Loading animations have intentionally not been added in this release, as requested. The existing loading indicators remain.

### New environment/dependency note
- Existing `server/.env` and root environment files were not edited by this feature update.
- `pdf-parse` is now listed in `package.json`; run `npm install` (not `npm ci` against an old lockfile) to refresh `package-lock.json` and install it.

## Account-to-account sharing (v2.4)

Every registered account receives a unique RECORD ID in the format `REC-123456`. Open Watchlists → Account sharing to copy your ID, send a date-range snapshot to another existing RECORD account, and use the **Received** and **Sent** tabs to review incoming/outgoing shares. Received shares are read-only snapshots. The sender can revoke an outgoing share, which removes it from the recipient inbox. Public share links remain a separate existing feature.

## RECORD v2.5 — Trading performance calendar

- The existing Calendar page colors completed trading dates by realized net P&L, or by recorded Win / Loss outcomes when numerical P&L is unavailable. No Trade-only days remain neutral, and future dates never show results.
- Calendar summaries include per-day planned stocks, trades taken, outcomes and expandable stock/trade details. Closed-trade P&L includes gross profit, gross loss and recorded charges.
- Monthly performance includes trading/result days, wins, losses, no-trade counts, net P&L, win rate, and best/worst days. Pro mode adds detailed daily and navigable weekly summaries; Basic mode keeps the daily counts and monthly net result concise.
- Dated outcomes are loaded from the existing authenticated watchlist backup API, which queries records by the verified user's ID. No new endpoint or user-supplied owner ID was added.
- Calendar date keys and month/week navigation use local dates; stored historical dates are read without UTC conversion or modification.
- Calculation coverage can be run with `node --test src/utils/calendarPerformance.test.js`.

## RECORD v2.6 — Actual details for daily stock results

- Choosing **Win** or **Loss** for a stock in Today's Stocks opens an execution form for Buy/Sell direction, actual entry and exit price, quantity/lot size, and optional charges. The form previews net P&L before saving; the calculated net result determines Win vs Loss.
- **No Trade** remains a one-click result and clears any prior actual execution values for that stock.
- Actual execution values are stored separately from planned entry, stop loss, target and quantity, and feed the Calendar's realized P&L calculations.
- The existing authenticated, date-locked result endpoint validates the execution details and stores them only on the signed-in user's watchlist item. JSON backup restore preserves these fields.

The server resolves recipients by account number and stores sender/recipient user IDs. Users cannot send to themselves or target an email address instead of a RECORD ID. Existing accounts receive an ID automatically on their next authenticated API request.
