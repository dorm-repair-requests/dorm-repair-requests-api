|  | Passerelles Numériques Cambodia – BP 511 St. 371, PhumTropeangChhuk (BoreySorla) Sangkat Tek Thla, Khan Russey Keo, Phnom Penh info@passerellesnumeriques.org +855 (023) 99 55 00 |
| --- | --- |

API Documentation: Dorm Repair Request Tracker

JavaScript Team Project · WEP & SNAC Generation 2027

# Cover information

| **Item** | **Details** |
| --- | --- |
| Document | DormFix: API Documentation, REST API v1 |
| Class / Group | Class A · Group 01 |
| Members and roles | Soriya Mut (team lead, DevOps), Somoun Kea (back-end), Ly Ne (front-end), Sysokhreaksmey Pich (front-end) |
| Follow-up teacher | Yon Yen |
| Based on | DormFix proposal, 22 December 2026 |
| Related document | [DormFix Consolidated Requirements](./02-requirements.md) |

# 1. Overview

This is the canonical API contract for DormFix (Node.js, Express and MySQL). The front-end and back-end requirements are consolidated in [02-requirements.md](./02-requirements.md). Keep endpoint paths, field names, response shapes, and error codes consistent with this file.

| **Item** | **Value** |
| --- | --- |
| Base URL (local) | http://localhost:3000/api |
| Base URL (hosted) | https://<your-subdomain>/api (only if the hosting bonus is done) |
| Format | JSON, UTF-8. Send Content-Type: application/json. |
| Authentication | Bearer token (JWT) in the Authorization header |
| Dates | ISO 8601 in UTC, for example 2026-12-28T09:30:00Z |
| Roles | student, manager, technician; `platform_admin` is added in Phase 4 |

# 2. Conventions

## 2.1 Authentication

Log in with POST /auth/login to get a token. Send it on every other request:

Authorization: Bearer <token>

The token expires after 8 hours. Logout is done on the front-end by deleting the token.

The login request supplies a `dormSlug` because no user is authenticated yet. After login, the server loads the user's dorm from the account record and scopes every protected request from that context. Never send a `dormId` to choose the tenant. A record owned by another dorm returns 404.

New dorm managers can sign in with either the login name they chose or their verified email address. Legacy and staff login names continue to work. New public routes are rate-limited by client IP.

## 2.2 Values

Status values: Submitted, Assigned, In progress, Done.

Priority is normal or urgent. Problem type is an active category key returned by `GET /categories`; managers can add, rename, and deactivate categories.

## 2.3 Success responses

A successful call returns the data directly as JSON. A list returns an object with data and paging fields.

{

  "data": [ ],

  "page": 1,

  "limit": 20,

  "total": 57

}

## 2.4 Error responses

Every error has the same shape, so the front-end can show message to the user.

{

  "error": "VALIDATION_ERROR",

  "message": "Room number is required.",

  "fields": { "roomNumber": "Required" }

}

| **HTTP code** | **Error code** | **When** |
| --- | --- | --- |
| 400 | VALIDATION_ERROR, INVALID_VERIFICATION_TOKEN | Missing or wrong input, or an expired/reused verification link |
| 401 | UNAUTHORIZED | No token, wrong token or expired token |
| 403 | FORBIDDEN | The role is not allowed, or the request belongs to another student |
| 404 | NOT_FOUND | The record does not exist or belongs to another dorm |
| 409 | INVALID_TRANSITION, REQUEST_NOT_EDITABLE, REQUEST_NOT_DELETABLE, COST_REPORT_PENDING, COST_REPORT_ALREADY_APPROVED, COST_REPORT_ALREADY_REVIEWED, RATING_ALREADY_SUBMITTED, LOGIN_ALREADY_EXISTS, PROFILE_CHANGE_ALREADY_REVIEWED, TRIAL_ALREADY_USED, EMAIL_ALREADY_REGISTERED, PLAN_NOT_AVAILABLE | The requested action conflicts with the current resource state |
| 429 | TOO_MANY_REQUESTS | The client exceeded a public-route rate limit |
| 500 | SERVER_ERROR | Unexpected error on the server |
| 503 | PLAN_UNAVAILABLE, CONTACT_UNAVAILABLE | The free-trial plan is temporarily unavailable, or no active platform admin can receive contact messages |

# 3. Endpoint summary

