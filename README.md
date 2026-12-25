# Employee Management System

A full-stack employee management system built with the **MERN** stack (**M**ongoDB, **E**xpress, **R**eact, **N**ode.js) and **Tailwind CSS**. It gives an organisation one place to manage people, departments, attendance, leave, performance reviews, payroll records, documents and announcements, with role-based access for **Admin**, **HR**, **Manager** and **Employee**.

The server enforces every access rule. The React client hides actions a role cannot use, but the API never relies on the client for security.

---

## Table of contents

1. [Features](#features)
2. [Tech stack](#tech-stack)
3. [Project structure](#project-structure)
4. [Getting started](#getting-started)
5. [Demo accounts](#demo-accounts)
6. [Environment variables](#environment-variables)
7. [NPM scripts](#npm-scripts)
8. [Roles and permissions](#roles-and-permissions)
9. [API overview](#api-overview)
10. [Validation](#validation)
11. [Data model](#data-model)
12. [Security notes](#security-notes)
13. [Tests](#tests)
14. [Limitations and design choices](#limitations-and-design-choices)
15. [Troubleshooting](#troubleshooting)

---

## Features

### Authentication and account

- Sign in with email and password. Sessions use a signed JWT stored in an **httpOnly cookie** (`ems_token`), so tokens are never readable by client scripts.
- Clear session error codes (`SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `INVALID_SESSION`) that the client uses to send the user back to the sign-in page.
- Changing a password revokes all other sessions (token version check) while keeping the current session.
- Profile page: update your own name and email, and change your password.
- Deactivated or archived accounts lose access immediately.

### Role-based dashboards

Each role gets a dashboard built from real stored records:

- **Admin / HR:** headcount (total, active, probation, on leave, archived), headcount by department, today's attendance, pending leave, upcoming leave, and recent audit activity.
- **Manager:** team size and status, pending leave for direct reports, upcoming team leave, team attendance today, review drafts to finish, and team audit activity.
- **Employee:** today's attendance with clock in/out, pending leave, approved days by type, upcoming leave, attendance this month, reviews waiting for acknowledgement, document count and announcements.

### Employees

- Directory with search (name, employee ID, email), filter (department, job title, employment status, archived), sort, and pagination.
- Create, view, edit, archive and restore employee records.
- Private fields (phone, address, date of birth, emergency contact) are visible only to Admin/HR, the employee themselves, and their direct manager.
- Employees see a basic directory of current colleagues and can edit only their own contact details.
- Circular reporting lines and self-management are blocked.
- Archiving an employee terminates the record and deactivates any linked login account.

### Organisation

- Departments and job titles with create, edit, activate/deactivate and delete (delete is blocked while records still use them).

### Attendance

- Employees clock in and out once per day.
- Incomplete entries (missing clock-out) are flagged.
- Admin/HR can add manual records and correct existing ones. Every correction requires a reason and keeps a full before/after history.
- Lists are scoped by role: employees see their own, managers see their team, Admin/HR see everything.

### Leave

- Employees submit leave requests (annual, sick, casual, unpaid, parental, other) with automatic calendar-day calculation.
- Overlapping requests for the same employee are rejected.
- Employees can withdraw pending requests.
- Direct managers, HR and admins approve or reject with an optional note. Nobody can decide their own request.
- Lists are scoped by role, and managers see their team plus their own requests.

### Performance reviews

- Admin/HR manage review cycles (draft, active, closed).
- Managers write reviews for their direct reports; Admin/HR can write reviews for anyone. The reviewer defaults to the manager and cannot be set to the employee themselves.
- Flow: `draft` → `submitted` → `acknowledged` (by the employee) → `completed`.
- Drafts are hidden from the employee. Once acknowledged, a review is locked for the reviewer except to mark it complete.
- Closed cycles do not accept new reviews, and cycles with reviews cannot be deleted.

### Payroll (recordkeeping)

- Admin/HR record pay periods with gross pay, itemised deductions, currency, pay date and notes.
- Net pay and total deductions are calculated from the amounts entered. **No tax is calculated.**
- Duplicate records for the same employee and pay period are rejected, and deductions cannot exceed gross pay.
- Employees can view only their own payroll records. Managers have no payroll access.

### Documents

- Admin/HR manage document metadata and can attach a PDF, DOCX, PNG or JPEG file (size limit set by `MAX_UPLOAD_MB`).
- Each document has an audience (roles) and, optionally, an owner (employee). The owner and the allowed roles can see and download it.
- New file attachments are stored in MongoDB with their document records, so they survive server restarts and serverless instances.

### Announcements

- Admin/HR publish announcements to selected roles, with priority, pinning, optional scheduling (`publishAt`) and expiry (`expiresAt`).
- Users see only active, in-window announcements addressed to their role. Admin/HR see all announcements.

### Users and roles (Admin only)

- Create accounts, change roles, deactivate/reactivate accounts, reset passwords, and link accounts to employee records.
- Safety guards: admins cannot demote or deactivate themselves, and an employee record can be linked to only one account.
- HR can read the user list so they can choose reviewers, but cannot change anything.

### Audit log

- Important actions are recorded: sign-in and password changes, employee create/update/archive/restore, attendance corrections, leave decisions, payroll changes, review changes, user and role changes, announcement changes and more.
- Admin/HR can search and filter the log by entity type, action and date.

### UI

- Responsive layout with a collapsible sidebar, page headers, cards, tables, badges and modals.
- Accessible forms with labels, inline validation messages, error summaries and server error merging.
- Every list has loading, error and empty states; destructive actions ask for confirmation.
- Toast notifications for success and failure.
- Login page includes demo-account buttons that fill the sign-in form.

---

## Tech stack

| Layer | Technology |
| --- | --- |
| Front end | React 19, TypeScript, Vite 8, Tailwind CSS v4, React Router 7, lucide-react icons |
| Back end | Node.js, Express 5, TypeScript, Mongoose 9, Zod 4, JWT (jsonwebtoken), bcryptjs, multer, helmet, cookie-parser, cors |
| Database | MongoDB (local, Atlas, or the bundled in-memory helper for development) |
| Shared | `@ems/shared` workspace with Zod schemas, constants and inferred types used by both client and server |
| Tests | Vitest, Supertest, mongodb-memory-server |
| Tooling | npm workspaces, tsx, concurrently, TypeScript 5.9 |

---

## Project structure

```
Manage-employees-system/
├── package.json              # workspaces + root scripts
├── shared/                   # @ems/shared package (Zod schemas, constants, types)
│   └── src/index.ts
├── server/                   # @ems/server (Express API)
│   ├── src/
│   │   ├── config/           # env parsing, database connection
│   │   ├── lib/              # errors, http helpers, permissions, dates, serializers, audit
│   │   ├── middleware/       # auth, validation, upload, error handling
│   │   ├── models/           # Mongoose models (11 collections)
│   │   ├── routes/           # REST routes per resource
│   │   ├── scripts/          # seed, create-admin, local-db
│   │   ├── app.ts            # Express app factory (used by server and tests)
│   │   └── index.ts          # server entry point
│   ├── tests/                # Vitest + Supertest test suite
│   ├── vitest.config.ts
│   └── .env.example
├── client/                   # @ems/client (React + Vite)
│   ├── src/
│   │   ├── components/       # layout, UI kit, clock card
│   │   ├── context/          # auth and toast providers
│   │   ├── hooks/            # data fetching hook
│   │   ├── lib/              # API client, validation helpers, class names
│   │   └── pages/            # 16 pages (dashboard, employees, attendance, leave, ...)
│   ├── vite.config.ts        # dev proxy /api -> http://127.0.0.1:5000
│   └── .env.example
└── README.md
```

`@ems/shared` is compiled to `shared/dist` by `tsc`. Root scripts build it automatically before running, typechecking or testing. If you edit `shared/src/index.ts`, run `npm run build -w @ems/shared` (or any root script) before restarting the server or client.

---

## Getting started

### Prerequisites

- **Node.js 20.19 or newer** and npm (workspaces are used).
- A MongoDB database. Choose one:
  - **MongoDB Atlas** (cloud) — paste the connection string into `server/.env`.
  - **Local MongoDB** on `mongodb://127.0.0.1:27017/ems`.
  - **Built-in local helper** — run `npm run dev:db`. It starts a MongoDB instance on port 27017 using `mongodb-memory-server` and stores data in `server/.data/mongo`, so the data survives restarts. It downloads a MongoDB binary on first use.

### 1. Install dependencies

```bash
npm install
```

### 2. Configure the server

```bash
cp server/.env.example server/.env
```

Then edit `server/.env`:

- Set `MONGODB_URI` to your MongoDB connection string.
  - Atlas example: `mongodb+srv://USER:PASSWORD@cluster0.example.mongodb.net/ems?retryWrites=true&w=majority`
  - If the URI has no database path, the server adds `/ems` automatically.
- Set `JWT_SECRET` to a long random value (at least 16 characters):

  ```bash
  node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
  ```

- Keep `COOKIE_SECURE=false` for local HTTP. Set it to `true` when the API runs behind HTTPS.
- `CLIENT_ORIGIN` must list the browser origins that call the API (default: `http://localhost:5173,http://127.0.0.1:5173`).

`server/.env` is git-ignored. Never commit real credentials. Only `.env.example` files belong in the repository.

### 3. Optional: configure the client

The default client setup uses the Vite dev proxy (`/api` → `http://127.0.0.1:5000`), so no client `.env` file is needed for local development. For a separate deployment, copy `client/.env.example` to `client/.env` and set:

```
VITE_API_BASE_URL=https://your-api.example.com/api
VITE_MAX_UPLOAD_MB=5
```

### Deploy to Vercel

The root `vercel.json` deploys the Express API and the built Vite client together on one origin. Set these variables in the Vercel project settings for Preview and Production:

- `MONGODB_URI`: a MongoDB connection string reachable from Vercel.
- `JWT_SECRET`: a random secret at least 16 characters long.
- `COOKIE_SECURE=true` for HTTPS sessions.
- `VITE_API_BASE_URL=/api` and `VITE_MAX_UPLOAD_MB=3` for the client build. The server uses a 3 MB upload limit on Vercel by default.

Then deploy with `vercel --prod`. The first administrator must already exist in the configured database or be created with `npm run create-admin` while targeting that same database. Do not run the demo seed script against production data.

### 4. Create the first administrator

Either seed the demo data (step 5) or create an admin account directly:

```bash
npm run create-admin -- --name "Jane Doe" --email jane@example.com --password "StrongPass123"
```

You can also set `ADMIN_NAME`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `server/.env` and run `npm run create-admin` without flags. The script refuses to create a second admin with the same email and validates the password strength.

### 5. Optional: seed demo data

```bash
npm run seed
```

> **Warning:** the seed script **wipes the target database** before inserting data. Use it only on a development database. You can change the demo administrator with `SEED_ADMIN_NAME`, `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`.

The seed creates 6 departments, 16 job titles, 30 employees, 4 login accounts, leave requests (pending, approved and past), about a year of attendance records, 2 review cycles with reviews in several states, several months of payroll records, documents and announcements, plus audit log entries.

### 6. Start the app

```bash
npm run dev
```

This builds `@ems/shared` and starts both servers:

| Service | URL |
| --- | --- |
| API | `http://127.0.0.1:5000` (health check: `/api/health`) |
| Client | `http://localhost:5173` (or `http://127.0.0.1:5173`) |

Open the client URL and sign in.

If you use the built-in database helper, start it first in a separate terminal:

```bash
npm run dev:db
```

### 7. Production build (optional)

```bash
npm run build        # builds shared, server and client
npm run start        # starts the compiled API from server/dist
npm run preview:client  # serves the built client locally
```

Set `VITE_API_BASE_URL` and `CLIENT_ORIGIN` for your deployed domains, and enable `COOKIE_SECURE=true` on HTTPS.

---

## Demo accounts

The seed script creates these accounts (change or remove them before any real use):

| Role | Email | Password | Linked employee |
| --- | --- | --- | --- |
| Admin | `admin@example.com` | `Admin@12345` | none |
| HR | `hr@example.com` | `Hr@12345` | Priya Nair, HR Manager |
| Manager | `manager@example.com` | `Manager@12345` | Maya Rodriguez, Engineering Manager |
| Employee | `employee@example.com` | `Employee@12345` | Ethan Walker, Software Engineer (reports to Maya) |

The Employee demo account has an upcoming approved annual leave request, a pending casual request, past leave, and a submitted review waiting for acknowledgement, so the main flows can be tried immediately.

---

## Environment variables

### Server (`server/.env`)

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NODE_ENV` | no | `development` | `development`, `test` or `production` |
| `PORT` | no | `5000` | API port |
| `HOST` | no | `127.0.0.1` | Bind address |
| `MONGODB_URI` | yes | — | MongoDB connection string (`/ems` is added when the URI has no database path) |
| `JWT_SECRET` | yes | — | Signing secret, **at least 16 characters**; the server refuses to start without it |
| `JWT_EXPIRES_IN` | no | `8h` | Session lifetime (for example `30m`, `8h`, `7d`) |
| `CLIENT_ORIGIN` | no | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated allowed browser origins (cookies enabled) |
| `COOKIE_SECURE` | no | `false` | `true` sets the `Secure` cookie flag (needs HTTPS) |
| `UPLOAD_DIR` | no | `uploads` | Location used to read or remove older files created by the former disk based storage |
| `MAX_UPLOAD_MB` | no | `5` locally, `3` on Vercel | Maximum upload size in megabytes (1–10) |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | no | — | Optional inputs for `npm run create-admin` |
| `SEED_ADMIN_NAME`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | no | demo admin | Optional overrides for the seeded administrator |
| `LOCAL_DB_PORT` | no | `27017` | Port used by `npm run dev:db` |

### Client (`client/.env`)

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `VITE_API_BASE_URL` | no | `/api` | API base URL. Keep `/api` for the Vite dev proxy and same-origin Vercel deploys; set a full URL for separate deployments |
| `VITE_MAX_UPLOAD_MB` | no | `5` locally, `3` on Vercel | Client-side attachment size limit; keep it in sync with `MAX_UPLOAD_MB` |

Cookies are sent with credentials on every request. If the client and API run on different sites in production, both `CLIENT_ORIGIN` and `COOKIE_SECURE` must match your HTTPS setup.

---

## NPM scripts

Run these from the repository root.

| Script | What it does |
| --- | --- |
| `npm run dev` | Builds `@ems/shared` and starts the API (tsx watch) and client (Vite) together |
| `npm run dev:db` | Starts a local MongoDB instance on port 27017 with data stored in `server/.data/mongo` |
| `npm run build` | Builds shared, server (tsc → `server/dist`) and client (tsc + Vite → `client/dist`) |
| `npm run start` | Starts the compiled API (`server/dist/index.js`) |
| `npm run preview:client` | Serves the built client locally |
| `npm run seed` | Wipes the target database and loads demo data. **Destructive.** |
| `npm run create-admin -- --name ... --email ... --password ...` | Creates the first administrator account |
| `npm test` | Builds shared and runs the server test suite with Vitest |
| `npm run typecheck` | Typechecks shared, server and client without emitting files |

Workspace scripts are also available, for example `npm run build -w @ems/shared`, `npm run test -w @ems/server`, `npm run typecheck -w @ems/client`.

---

## Roles and permissions

`✓` = allowed, `–` = not allowed, `own` = only the user's own records, `team` = only direct reports, `direct` = only direct reports plus own records.

| Capability | Admin | HR | Manager | Employee |
| --- | --- | --- | --- | --- |
| Role dashboard | ✓ | ✓ | ✓ (team) | ✓ (own) |
| Employee directory | ✓ (full) | ✓ (full) | team (basic list, full direct report profiles) | basic directory |
| View employee private fields (phone, address, DOB, emergency contact) | ✓ | ✓ | team | own |
| Create / edit / archive / restore employees | ✓ | ✓ | – | – |
| Edit own contact details | ✓ | ✓ | ✓ | ✓ |
| Manage departments and job titles | ✓ | ✓ | – | – |
| Clock in / clock out | ✓ (if linked) | ✓ (if linked) | ✓ (if linked) | ✓ (if linked) |
| View attendance | all | all | team + own | own |
| Add manual attendance / correct attendance with history | ✓ | ✓ | – | – |
| Submit and withdraw own leave | ✓ (if linked) | ✓ (if linked) | ✓ (if linked) | ✓ (if linked) |
| Decide leave requests | ✓ (not own) | ✓ (not own) | team (not own) | – |
| View leave requests | all | all | team + own | own |
| Manage review cycles | ✓ | ✓ | – | – |
| Create / edit reviews | ✓ | ✓ | team (as reviewer) | – |
| Acknowledge own review | own | own | own | own |
| View reviews | all | all | reviews they review or (non-draft) team reviews | own non-draft reviews |
| View payroll | all | all | – | own |
| Create / edit / delete payroll records | ✓ | ✓ | – | – |
| View and download documents | according to each document's roles or ownership | according to roles/ownership | according to roles/ownership | according to roles/ownership |
| Manage documents (upload, edit, delete) | ✓ | ✓ | – | – |
| View announcements | according to audience; see all in management | see all | according to audience | according to audience |
| Manage announcements | ✓ | ✓ | – | – |
| Manage user accounts and roles | ✓ | – (read-only list for reviewer picker) | – | – |
| View audit log | ✓ | ✓ | – | – |

Accounts without a linked employee record can still use role features (for example an admin), but attendance, leave and review acknowledgement need an employee link. The API returns a clear `NO_EMPLOYEE_PROFILE` error in that case, and the employee dashboard shows a notice instead of failing.

---

## API overview

- Base path: `/api`
- Content type: JSON (document upload uses `multipart/form-data`)
- Authentication: `ems_token` httpOnly cookie, set by `POST /api/auth/login`
- All endpoints except `/api/health`, `/api/auth/login` and `/api/auth/logout` require a valid session.

### Response format

Success:

```json
{ "success": true, "data": { }, "meta": { "page": 1, "limit": 10, "total": 30, "totalPages": 3 } }
```

`meta` is present on list endpoints only.

Error:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please fix the highlighted fields.",
    "details": [{ "path": "email", "message": "Enter a valid email address" }]
  }
}
```

Common status codes: `400` bad request or invalid JSON, `401` not signed in or session invalid, `403` forbidden, `404` not found, `409` conflict (duplicates, overlapping leave, already decided, locked review), `413` file too large, `422` validation failed, `500` unexpected error.

Common error codes: `UNAUTHENTICATED`, `INVALID_SESSION`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `ACCOUNT_DISABLED`, `INVALID_CREDENTIALS`, `FORBIDDEN`, `VALIDATION_ERROR`, `NOT_FOUND`, `DUPLICATE_EMPLOYEE_ID`, `DUPLICATE_EMAIL`, `EMAIL_TAKEN`, `EMPLOYEE_ALREADY_LINKED`, `LEAVE_OVERLAP`, `ALREADY_DECIDED`, `NOT_PENDING`, `CANNOT_REVIEW_OWN`, `SELF_UPDATE_FIELDS`, `ALREADY_CLOCKED_IN`, `ALREADY_CLOCKED_OUT`, `NO_OPEN_ATTENDANCE`, `ATTENDANCE_EXISTS`, `NO_CHANGES`, `PAYROLL_EXISTS`, `REVIEW_EXISTS`, `REVIEW_LOCKED`, `ACKNOWLEDGE_ONLY`, `CYCLE_CLOSED`, `CYCLE_HAS_REVIEWS`, `INVALID_FILE_TYPE`, `FILE_TOO_LARGE`, `CANNOT_MODIFY_SELF`, `NO_EMPLOYEE_PROFILE`.

### Endpoints

| Resource | Endpoints |
| --- | --- |
| Health | `GET /api/health` |
| Auth | `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `PATCH /api/auth/profile`, `POST /api/auth/change-password` |
| Dashboard | `GET /api/dashboard` (shape depends on role) |
| Users (admin) | `GET /api/users`, `GET /api/users/options`, `POST /api/users`, `PATCH /api/users/:id`, `DELETE /api/users/:id` (deactivate), `POST /api/users/:id/reset-password` |
| Employees | `GET /api/employees`, `GET /api/employees/options`, `GET /api/employees/:id`, `POST /api/employees`, `PATCH /api/employees/:id`, `POST /api/employees/:id/archive`, `POST /api/employees/:id/restore` |
| Departments | `GET /api/departments`, `POST /api/departments`, `PATCH /api/departments/:id`, `DELETE /api/departments/:id` |
| Job titles | `GET /api/job-titles`, `POST /api/job-titles`, `PATCH /api/job-titles/:id`, `DELETE /api/job-titles/:id` |
| Attendance | `GET /api/attendance`, `POST /api/attendance/clock-in`, `POST /api/attendance/clock-out`, `POST /api/attendance/manual`, `PATCH /api/attendance/:id` (correction with reason) |
| Leave | `GET /api/leave`, `GET /api/leave/:id`, `POST /api/leave`, `POST /api/leave/:id/withdraw`, `POST /api/leave/:id/decision` |
| Review cycles | `GET /api/review-cycles`, `POST /api/review-cycles`, `PATCH /api/review-cycles/:id`, `DELETE /api/review-cycles/:id` |
| Reviews | `GET /api/reviews`, `GET /api/reviews/:id`, `POST /api/reviews`, `PATCH /api/reviews/:id`, `DELETE /api/reviews/:id` |
| Payroll | `GET /api/payroll`, `GET /api/payroll/:id`, `POST /api/payroll`, `PATCH /api/payroll/:id`, `DELETE /api/payroll/:id` |
| Documents | `GET /api/documents`, `GET /api/documents/:id`, `GET /api/documents/:id/download`, `POST /api/documents`, `PATCH /api/documents/:id`, `DELETE /api/documents/:id` |
| Announcements | `GET /api/announcements`, `POST /api/announcements`, `PATCH /api/announcements/:id`, `DELETE /api/announcements/:id` |
| Audit log | `GET /api/audit-logs` (admin/HR; filter by `search`, `entityType`, `action`, `from`, `to`) |

List endpoints support `page` and `limit` and resource-specific filters. The exact query parameters are defined in `shared/src/index.ts` and validated on the server.

Example requests (cookie jar keeps the session):

```bash
# Sign in
curl -c cookies.txt -H "Content-Type: application/json" \
  -d '{"email":"admin@example.com","password":"Admin@12345"}' \
  http://127.0.0.1:5000/api/auth/login

# Dashboard
curl -b cookies.txt http://127.0.0.1:5000/api/dashboard

# Employee search with pagination
curl -b cookies.txt "http://127.0.0.1:5000/api/employees?search=ethan&limit=5"
```

---

## Validation

- All request bodies and query strings are validated on the server with Zod schemas from `@ems/shared`. Invalid input returns `422` with per-field messages.
- The client reuses the **same schemas** before submitting, then merges any server field errors into the form. Client validation is a convenience; the server is the source of truth.
- Business rules beyond field validation live in the route handlers: uniqueness checks, reporting-line cycles, leave overlap detection, attendance rules, review status transitions, payroll totals, and archive side effects.
- Partial update schemas do not inject default values, so `PATCH` requests change only the fields they send. Cross-field rules (for example period end after period start, deductions within gross pay) are re-checked on the server against the merged record.
- MongoDB unique indexes back up the duplicate checks for employee ID, email, user email, attendance per employee and day, leave duplicates where relevant, reviews per cycle/employee/reviewer, and payroll per employee and period.

---

## Data model

| Collection | Main fields | Notes |
| --- | --- | --- |
| `users` | name, email, passwordHash, role, employee, isActive, tokenVersion, lastLoginAt | `tokenVersion` revokes sessions; `employee` is optional |
| `employees` | employeeId, firstName, lastName, email, phone, address, department, jobTitle, manager, employmentStatus, hireDate, dateOfBirth, emergencyContact, archivedAt | Unique `employeeId` and `email` |
| `departments` | name, description, head, isActive | `head` references an employee |
| `jobtitles` | title, description, isActive | |
| `attendances` | employee, date, clockIn, clockOut, status, isIncomplete, notes, corrections[] | One record per employee per day; corrections keep before/after snapshots, reason, actor and time |
| `leaverequests` | employee, type, startDate, endDate, days, reason, status, reviewer, reviewedAt, decisionNote, withdrawnAt | Dates are stored as `YYYY-MM-DD`; days are calendar days inclusive |
| `reviewcycles` | name, description, startDate, endDate, status | `draft`, `active`, `closed` |
| `performancereviews` | cycle, employee, reviewer, goals[], overallRating, strengths, areasForImprovement, comments, status, submittedAt, acknowledgedAt | Unique per cycle, employee and reviewer |
| `payrollrecords` | employee, periodStart, periodEnd, payDate, grossPay, deductions[], totalDeductions, netPay, currency, notes | Amounts rounded to 2 decimals |
| `documents` | title, description, category, employee, allowedRoles[], issueDate, expiryDate, file, uploadedBy | `file` holds original name, stored name, MIME type and size |
| `announcements` | title, body, audienceRoles[], priority, pinned, publishAt, expiresAt, isActive, author | |
| `auditlogs` | actor, actorName, actorRole, action, entityType, entityId, summary, metadata, createdAt | Append-only |

Dates such as hire date and leave dates are stored as day strings (`YYYY-MM-DD`) to avoid timezone shifts. Attendance times are stored as timestamps.

---

## Security notes

- Passwords are hashed with bcrypt. Password hashes are never returned by any endpoint.
- The session JWT is sent only in an httpOnly, SameSite=Lax cookie; `Secure` is enabled with `COOKIE_SECURE=true`.
- `helmet` sets security headers. CORS allows only the origins in `CLIENT_ORIGIN` and sends credentials.
- Authorization is checked inside every route handler, not just by role middleware. Examples:
  - Employees cannot read or edit another employee's record, payroll, leave, attendance or reviews by changing an ID in the URL.
  - Managers can access only their direct reports for employee profiles, leave decisions, attendance lists and reviews.
  - Review drafts are hidden from the reviewed employee until submission.
  - Nobody can approve their own leave.
- Uploads check the MIME type and extension against an allow list and enforce `MAX_UPLOAD_MB`. New file data is stored in MongoDB, while original names are only used in safe attachment responses.
- Login failures return the same error for unknown email and wrong password.
- Disabling an account or changing a password invalidates existing sessions immediately.

---

## Tests

The server test suite uses **Vitest**, **Supertest** and **mongodb-memory-server**, so it needs no running database and never touches your development data.

```bash
npm test
```

The first run downloads a MongoDB binary into `server/.data/test-binaries` (git-ignored). Later runs reuse it. If your network blocks the download, run the tests once with access to the download, or pre-place the binary in that folder.

Test files in `server/tests/`:

| File | Covers |
| --- | --- |
| `auth.test.ts` | Login, logout, cookie flags, generic credential errors, validation, expired/invalid sessions, disabled accounts, profile update with duplicate email check, password change with session revocation and audit entry |
| `employees.test.ts` | Employee creation by HR, duplicate ID and email protection (case-insensitive), server validation, pagination/search/filter/sort, basic directory fields for employees, profile access for employees/managers/HR, self-service field restrictions, circular reporting lines, archive/restore with linked-account deactivation, admin-only user creation |
| `leave.test.ts` | Submit with day calculation, overlap detection and adjacent dates, date and reason validation, manager approval with note and audit entry, self-approval and unrelated-user blocks, withdraw rules, role-scoped lists and single-request access, 404 handling |
| `access.test.ts` | Attendance clock in/out and incomplete flags, manual entries and duplicates, corrections with history and audit, attendance scoping, payroll calculation and validation, payroll access rules, review visibility (draft privacy), acknowledgement and locking, cycle rules, document upload validation and role visibility, announcements audience and scheduling, user and role management with self-protection, audit log access, dashboard shapes per role, error format |

Shared helpers live in `server/tests/helpers.ts` and environment setup in `server/tests/setup.ts`. Each test file gets a fresh in-memory database and a realistic set of employees and users (admin, HR, manager, two engineers reporting to the manager, and a sales employee outside the manager's team).

The suite ends with **47 passing tests** across the four files.

---

## Limitations and design choices

- **Payroll is recordkeeping only.** Net pay is gross pay minus itemised deductions. No income tax, social contributions, overtime or statutory rules are calculated.
- **Leave uses calendar days.** Weekends and public holidays are counted; there is no working-day calendar and no leave balance enforcement (balances are shown as approved days this year, not as entitlements).
- **One attendance record per employee per day.** Multiple shifts per day are not supported. Incomplete records (no clock-out) are flagged for follow-up.
- **Document attachment bytes are stored in MongoDB** along with their metadata. Include the MongoDB database in backups; older disk based attachments still need their original `UPLOAD_DIR` files.
- **Archive behaviour:** archiving sets the employee to `terminated` and deactivates the linked login account. Restoring reactivates the employee record but does not automatically reactivate the login; an administrator must enable the account again.
- **Manager scope is direct reports only.** There is no recursive organisation hierarchy. Circular reporting lines are blocked, but deeper hierarchies are not displayed as a tree.
- **Hard deletes** are available for departments, job titles, payroll records, documents and announcements (with guards where references exist). Employees and users are archived/deactivated instead of deleted, so history stays intact.
- **Demo data:** the seed script wipes its target database. Never run it against production data.
- **Local database helper** (`npm run dev:db`) is intended for development only. It stores data in `server/.data/mongo` on one machine.
- **No email notifications.** Leave decisions, review submissions and password resets happen in the app only.
- **Single-factor authentication.** There is no SSO, two-factor login or "forgot password" email flow; administrators reset passwords through the Users page.
- **Rate limiting** is not built in. Add a reverse-proxy rate limit or middleware before exposing the API publicly.
- **The Vite dev proxy** forwards `/api` to `http://127.0.0.1:5000`. Change `client/vite.config.ts` if you run the API on another port.

---

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Server exits with an env error | Make sure `server/.env` exists and `JWT_SECRET` has at least 16 characters. |
| `MongoServerSelectionError` or connection timeout | Check `MONGODB_URI`. For Atlas, allow your IP address in the cluster network settings. For local use, start `npm run dev:db` or your own MongoDB. |
| Signed in, but requests return `401` | Cookies are not reaching the API. Use `http://localhost:5173` or `http://127.0.0.1:5173` to match `CLIENT_ORIGIN`, and keep `VITE_API_BASE_URL=/api` in development. |
| `SESSION_EXPIRED` right after sign-in | The client machine clock is wrong, or `JWT_EXPIRES_IN` is very short. |
| Tests fail while downloading MongoDB | The first `npm test` needs network access to fetch the test binary into `server/.data/test-binaries`. |
| Upload returns `413 FILE_TOO_LARGE` or `400 INVALID_FILE_TYPE` | The file exceeds `MAX_UPLOAD_MB` or its extension and MIME type do not match an allowed PDF, DOCX, PNG or JPEG file. |
| Client typecheck fails after editing shared code | Run `npm run build -w @ems/shared` first; root scripts do this for you. |
| Port already in use | Change `PORT` in `server/.env`, and update the proxy target in `client/vite.config.ts` to match. |