| **Method** | **Route** | **Who can use it** | **Purpose** |
| --- | --- | --- | --- |
| GET | /plans | Everyone | Read active plans and prices |
| POST | /contact | Everyone | Send a contact message to active platform admins |
| POST | /signup | Everyone | Create a manager, dorm and pending trial/subscription; send an email verification link |
| GET | /signup/payments/:id/khqr | Signup payment token | Read the exact KHQR for a paid signup |
| POST | /signup/payments/:id/receipt | Signup payment token | Upload a paid-signup transaction receipt for review |
| POST | /auth/login | Everyone | Log in with the account login/email and password |
| POST | /auth/verify-email | Everyone | Verify a manager email and activate a trial |
| POST | /auth/resend-verification | Everyone | Request a new verification link without revealing account existence |
| GET | /auth/config?dorm=<slug> | Everyone | Read public settings and active categories for a dorm |
| GET | /dorms/:slug/branding | Everyone | Resolve a dorm's public login name |
| GET | /branding | Manager | Read the dorm's current branding |
| PUT | /branding | Manager | Update brand name, color, logo and background |
| GET | /auth/me | Any logged-in user | Get the current user |
| POST | /auth/change-password | Any logged-in user | Change a temporary or current password |
| GET | /users?role=technician | Manager | List active technicians for assignment |
| GET | /users | Manager | List user profiles, including inactive accounts |
| POST | /users | Manager | Create a student or technician account |
| PATCH | /users/:id | Manager | Update account name, login, room, or phone |
| PATCH | /users/:id/status | Manager | Activate or deactivate an account |
| PATCH | /users/:id/temporary-password | Manager | Reset an active account's temporary password |
| GET | /users/me/profile-change | Student | Read the latest profile change request |
| POST | /users/me/profile-change | Student | Submit or update a pending request to change name, room, or phone |
| GET | /users/profile-change-requests | Manager | List pending student profile changes |
| PATCH | /users/profile-change-requests/:id | Manager | Approve or reject a profile change |
| PUT | /users/me/photo | Any logged-in user | Upload the current user's profile photo |
| GET | /users/me/photo | Any logged-in user | Read the current user's private profile photo |
| DELETE | /users/me/photo | Any logged-in user | Remove the current user's profile photo |
| GET | /users/:id/photo | Manager | Read a user's private profile photo |
| GET | /settings | Any logged-in user | Read shared dorm settings |
| PUT | /settings | Manager | Update shared dorm settings |
| GET | /categories | Any logged-in user | List request categories |
| POST | /categories | Manager | Add a bilingual category |
| PATCH | /categories/:key | Manager | Rename or activate/deactivate a category |
| POST | /requests | Student | Create a repair request |
| GET | /requests | Student (own), staff (all) | List and search requests |
| PATCH | /requests/:id | Owner student | Edit a request while its status is within the configured edit limit |
| DELETE | /requests/:id | Owner student | Soft-delete a request while its status is within the configured delete limit |
| GET | /requests/open | Manager, technician | All requests not Done, urgent first |
| GET | /requests/:id | Owner student, staff | Get one request with history |
| GET | /requests/:id/photos/:photoId | Owner student, assigned technician, manager | Read a private request photo |
| PATCH | /requests/:id/priority | Manager | Set urgent or normal |
| PATCH | /requests/:id/assign | Manager | Assign a technician and estimated time |
| PATCH | /requests/:id/status | Assigned technician, manager | Move to In progress or Done |
| GET | /requests/:id/cost-reports | Assigned technician, manager | Read immutable cost report revisions and review history |
| POST | /requests/:id/cost-reports | Assigned technician | Submit labor and itemized material costs |
| PATCH | /requests/:id/cost-reports/:reportId/review | Manager | Approve costs or request a correction |
| GET | /reports/pending-cost-reviews | Manager | List cost reports awaiting review |
| GET | /reports/monthly?month=YYYY-MM | Manager | Summarize completed work, problems, and approved spending |
| POST | /requests/:id/confirm | Owner student | Confirm the problem is fixed |
| POST | /requests/:id/rating | Owner student | Rate the service from 1 to 5 |
| POST | /requests/:id/reopen | Owner student | Reopen a Done request |
| GET | /requests/:id/messages | Owner student, staff | List chat messages |
| POST | /requests/:id/messages | Owner student, staff | Send a chat message |
| GET | /notifications | Any logged-in user | List my notifications |
| PATCH | /notifications/:id/read | Any logged-in user | Mark a notification as read |
| GET | /platform/dashboard | Platform owner | Read aggregate dorm, subscription, payment and income totals |
| GET | /platform/dorms | Platform owner | List dorm summaries and optional status filters |
| POST | /platform/dorms | Platform owner | Create a dorm and manager, and activate a selected plan |
| GET | /platform/reports | Platform owner | Read date-filtered revenue, subscription lifecycle and plan-usage reports |
| GET | /platform/reports/export.csv | Platform owner | Export a selected platform report to CSV |
| PATCH | /platform/dorms/:id/status | Platform owner | Suspend or reactivate a dorm |
| PATCH | /platform/dorms/:id/archive | Platform owner | Reversibly archive or restore a dorm |
| GET | /platform/plans | Platform owner | Read managed plans, limits, features and prices |
| PATCH | /platform/plans/:id | Platform owner | Update plan configuration and billing-period prices |

All listed operations are registered by the Express route files. The completion-action endpoints are limited to the owner student and enforce the request state described below. Proposals outside the live route tables are not implemented.

## GET /plans

Public. Returns active plans and active billing-period prices from the database.

**Response 200**

```json
{
  "data": [{
    "code": "free_trial",
    "name": "Free trial",
    "maxStudents": 20,
    "maxTechnicians": 2,
    "trialDays": 14,
    "features": {
      "branding": true,
      "customPrimaryColor": false,
      "costReports": true,
      "exportCsv": false,
      "hidePoweredBy": false
    },
    "prices": [{ "months": 1, "priceUsd": 0 }]
  }],
  "contactEmail": null,
  "paymentUrl": null
}
```

## POST /signup

Public and rate-limited. Creates the dorm and inactive manager account, selected pending subscription and checkout payment when applicable, and email-verification token in one transaction. The manager can sign in with either the chosen `loginName` or email.

**Request body**

```json
{
  "managerName": "Taylor Manager",
  "loginName": "taylor.manager",
  "email": "taylor@example.com",
  "password": "at-least-12-characters",
  "dormName": "Maple House",
  "planCode": "pro",
  "months": 12
}
```

Passwords are 12–72 characters and at most 72 UTF-8 bytes. The server hashes the password, generates the dorm slug, and ignores any client-supplied tenant ID or price.

**Response 202**

```json
{
  "message": "Check your email to verify your address and activate your account.",
  "email": "taylor@example.com",
  "expiresInHours": 24,
  "dormSlug": "maple-house-a1b2c3d4e5f6",
  "subscriptionId": 89,
  "planCode": "free_trial",
  "months": 1
}
```

For a paid signup, the response includes a one-hour `paymentUploadToken`, `paymentId`, and `amountUsd`. Use the token as a Bearer token for the payment-specific KHQR and receipt endpoints. The signup page uses it to show the exact KHQR and upload a JPG/PNG receipt (up to 5 MB); the payment then appears in platform review. Email verification activates the manager account; the paid subscription starts only after the platform approves the receipt. Free-trial signups do not return a payment token.

The signup payment token grants access only to its payment's KHQR and receipt-upload actions. It expires after one hour; after email verification, the manager can sign in and finish receipt upload from Billing if needed.

The verification URL contains a random one-time token; only its SHA-256 hash is stored. Development prints the email to the API console. Errors include 400 for invalid input, 409 `TRIAL_ALREADY_USED` or `EMAIL_ALREADY_REGISTERED`, 409 `PLAN_NOT_AVAILABLE` for a paid plan, and 429 `TOO_MANY_REQUESTS`.

## POST /auth/verify-email

Public and rate-limited. The token expires after 24 hours and works once. Email verification activates the manager and starts a pending 14-day trial at the current UTC time when a trial was selected.

**Request body**

```json
{ "token": "64-character-hex-token" }
```

**Response 200**

```json
{
  "message": "Your email is verified. Your 14-day free trial is ready.",
  "dormSlug": "maple-house-a1b2c3d4e5f6"
}
```

An expired, invalid or already-used token returns 400 `INVALID_VERIFICATION_TOKEN`.

## POST /contact

Public and limited to five submissions per IP in 15 minutes. Requires `name` (2–100 characters), `email`, `subject` (3–150 characters) and `message` (10–5000 characters). The message is emailed to active platform-admin addresses, with the sender's email set as Reply-To. In development, the email is printed to the API console; production requires the configured SMTP service.

**Request body**

```json
{
  "name": "Casey Resident",
  "email": "casey@example.com",
  "subject": "Question about DormFix",
  "message": "Could you tell me more about the platform?"
}
```

**Response 202:** `{ "message": "Thanks for reaching out. Your message was sent to the DormFix team." }`

Invalid input returns 400, rate limiting returns 429, and no active platform admin returns 503 `CONTACT_UNAVAILABLE`.

## Password help

Dorm users cannot reset a forgotten password through a public page or API. The sign-in page and legacy `/forgot-password.html` and `/reset-password.html` URLs direct users to contact their dorm manager. Managers can issue a temporary password for an active student or technician through `PATCH /users/:id/temporary-password`; the user must change it at sign-in. Signed-in users can still change their own password through `POST /auth/change-password`.

## POST /auth/resend-verification

Public and rate-limited. Accepts an email address and, when it belongs to an account with an unverified email, invalidates older verification tokens and emails a new 24-hour link. Always returns the same response to avoid revealing account existence.

**Request body:** `{ "email": "taylor@example.com" }`

**Response 202:** `{ "message": "If an account has an unverified email, a new verification link has been sent." }`

# 4. Authentication endpoints

## POST /auth/login

Log in with a dorm slug, login name (or a manager's email address) and password. A manager must verify their email before signing in.

**Request body**

{

  "dormSlug": "demo-dorm",

  "login": "student01",

  "password": "your-password"

}

**Response 200**

{

  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",

  "user": {

    "id": 3,

    "name": "Sok Dara",

    "role": "student",

    "dormSlug": "demo-dorm",

    "roomNumber": "B-204"

  }

}

The response also includes `systemSettings` and `problemCategories` for the selected dorm.

**Errors:** 400 if a field is missing or invalid, 401 if the login, password or active dorm is wrong.

## GET /auth/me

Returns the user of the token together with that dorm's settings and categories. Use it when the page loads to check that the user is still logged in.

**Response 200**

{

  "id": 3,

  "name": "Sok Dara",

  "role": "student",

  "dormSlug": "demo-dorm",

  "roomNumber": "B-204"

}

## GET /auth/config

Public bootstrap data for the login and request forms. Requires `?dorm=<slug>` and returns that dorm's public settings, active categories, and branding (`brandName`, `primaryColor`, `logoUrl`, and `backgroundUrl`). The front end also uses this response to apply the dorm name and logo to signed-in app headers.

## GET /dorms/:slug/branding

Public login-page identity for an active dorm. Unknown or inactive slugs return 404. Phase 1 returns the configured dorm name; logo, background and custom colors are added in the branding phase.

**Response 200**

{

  "dormSlug": "demo-dorm",

  "dormName": "Demo Dorm"

}

## POST /auth/change-password

The user must provide the current or temporary password and a new password of 12 to 72 characters (72 UTF-8 bytes maximum). A successful response includes a replacement token and user profile. Manager-created accounts must change their temporary password before using other API features.

# 5. User endpoint

## GET /users?role=technician

Manager only. Returns active technicians so the manager can choose one in the assign form. Each technician includes `activeRequestCount` and `availability` (`free` when they have no unfinished assigned requests, otherwise `busy`). A manager can still assign work to a busy technician.

**Response 200**

{

  "data": [

    { "id": 8, "name": "Chea Vuthy", "role": "technician", "availability": "busy", "activeRequestCount": 2 },

    { "id": 9, "name": "Heng Sovann", "role": "technician", "availability": "free", "activeRequestCount": 0 }

  ]

}

## Manager account management

`GET /users` returns all student, technician, and manager profiles, including inactive accounts, with `profilePhotoUrl` set when a photo is available. `GET /users?role=student` or `GET /users?role=technician` returns only active users for the corresponding role (the technician list is used for assignment); `GET /users?role=manager` returns manager profiles. Managers can view profiles and photos for any listed user, but account create, edit, activate/deactivate, and password reset operations remain limited to student and technician accounts. `POST /users` creates either role with `name`, `login`, and `temporaryPassword`; students also require `roomNumber`. The optional `phoneNumber` is limited to 30 characters. Temporary passwords must be at least 12 characters, and the user is required to change it at first sign-in. `PATCH /users/:id` updates name, login, room, and phone; `PATCH /users/:id/status` accepts `{ "active": false }` to deactivate or reactivate an account, and `PATCH /users/:id/temporary-password` resets the password for an active account. Accounts are deactivated rather than deleted so request history remains intact.

## Profile photos

`PUT /users/me/photo` accepts one JPG or PNG file as multipart field `photo`; `GET` returns the current user's private image and `DELETE` removes it. The upload limit is 5 MB.

Managers can read another user's private profile image with `GET /users/:id/photo`. This endpoint requires a manager role; profile images remain inaccessible through public static URLs.

## Student profile change requests

Students can change their profile photo directly through the photo endpoints above. Name, room number, and phone changes require a manager decision; the account's current details remain in effect until approval. Phone number may be null or an empty string and is limited to 30 characters.

`GET /users/me/profile-change` returns the student's latest request or `null`.

`POST /users/me/profile-change` submits a request or replaces that student's existing pending request:

```json
{
  "name": "Sok Dara",
  "roomNumber": "B-204",
  "phoneNumber": "+855 12 345 678"
}
```

The response is `{ "data": { "id": 14, "name": "Sok Dara", "roomNumber": "B-204", "phoneNumber": "+855 12 345 678", "status": "pending", "createdAt": "2026-12-28T09:30:00.000Z" } }`. A request has `pending`, `approved`, or `rejected` status.

Managers use `GET /users/profile-change-requests` to list pending requests with current and requested values. `PATCH /users/profile-change-requests/:id` accepts `{ "decision": "approve" }` or `{ "decision": "reject" }`. Approval applies the requested name, room, and phone to the student account; rejection leaves the account unchanged. An already-reviewed request returns 409. These endpoints are role-protected; students cannot review requests and managers cannot submit student requests.

# 6. Shared settings and categories

`GET /settings` returns the dorm name and contact, default language, student edit/delete status limits, notification switch, and photo limits. A manager updates these values with `PUT /settings`. Settings apply to all users, while an individual user's language choice takes precedence over the default.

`GET /categories` returns category keys and English/Khmer labels. `POST /categories` creates a category with `labelEn`, `labelKm`, and `active`; managers use `PATCH /categories/:key` to rename or activate/deactivate one. Deactivated categories remain available for existing request history but cannot be selected for new requests.

# 7. Request endpoints

## POST /requests

Student only. Creates a request with status Submitted and priority normal.

The request accepts JSON or multipart/form-data. For multipart requests, send the same text fields and attach photos using the repeated `photos` field. The manager-configured file count and size apply, capped at five files and 5 MB each. Photos must be JPG or PNG.

{

  "roomNumber": "B-204",

  "problemType": "plumbing",

  "description": "The water tap in the bathroom is leaking."

}

| **Field** | **Type** | **Required** | **Rule** |
| --- | --- | --- | --- |
| roomNumber | string | Yes | Not empty, maximum 20 characters |
| problemType | string | Yes | plumbing, electrical, furniture, appliances, doors_locks, internet_wifi, heating_air_conditioning, or other |
| description | string | Yes | 5 to 1000 characters |
| photos | file[] | No | Within the configured count/size limits (server cap: 5 JPG or PNG files, 5 MB each) |

**Response 201**

{

  "id": 12,

  "code": "DF-0012",

  "roomNumber": "B-204",

  "problemType": "plumbing",

  "description": "The water tap in the bathroom is leaking.",

  "photos": [],
  "photoUrls": [],
  "photoUrl": null,

  "priority": "normal",

  "status": "Submitted",

  "technician": null,

  "estimatedTime": null,

  "createdAt": "2026-12-28T09:30:00Z"

}

Show code to the student as the Request ID on the confirmation screen.

**Errors:** 400 for wrong input, 401, 403 if the user is not a student.

## PATCH /requests/:id

The student who owns the request can edit it while the request status is within the manager-configured `studentEditUntil` limit. The required text fields are the same as `POST /requests`. Photos are optional and use the repeated multipart field `photos`; include `keepPhotoIds` for existing photos that should remain. The combined kept and uploaded photos must be within the configured limit (never more than five files or 5 MB per file).

**Response 200:** the updated request in the same shape as `GET /requests/:id`. A successful edit is recorded in request edit history and notifies the manager and assigned technician.

**Errors:** 400 for invalid fields or photos, 403 if the request belongs to another student, 404 if it does not exist or was already deleted, 409 `REQUEST_NOT_EDITABLE` when the configured status limit has been passed.

## DELETE /requests/:id

The student who owns the request can soft-delete it while its status is within the manager-configured `studentDeleteUntil` limit. The API records the deletion time and user; it does not physically erase the request or its history. Soft-deleted requests are excluded from active request lists and cannot be opened.

**Response 204:** no response body.

**Errors:** 403 if the request belongs to another student, 404 if it does not exist or was already deleted, 409 `REQUEST_NOT_DELETABLE` when the configured status limit has been passed.

## GET /requests/:id/photos/:photoId

Returns one uploaded image. Requires a bearer token. Students can view only photos for their own requests; technicians can view only photos for requests assigned to them; managers can view any request photo. Photos are not served from a public static directory.

## GET /requests

A student gets only their own requests. Staff get all requests. Results are newest first.

**Query parameters (all optional)**

| **Parameter** | **Example** | **Meaning** |
| --- | --- | --- |
| q | B-204, DF-0012, plumbing | Search in room number, Request ID and problem type |
| status | In progress | Filter by status |
| priority | urgent | Filter by priority |
| problemType | electrical | Filter by problem type |
| page | 1 | Page number, default 1 |
| limit | 20 | Items per page, default 20, maximum 100 |

**Response 200**

{

  "data": [

    {

      "id": 12,

      "code": "DF-0012",

      "roomNumber": "B-204",

      "problemType": "plumbing",

      "description": "The water tap in the bathroom is leaking.",

      "priority": "normal",

      "status": "Assigned",

      "technician": { "id": 8, "name": "Chea Vuthy" },

      "estimatedTime": "2026-12-29T10:00:00Z",

      "createdAt": "2026-12-28T09:30:00Z",

      "updatedAt": "2026-12-28T11:05:00Z",

      "hasUnreadMessage": false

    }

  ],

  "page": 1,

  "limit": 20,

  "total": 1

}

## GET /requests/open

Manager and technician. Returns every request that is not Done, with urgent first and then the oldest first. The manager sees all open requests. A technician sees only the open requests assigned to them. This is the page that stops requests from being forgotten.

Optional query parameter: `priority=urgent` or `priority=normal` filters the open list by priority. `page` and `limit` use the same paging rules as GET /requests.

**Response 200:** same list shape as GET /requests.

## GET /requests/:id

Returns one request with status, edit, and assignment history. Assignment history entries use `type: "assignment"` and include the technician name, manager, and timestamp. A student can open only their own request; a technician can open only requests assigned to them. Managers can open any request.

**Response 200**

{

  "id": 12,

  "code": "DF-0012",

  "student": { "id": 3, "name": "Sok Dara" },

  "roomNumber": "B-204",

  "problemType": "plumbing",

  "description": "The water tap in the bathroom is leaking.",

  "photos": [
    { "id": 31, "url": "/api/requests/12/photos/31", "mimeType": "image/jpeg", "sortOrder": 1 }
  ],

  "photoUrls": ["/api/requests/12/photos/31"],

  "photoUrl": "/api/requests/12/photos/31",

  "priority": "urgent",

  "status": "In progress",

  "technician": { "id": 8, "name": "Chea Vuthy" },

  "estimatedTime": "2026-12-29T10:00:00Z",

  "confirmedByStudent": false,

  "rating": null,

  "history": [

    { "type": "status", "status": "Submitted", "changedBy": "Sok Dara", "changedAt": "2026-12-28T09:30:00Z", "note": null },

    { "type": "assignment", "technicianName": "Chea Vuthy", "changedBy": "Dorm Manager", "changedAt": "2026-12-28T11:05:00Z" },

    { "type": "status", "status": "In progress", "changedBy": "Chea Vuthy", "changedAt": "2026-12-29T08:15:00Z", "note": null }

  ],

  "createdAt": "2026-12-28T09:30:00Z",

  "updatedAt": "2026-12-29T08:15:00Z"

}

**Errors:** 403 if a student opens another student's request or a technician opens a request not assigned to them, 404 if the id does not exist.

## PATCH /requests/:id/priority

Manager only.

{ "priority": "urgent" }

**Response 200:** the updated request (same shape as GET /requests/:id). **Errors:** 400 if the value is not normal or urgent.

## PATCH /requests/:id/assign

Manager only. Gives the request to a technician and moves the status from Submitted to Assigned. The student and assigned technician get an `assigned` notification. The manager can call it again to change the technician or the estimated time.

{

  "technicianId": 8,

  "estimatedTime": "2026-12-29T10:00:00Z"

}

**Response 200:** the updated request. **Errors:** 400 if technicianId is not a technician, 409 if the request is already Done.

## PATCH /requests/:id/status

The assigned technician or the manager. Moves the request forward one step. The student gets a notification.

{ "status": "In progress" }

Allowed changes:

| **From** | **To** | **Note** |
| --- | --- | --- |
| Assigned | In progress | The technician starts the work |
| In progress | Done | The technician finishes the work |

Submitted to Assigned is done only with /assign, because a technician is needed. Any other change returns 409 INVALID_TRANSITION.

**Response 200:** the updated request.

Moving a request to Done requires a submitted cost report. If the manager requested changes, the technician must submit a corrected revision first. The manager may review a pending report after the request is Done.

## Cost reports and reviews

### POST /requests/:id/cost-reports

Assigned technician only. The initial report must be submitted before the request is Done. If the manager requests changes after completion, the technician can submit the corrected revision afterward. Use one currency per report (`KHR` or `USD`); corrections are new revisions and retain the earlier report and review.

```json
{
  "currency": "KHR",
  "laborAmount": 25000,
  "notes": "Replaced the leaking valve.",
  "materials": [
    { "name": "Water valve", "quantity": 1, "unitCost": 12000 },
    { "name": "Seal tape", "quantity": 2, "unitCost": 1500 }
  ]
}
```

**Response 201:** the new report ID, revision, currency, and `pending` status. A technician cannot submit another revision while a report is pending or after the latest revision is approved.

### GET /requests/:id/cost-reports

The assigned technician or a manager can read all revisions, itemized materials, totals, and manager feedback. Revisions are returned newest first.

### PATCH /requests/:id/cost-reports/:reportId/review

Manager only. Each report can be reviewed once. Approve:

```json
{ "decision": "approve" }
```

Request changes with an explanation:

```json
{ "decision": "changes_requested", "note": "Please include the replacement part receipt." }
```

**Response 200:** the reviewed report status (`approved` or `changes_requested`). A later correction is appended as a new revision.

## Manager reports

`GET /reports/pending-cost-reviews` returns pending reports with request, room, problem type, technician, and total.

`GET /reports/monthly?month=2026-12&page=1&limit=20` groups completed requests by `completed_at`. The response includes approved labor/material/total sums separately for each currency, problem counts and approved costs by category, plus paged request rows and their latest cost status. Only the latest approved revision contributes to spending; unreviewed or changes-requested revisions do not.

## POST /requests/:id/confirm

Owner student only. Works only when the status is Done. No body.

**Response 200:** the updated request with confirmedByStudent: true. **Errors:** 403 if the request belongs to another student, 404 if it does not exist, or 409 if the request is not Done.

## POST /requests/:id/rating

Owner student only. Works only after the student has confirmed the repair.

{ "rating": 4 }

`rating` is a whole number from 1 to 5. A student may rate a confirmed, completed request once. **Response 200:** the updated request. **Errors:** 400 for a wrong number, 403 if the request belongs to another student, 404 if it does not exist, or 409 if the repair is not confirmed or already has a rating.

## POST /requests/:id/reopen

Owner student only. Works only when the status is Done. The request goes back to the open list with the status Assigned and the same technician. The manager and the assigned technician get a notification. The previous confirmation and rating are cleared, and `completed_at` is cleared so the reopened request is not counted as currently completed.

The optional `reason` field accepts up to 500 characters. It is saved in `status_history.note` and returned as `note` in the request history.

{ "reason": "The leak came back after two days." }

**Response 200:** the updated request. **Errors:** 403 if the request belongs to another student, 404 if it does not exist, or 409 if the request is not Done or has no assigned technician.

# 8. Chat message endpoints

Messages belong to one request. The owner student and manager can use them; a technician can use them only when assigned to the request. Chat remains available after the request is Done.

## GET /requests/:id/messages

Returns messages in ascending ID/time order. The chat page calls this every few seconds (polling). To get only new messages, send `after` with the last message ID already received. Example: `GET /requests/12/messages?after=40`. `after` is an optional non-negative integer; omitting it (or sending 0) returns all messages.

**Response 200**

{

  "data": [

    {

      "id": 41,

      "requestId": 12,

      "sender": { "id": 3, "name": "Sok Dara", "role": "student" },

      "text": "The leak is getting bigger. Can someone come today?",

      "createdAt": "2026-12-29T07:50:00Z"

    },

    {

      "id": 42,

      "requestId": 12,

      "sender": { "id": 8, "name": "Chea Vuthy", "role": "technician" },

      "text": "I am coming at 10:00.",

      "createdAt": "2026-12-29T07:58:00Z"

    }

  ]
}

An empty `data` array is returned when there are no messages after the cursor.

## POST /requests/:id/messages

{ "text": "Thank you, I will wait in the room." }

text is required, 1 to 500 characters. **Response 201:** the new message (same shape as one item above). A student message notifies managers and the assigned technician; a staff message notifies the student. **Errors:** 400 for empty or overlong text, 403 if the user cannot use this request, 404 if the request does not exist.

# 9. Notification endpoints

Notifications are created by the server when a request is assigned, its status changes, it is reopened, or a new chat message arrives. They are shown inside DormFix after login.

## GET /notifications

Returns the notifications of the current user, newest first. Add `?unread=true` to get only unread ones.

**Response 200**

{

  "data": [

    {

      "id": 55,

      "requestId": 12,

      "type": "status_changed",

      "text": "Your request DF-0012 is now In progress.",

      "read": false,

      "createdAt": "2026-12-29T08:15:00Z"

    }

  ]

}

type is one of assigned, status_changed, reopened, new_message.

The staff request list items include `hasUnreadMessage`, a boolean for unread chat notifications belonging to the current user.

## PATCH /notifications/:id/read

Marks one notification as read. No body.

**Response 200:** { "id": 55, "read": true }. Calling this again for an already-read notification is safe; a notification belonging to another user or a missing ID returns 404.

# 10. Example flow (for Postman and the demo)

| **Step** | **Call** | **Result** |
| --- | --- | --- |
| 1 | POST /auth/login as a student, including dormSlug | Token saved in a Postman variable |
| 2 | POST /requests | Request created, code shown |
| 3 | POST /auth/login as the manager, including dormSlug | Manager token |
| 4 | GET /requests/open | The new request is in the list |
| 5 | PATCH /requests/:id/priority | Priority is urgent |
| 6 | GET /users?role=technician, then PATCH /requests/:id/assign | Status is Assigned |
| 7 | PATCH /requests/:id/status as the technician | In progress, then Done |
| 8 | GET /notifications as the student | Notifications for each change |
| 9 | POST /requests/:id/messages as student, then as staff | Both messages appear in GET /requests/:id/messages |
| 10 | POST /requests/:id/confirm, then /rating | Request confirmed and rated |
| 11 | POST /requests/:id/reopen after rating | Request returns to Assigned; timeline includes the reopen reason |

The request completion and reopen sequence has an executable Postman collection at `backend/postman/dormfix-request-completion.postman_collection.json`. Set its `baseUrl`, `studentToken` and `requestId` variables to a Done, unconfirmed, unrated request owned by that student; run the requests in order.

# 11. Database tables used by the API

| **Table** | **Main columns** |
| --- | --- |
| dorms | id, name, unique slug, status, created_at |
| users | id, dorm_id, name, login (unique within dorm), email, email_verified_at, password_hash, role, room_number, is_active, must_change_password, profile photo metadata |
| plans | id, code, name, student/technician limits, trial_days, feature flags, active |
| plan_prices | id, plan_id, months, price_usd, active |
| subscriptions | id, dorm_id, plan_id, months, price_paid, state, starts_at, ends_at, cancel_at_period_end |
| email_tokens | id, user_id, type, token_hash, expires_at, used_at |
| payments | id, dorm_id, subscription_id, amount, method, private receipt_file, status, review details |
| dorm_branding | dorm_id, brand_name, logo_file, background_file, primary_color |
| problem_categories | dorm_id, category_key, label_en, label_km, is_active, is_builtin, sort_order |
| system_settings | id, dorm_id, dorm_name, contact details, default language, student edit/delete limits, notification and photo limits |
| requests | id, dorm_id, student_id, room_number, problem_type, description, legacy photo_path, priority, status, technician_id, estimated_time, confirmed_by_student, rating, completed_at, created_at, updated_at |
| request_photos | id, request_id, file_name, mime_type, sort_order, created_at |
| status_history | id, request_id, old_status, status, changed_by, changed_at, note |
| request_assignment_history | request_id, technician_id, assigned_by, estimated_time, assigned_at |
| request_cost_reports | request_id, revision, currency, labor_amount, supersedes_id, submitted_by, submitted_at |
| request_cost_report_items | cost_report_id, item_name, quantity, unit_cost, generated line_total |
| request_cost_reviews | cost_report_id, decision, reviewed_by, note, reviewed_at |
| messages | id, request_id, sender_id, text, created_at |
| notifications | id, dorm_id, user_id, request_id, type, text, is_read, created_at |

# 12. Notes for the team

- Enable CORS on the Express server for the front-end address, and test every route in Postman before connecting it to a page.

- Use parameterized queries with MySQL so user input cannot cause SQL injection.

- Store passwords as hashes (for example with bcrypt). Never send password_hash in any response.

- Check the role on the server for every route. Hiding a button on the page is not enough.

- Resolve tenant scope from the authenticated user for protected routes. Keep child records (photos, history, messages and cost reports) scoped through their parent request.

- The [tenant-isolation Postman collection](../backend/postman/dormfix-tenant-isolation.postman_collection.json) covers public dorm lookup, dorm-selected login and a cross-dorm request returning 404.

- The [SaaS Phase 2 Postman collection](../backend/postman/dormfix-saas-phase2.postman_collection.json) covers signup/email verification, platform login, billing, receipts and payment review. Set its local credentials and select a receipt image before running the related requests.

- Notifications, user management, profile changes, system settings, and category management are part of the current API contract and must remain documented here.

- Build the Requests routes first (create, list, get), then status and assign, then chat, then notifications.

# 13. SaaS billing API

The routes in this section are mounted under `/api`. Protected routes require `Authorization: Bearer <token>`. Dorm managers use the normal dorm login; platform owners use a separately provisioned account and the platform-login route below. All tenant operations derive the dorm from the authenticated user. Receipt files are private and are never served as static assets.

## 13.1 Live platform-owner authentication

### POST `/auth/platform-login`

Public, rate-limited. Body:

```json
{ "email": "owner@example.com", "password": "a-secure-password" }
```

Returns `200` with `{ "token": "...", "user": { "id": 1, "name": "...", "email": "...", "role": "platform_admin" } }`. Invalid credentials return `401 UNAUTHORIZED`. Provision the first account with `PLATFORM_ADMIN_NAME`, `PLATFORM_ADMIN_EMAIL`, and `PLATFORM_ADMIN_PASSWORD`, then run `npm run platform-admin:create`. Platform administrators are separate from dorm users.

## 13.2 Live manager billing and payment

### GET `/billing`

Manager. Returns current subscription (or `null`), active paid plans and their periods, up to 50 newest payments, and `paymentUrl` (an optional configured HTTPS ABA PayWay link, otherwise `null`). The checkout page generates an amount-specific KHQR when dynamic merchant settings are configured. The link and static QR image remain optional fallbacks.

```json
{
  "paymentUrl": "https://pay.ababank.com/...",
  "subscription": {
    "id": 88,
    "planCode": "pro",
    "planName": "Pro",
    "state": "active",
    "months": 12,
    "pricePaidUsd": 190,
    "startsAt": "2027-01-15T00:00:00.000Z",
    "endsAt": "2028-01-15T00:00:00.000Z",
    "cancelAtPeriodEnd": false,
    "maxStudents": 200,
    "maxTechnicians": 10,
    "features": {
      "branding": true,
      "customPrimaryColor": true,
      "costReports": true,
      "exportCsv": true,
      "hidePoweredBy": false
    },
    "activeStudents": 34,
    "activeTechnicians": 4
  },
  "plans": [],
  "payments": []
}
```

Each payment includes `id`, `planName`, `intent`, `months`, `amountUsd`, `creditUsd`, `status`, `rejectionReason`, `receiptAvailable`, and `createdAt`. Payment states are `awaiting_receipt`, `pending_review`, `approved`, and `rejected`.

### GET `/billing/khqr`

Manager. Legacy endpoint that returns the configured static KHQR image as `image/png` or `image/jpeg`, with `Cache-Control: private, no-store`. Set `KHQR_IMAGE_PATH` to a JPG or PNG file outside public static assets. Dynamic checkout uses the payment-specific endpoint below.

### GET `/billing/payments/:id/khqr`

Manager. Returns a private PNG for the specified payment, using the server-stored amount and payment ID. When dynamic account settings are configured, the QR contains the exact USD amount and expires after 30 minutes; response headers include `X-KHQR-Mode: dynamic` and `X-KHQR-Expires-At` (Unix milliseconds). Reloading or refreshing the checkout creates a fresh QR. Incomplete or invalid dynamic account settings return `503 KHQR_CONFIGURATION_INVALID`. If only `KHQR_IMAGE_PATH` is configured, the endpoint returns that static image with `X-KHQR-Mode: static`; the manager may need to enter the displayed amount in their banking app. The payment must belong to the manager's dorm and remain in `awaiting_receipt` status. Returns `404 NOT_FOUND` for a payment outside the dorm and `409 PAYMENT_NOT_AWAITING_RECEIPT` after receipt submission or review.

### POST `/billing/checkout`

Manager. JSON body:

```json
{ "planCode": "pro", "months": 12, "intent": "upgrade" }
```

`months` must be `1`, `12`, or `24`; `intent` must be `new`, `renewal`, `upgrade`, or `downgrade`. The server ignores any client-supplied amount and reads the active `plan_prices` value. `downgrade` schedules a plan change without payment and returns `status: "scheduled"` when usage fits. Upgrade credit uses the paid price and unused portion of the current paid period. Renewal is available for the current paid plan starting 30 days before its end date and through the seven-day past-due grace period. An early renewal begins after the current end date; a renewal after that date begins on approval. Upgrades bought during a trial begin when that trial ends. Other upgrades begin on approval. Checkout requires complete dynamic KHQR settings, a static QR image, or an HTTPS payment link; incomplete dynamic settings return `503 KHQR_CONFIGURATION_INVALID`. For dynamic KHQR, configure `KHQR_BAKONG_ACCOUNT_ID`, `KHQR_MERCHANT_NAME`, and `KHQR_MERCHANT_CITY`; merchant accounts also require `KHQR_MERCHANT_ID` and `KHQR_ACQUIRING_BANK`.

Success is `201`:

```json
{
  "paymentId": 201,
  "subscriptionId": 101,
  "planCode": "pro",
  "planName": "Pro",
  "months": 12,
  "intent": "upgrade",
  "listPriceUsd": "190.00",
  "creditUsd": "0.00",
  "amountUsd": "190.00",
  "status": "awaiting_receipt"
}
```

Relevant errors include `400 PLAN_UNAVAILABLE`, `400 PLAN_NOT_AN_UPGRADE`, `400 NO_PAYMENT_DUE`, `409 PAYMENT_PENDING`, `409 SUBSCRIPTION_EXISTS`, `409 RENEWAL_NOT_AVAILABLE`, and `409 UPGRADE_NOT_AVAILABLE`.

### POST `/billing/payments/:id/receipt`

Manager. Multipart form field `receipt`; exactly one JPG/PNG image, maximum 5 MiB. The signature is checked, the file receives a random name, and storage is private to the server. Only the payment's dorm can upload or retrieve it. Success is `202` with `{ "paymentId": 201, "status": "pending_review", "message": "..." }`. Another dorm's payment returns `404 NOT_FOUND`; a payment no longer awaiting a receipt returns `409 PAYMENT_NOT_AWAITING_RECEIPT`.

### GET `/billing/payments/:id/receipt`

Manager. Returns the private JPG/PNG bytes with `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`. The payment must belong to the manager's dorm; otherwise, or if no receipt exists, return `404 NOT_FOUND`.

### POST `/billing/cancel`

Manager. No request body. Schedules cancellation at the current period end and returns `{ "message": "...", "endsAt": "...", "cancelAtPeriodEnd": true }`. No refund is issued and data is retained. Repeated requests are safe. No expiry reminders are sent after cancellation is scheduled.

## 13.3 Live platform payment review

### GET `/platform/payments?status=pending_review`

Platform owner. `status` is optional; allowed values are `pending_review`, `approved`, and `rejected`. Defaults to `pending_review`; returns `{ "data": [...] }` with at most 100 rows. Each row contains payment/dorm identifiers, dorm and manager names, plan, intent, period, amount/credit, method, status, rejection reason, `receiptAvailable`, and creation time. This route does not expose dorm chats or student photos.

### GET `/platform/payments/:id/receipt`

Platform owner. Returns a private receipt image with no-store and nosniff headers. Missing payments or receipts return `404 NOT_FOUND`.

### PATCH `/platform/payments/:id`

Platform owner. JSON body:

```json
{ "status": "approved" }
```

or:

```json
{ "status": "rejected", "rejectReason": "The transfer amount does not match." }
```

Rejection reason is required and limited to 500 characters. Success is `200` with `{ "paymentId": 201, "status": "approved", "message": "..." }`. Approval activates the paid subscription; a trial upgrade starts after the trial end. Rejection closes the pending subscription and emails the manager only when their email is verified. A payment already reviewed or no longer pending returns `409 PAYMENT_ALREADY_REVIEWED`.

## 13.4 Subscription access and lifecycle

Write requests from expired/cancelled dorm subscriptions return `403 SUBSCRIPTION_READ_ONLY` after the seven-day grace period. Billing checkout, receipt upload, and cancellation remain available to managers; platform routes continue to their platform-role authorization. The daily lifecycle command is `npm run billing:process`; schedule it once per day to transition ended subscriptions, send idempotent 30/7/1-day reminders (30 days only for 12- and 24-month plans), and expire accounts after grace. Cancellation suppresses reminders. The command sends configured email, so configure SMTP or review development console output before scheduling.

## 13.5 Live dorm branding

### GET `/branding`

Manager. Returns the current dorm's `{ brandName, primaryColor, logoUrl, backgroundUrl }`. All active plans may set a brand name and images; custom primary colors require the Pro or Business plan.

### PUT `/branding`

Manager. Multipart form fields:

- `brandName`: required text, maximum 100 characters
- `primaryColor`: optional `#RRGGBB` value
- `logo`: optional single JPG/PNG, maximum 5 MiB
- `background`: optional single JPG/PNG, maximum 5 MiB

Omitted image fields preserve their existing files. Invalid MIME signatures and over-size uploads return `400 VALIDATION_ERROR`. Plans without custom-color permission receive `403 FEATURE_NOT_AVAILABLE`.

**Response 200**

```json
{
  "data": {
    "brandName": "Maple House",
    "primaryColor": "#5B45F5",
    "logoUrl": "/api/dorms/maple-house/branding/logo",
    "backgroundUrl": "/api/dorms/maple-house/branding/background"
  }
}
```

### Public branding

`GET /dorms/:slug/branding` returns `dormName`, `primaryColor`, `logoUrl`, and `backgroundUrl`. `GET /dorms/:slug/branding/logo` and `/background` serve the selected public JPG/PNG image with short public caching and `X-Content-Type-Options: nosniff`. Missing branding or images return the existing values or `404 NOT_FOUND`. Dorm login links use `login.html?dorm=<slug>`; managers can copy the link from Branding settings.

## 13.6 Live account limits and scheduled downgrades

Managers cannot create or activate a student or technician beyond the active limits of the dorm's current trial or paid plan. A limit response is `409 PLAN_LIMIT_REACHED` and includes the role, active count, limit, and `upgradeUrl`.

`POST /billing/checkout` also accepts `"intent": "downgrade"`. The target plan is checked against active account usage. The server schedules the lower plan for the end of the current period and returns `status: "scheduled"`; it does not create a payment or change the current plan immediately. Usage may not exceed the target plan at scheduling or at lifecycle processing.

The daily lifecycle command applies a scheduled downgrade only when active usage still fits the target limits. Otherwise, it clears the blocked schedule and leaves the dorm on its current plan. `GET /billing` returns `scheduledDowngrade` on the current subscription when a downgrade is queued.

Relevant downgrade errors include `409 DOWNGRADE_NOT_AVAILABLE`, `400 PLAN_NOT_A_DOWNGRADE`, and `409 PLAN_LIMIT_REACHED`.

## 13.7 Live platform dorm management

### GET `/platform/dashboard`

Platform owner. Returns aggregate dorm status counts, subscription-state counts, pending payment count, and current-month approved payment income. It does not expose tenant chats or photos.

### GET `/platform/dorms`

Platform owner. Optional `status=active|suspended|archived`. Returns at most 100 dorm summaries with manager identity, current plan/subscription, active account usage, status, and `archivedAt`. Archived dorms are hidden by default; `status=archived` lists them.

### POST `/platform/dorms`

Platform owner. Creates an active dorm, manager account, default settings/categories, and an immediately active paid-plan subscription in one transaction. This is an admin-managed complimentary activation: it does not create or approve a payment. Super Admin supplies the manager's login name and initial password; the manager must change that password at first sign-in. The manager can sign in with either the login name or email.

**Request body**

```json
{
  "dormName": "Maple House",
  "managerName": "Taylor Manager",
  "managerLogin": "taylor.manager",
  "managerEmail": "taylor@example.com",
  "managerPassword": "at-least-12-characters",
  "planCode": "pro",
  "months": 12
}
```

`months` must be `1`, `12`, or `24`; the plan must be active and not a free trial. Duplicate manager emails return `409 EMAIL_ALREADY_REGISTERED`; unavailable plans return `400 PLAN_UNAVAILABLE`.

**Response 201:** Returns `data` with the dorm ID and slug, manager login and email, plan and term, activation dates, and subscription ID. The password is hashed and is not returned by the API.

### PATCH `/platform/dorms/:id/status`

Platform owner. JSON body:

```json
{ "status": "suspended" }
```

or `{ "status": "active" }`. Suspend retains data and revokes tenant access; reactivate restores normal authentication. Unknown dorms return `404 NOT_FOUND`.

### PATCH `/platform/dorms/:id/archive`

Platform owner. JSON body:

```json
{ "archived": true }
```

Archiving suspends sign-in and hides the dorm from the default list. It preserves tenant accounts, requests, uploads, subscription history, and payment records. Set `archived` to `false` to restore the dorm; it remains suspended until Super Admin explicitly reactivates its access. The built-in `demo-dorm` cannot be archived. Missing dorms return `404 NOT_FOUND`; attempting to archive the demo dorm or repeat the current archive state returns `409`.

## 13.8 Live platform plan and price management

### GET `/platform/plans`

Platform owner. Returns active and inactive plans, limits, feature flags, trial length, and 1/12/24-month prices with active-price state.

### PATCH `/platform/plans/:id`

Platform owner. JSON body:

```json
{
  "name": "Starter Plus",
  "maxStudents": 60,
  "maxTechnicians": 4,
  "trialDays": 0,
  "active": true,
  "features": {
    "branding": true,
    "customPrimaryColor": false,
    "costReports": true,
    "exportCsv": false,
    "hidePoweredBy": false
  },
  "prices": [
    { "months": 1, "priceUsd": 10, "active": true },
    { "months": 12, "priceUsd": 100, "active": true },
    { "months": 24, "priceUsd": 180, "active": true }
  ]
}
```

Updates plan limits and feature flags and upserts the three billing-period prices. Existing subscriptions retain their already-paid price and period. Deactivating a plan removes it from public signup/checkout; deactivating a period removes that period from future checkout. The free-trial duration remains fixed at 14 days.

## 13.9 Live platform reports

### GET `/platform/reports`

Platform owner. Optional `from` and `to` query dates use `YYYY-MM-DD` in UTC. The default range is the current date and the first day of the month eleven months earlier. The end date is inclusive; the start date must not be after the end date.

Returns:

- `revenuePayments`: approved revenue and payment counts for the range, with monthly approved revenue and payment submission statuses.
- `dormSubscription`: current dorm/subscription status totals, monthly dorm and subscription growth, expiries, cancellations, and currently scheduled period-end cancellations.
- `planUsage`: one row per dorm with current plan, subscription status, active students/technicians, and their plan limits. The current plan includes subscriptions within the seven-day grace period. This is a current snapshot and is not limited by the selected date range.

The platform owner receives aggregate account usage only, never tenant chats or photos.

### GET `/platform/reports/export.csv`

Platform owner. Requires `report=revenue_payments|dorm_subscription|plan_usage`; accepts the same optional `from` and `to` dates as the JSON report. Returns a CSV attachment. Cell values are quoted and protected against spreadsheet formula injection.

Plan management remains limited to editing existing plans and their prices/features/limits, including activation and deactivation. Plan creation and deletion are not implemented.

JavaScript Team Project · WEP & SNAC Generation 2027
