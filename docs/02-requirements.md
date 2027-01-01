# DormFix Consolidated Requirements

**Version:** 2.0  
**Project:** DormFix: Dorm Repair Request Tracker  
**Scope:** Product, backend, and frontend requirements  
**Related API contract:** [03-api-documentation.md](./03-api-documentation.md)

This file consolidates the former project, backend, and frontend requirements. The existing FR-, NFR-, BE-, and FE- identifiers are retained for traceability. The API reference is the single source for endpoint paths, request/response shapes, and HTTP behavior; this file defines the product and implementation requirements.

## Contents

1. Product requirements (FR/NFR)
2. Backend requirements (BE)
3. Frontend requirements (FE)

## Resolved cross-cutting decisions

- The supported built-in problem types are plumbing, electrical, furniture, appliances, doors and locks, internet and Wi-Fi, heating and air conditioning, and other. Managers can manage bilingual categories.
- Request photos are optional JPG/PNG uploads; system settings may lower the limits, while the server caps uploads at five files and 5 MB per file.
- Students may edit or soft-delete their own requests only within manager-configured status limits. A soft-deleted request is excluded from active views but its record and history are retained.
- A technician's assigned-work home is `GET /requests/open`; `GET /requests` is the staff-wide list.
- Reopening returns a completed request to Assigned with the same technician, preserves history, records an optional reason in `status_history.note`, and clears confirmation and rating.
- Assignment notifications go to the student and assigned technician. Chat remains available after completion.
- Profile changes require manager approval. Manager account controls are view-only for manager accounts.
- The SaaS requirements below supersede first-version statements that exclude registration, email, subscriptions or billing.

---

## 1. Product requirements (FR/NFR)
### 1. Purpose

DormFix is a web app that replaces phone calls and in-person visits for dorm repair requests. Students send a request online, follow its status and chat with the staff. The dorm manager and technicians see every request in one place, so no request is lost.

The survey of 11 dorm students showed that requests are slow, lost or ignored, and that students get no update. These requirements describe what the first version must do to fix this. It must be ready for the final presentation in W1.

### 2. Scope

**In scope**

- Login for students, dorm managers, technicians and platform owners
- Dorm-manager registration, email verification and a free trial
- Multi-dorm tenancy, plan limits, subscriptions and manual KHQR payment review
- Dorm branding and a platform-owner dashboard

- Student pages: new request form, my requests list, request status page, chat, confirmation, rating and reopening

- Staff dashboard: all requests, search and filter, priority, technician assignment, status updates, staff chat

- REST API (Node.js with Express) and MySQL database

- In-app notification when a request status changes

- Postman tests for every API route

**Out of scope**

- Native mobile app (students use the web app in their phone browser)
- Inventory of spare parts
- Student-created categories; only managers can add or change request categories
- Real-time chat with WebSockets (the chat refreshes every few seconds instead)

**Bonus, only if time allows:** hosting on a cloud server with a domain and subdomain.

### 3. Users and roles

| **Role** | **Who** | **What they need** |
| --- | --- | --- |
| Student | Dorm resident | Send a repair request, check the status, chat with staff, confirm the repair, rate it or reopen it |
| Dorm manager | Dorm staff in charge | Own one dorm account, manage users and branding, see requests, and manage the subscription |
| Technician | Repair staff | See assigned requests, update status, answer students |
| Platform owner | DormFix team | Manage plans, dorm status and payment approvals; never read dorm chats or photos |

### 4. Functional requirements

Priority: **Must** = needed for the W1 demo. **Should** = do it if time allows.

#### 4.1 Accounts and login

| **ID** | **Requirement** | **Priority** |
| --- | --- | --- |
| FR-01 | A user can log in with an account and a password. | Must |
| FR-02 | Each account has one role: student, manager or technician; the platform owner role is added in SaaS Phase 4. | Must |
| FR-03 | The app shows only the pages and actions allowed for the user's role. | Must |
| FR-04 | A user can log out. | Must |

#### 4.2 Sending a request (student)

| **ID** | **Requirement** | **Priority** |
| --- | --- | --- |
| FR-05 | A student can create a repair request with a room number, an active category from the manager-controlled category list (initially plumbing, electrical, furniture, appliances, doors and locks, internet and Wi-Fi, heating and air conditioning, or other), and a description. | Must |
| FR-06 | A student can attach up to five JPG or PNG photos to a request. Photos are optional and each can be up to 5 MB. | Should |
| FR-07 | The system gives every new request a unique Request ID and shows it on the screen as a confirmation. | Must |
| FR-08 | A new request starts with the status Submitted and appears on the staff dashboard. | Must |
| FR-09 | The system rejects a request with a missing room number, problem type or description, and shows a clear error message. | Must |

#### 4.3 Following a request (student)

| **ID** | **Requirement** | **Priority** |
| --- | --- | --- |
| FR-10 | A student can see a list of their own requests with the current status of each. | Must |
| FR-11 | A student can open one request and see its status, priority, assigned technician's name, estimated time and history. | Must |
| FR-12 | A student can see only their own requests. | Must |
| FR-13 | A student gets a notification when the status of their request changes. | Must |

#### 4.4 Managing requests (manager and technician)

| **ID** | **Requirement** | **Priority** |
| --- | --- | --- |
| FR-14 | The manager can see a list of all requests. | Must |
| FR-15 | The manager can set the priority of a request to urgent or normal. | Must |
| FR-16 | The manager can assign a request to a technician and set an estimated time. | Must |
| FR-17 | A technician can see the requests assigned to them. | Must |
| FR-18 | The assigned technician (or the manager) can update the status in this order: Submitted, Assigned, In progress, Done. | Must |
| FR-19 | Every status change is saved with the date, time and the user who made it. | Must |
| FR-20 | Staff can search requests by room, problem type or Request ID. | Must |
| FR-21 | Staff can filter requests by status, priority and problem type. | Should |
| FR-22 | One page lists all requests that are not Done, with urgent requests first, so no request is forgotten. | Must |

#### 4.5 Chat inside a request

| **ID** | **Requirement** | **Priority** |
| --- | --- | --- |
| FR-23 | The student and the staff can send text messages on the page of a request. | Must |
| FR-24 | Messages are saved with the request and shown in time order, with the sender's name and role. | Must |
| FR-25 | The chat page refreshes automatically every few seconds to show new messages. | Must |
| FR-26 | Only the student who owns the request and the staff can read or write its messages. | Must |

#### 4.6 Closing a request

| **ID** | **Requirement** | **Priority** |
| --- | --- | --- |
| FR-27 | When a request is Done, the student can confirm that the problem is fixed. | Must |
| FR-28 | After confirming, the student can give a rating from 1 to 5. | Should |
| FR-29 | The student can reopen a Done request if the problem comes back. A reopened request goes back to the open list. | Should |

### 5. Non-functional requirements

| **ID** | **Area** | **Requirement** |
| --- | --- | --- |
| NFR-01 | Speed | A student sees the status of a request in under 5 seconds after opening it. |
| NFR-02 | Speed | Staff find any request by search in under 10 seconds. |
| NFR-03 | Usability | Student pages work well on a phone screen (responsive design) and are simple enough to use without training. |
| NFR-04 | Usability | The staff dashboard works on a laptop or desktop screen. |
| NFR-05 | Security | Passwords are never stored as plain text. They are stored as hashes. |
| NFR-06 | Security | Every private API route checks that the user is logged in and has the right role. Public login, dorm configuration and branding routes are the only exceptions. |
| NFR-07 | Security | The server validates all input and uses safe database queries to prevent SQL injection. |
| NFR-08 | Reliability | A request is never physically erased. A student may soft-delete their own request only up to the manager-configured deletion status; its record and history remain available. |
| NFR-09 | Maintainability | The code is in a GitHub repository with branches. Every member has commits. |
| NFR-10 | Testing | Every API route has a Postman test. The collection is saved for the final presentation. |
| NFR-11 | Compatibility | The app works in current versions of Chrome and Edge, and in a phone browser. |
| NFR-12 | Demo safety | The app runs on the presenting laptop the day before the demo, and a 2-minute backup video is recorded. |

### 6. Data requirements

The MySQL database has separate dorm tenants. Users, requests, categories, settings and notifications are directly dorm-scoped; other request records are scoped through their globally unique parent request.

| **Table** | **Main data** |
| --- | --- |
| dorms | id, name, unique slug, active/suspended status, optional archive timestamp |
| users | id, dorm_id, name, role (student, manager, technician; platform_admin in Phase 4), room number (students), login name (unique within dorm), password hash |
| requests | id (Request ID), dorm_id, student id, room number, problem type, description, photo (optional), priority, status, assigned technician id, estimated time, rating, created and updated time |
| messages | id, request id, sender id, message text, created time |
| status_history (recommended) | id, request id, old status, new status, changed by, changed time |

### 7. Status rules

A request moves forward in this order: **Submitted → Assigned → In progress → Done**.

- Submitted: the student has sent the request.

- Assigned: the manager has given the request to a technician.

- In progress: the technician has started the work.

- Done: the technician has finished. The student then confirms or reopens it.

- A reopened request returns to the open list and the staff are notified.

- A request cannot be set to Assigned without a technician.

### 8. Constraints and assumptions

**Constraints**

- Technologies: HTML, CSS and JavaScript (DOM, fetch, async/await) on the front-end; Node.js with Express for the API; MySQL for the database; Postman for API testing; GitHub with a GitHub Projects board for teamwork.

- Time: about two weeks of work (W52, W53) plus W1 for bug fixes and the final presentation. Code freeze before the final presentation.

- Team of four. Everyone writes JavaScript code.

**Assumptions**

- Existing demo accounts may be seeded. New dorm managers self-register and must verify their email before accessing the dorm.

- Each subscribed customer is one dorm. The manager who signs up becomes its first admin; later staff and student accounts are created by that manager.

- Students have a phone with a browser and internet access.

- In-app notification means a visible notice or badge inside DormFix after login, not a push message.

### 9. Acceptance criteria (demo checklist)

These come from the objectives in the proposal. The project is accepted when all of them pass in the live demo.

| **#** | **Check** | **Related requirements** |
| --- | --- | --- |
| 1 | A student fills in the form and sees a Request ID on the screen. | FR-05, FR-07, FR-08 |
| 2 | A student opens the request and sees the status in under 5 seconds. | FR-10, FR-11, NFR-01 |
| 3 | A student sends a message in a request, and the staff see it and reply on the same page. | FR-23 to FR-26 |
| 4 | Staff search by room, problem type or Request ID and find the request in under 10 seconds. | FR-20, NFR-02 |
| 5 | One page shows all requests that are not Done, with urgent requests first. | FR-22 |
| 6 | The manager assigns a technician, the technician updates the status, and the student sees the change and gets a notification. | FR-15 to FR-19, FR-13 |
| 7 | The student confirms the repair is fixed, and can reopen a Done request. | FR-27, FR-29 |
| 8 | The Postman collection runs successfully for every API route. | NFR-10 |

### 10. Risks that affect the requirements

| **Risk** | **Effect on requirements** |
| --- | --- |
| Learning Node.js and MySQL takes longer | Build the Requests API first. Move the Should items (photo, rating, reopen, filters) to the end. |
| Chat takes longer than planned | Keep it simple: messages saved in the database and refreshed every few seconds (FR-25). |
| Front-end and API do not connect (CORS, errors) | Test every route in Postman before connecting it to a page (NFR-10). |
| Demo fails on presentation day | Follow NFR-12: test the day before and record a backup video. |



---

## 2. Backend requirements (BE)

### 1. Purpose and scope

This document lists everything the back-end of DormFix must do. It turns the Project Requirements (FR and NFR items) and the API contract into work items for the back-end developer. The back-end is the REST API and the MySQL database. The front-end developers build against this API with fetch, so the routes, field names and error shapes in the API Documentation must not change without updating that file first.

**Goal of the back-end:** no request is ever lost, every status change is saved, and each user can see and do only what their role allows.

##### In scope

- Login with JWT, password hashing, dorm-scoped authorization and role checks on every private route

- Repair requests: create, list, search, filter, open list, get one with history

- Manager actions: set priority, assign technician and estimated time

- Technician actions: update status (Assigned → In progress → Done)

- Student actions: confirm the repair, rate it, reopen it

- Chat messages saved per request and read by polling

- In-app notifications created by the server

- Optional photo upload (up to five configured JPG/PNG images per request)

- MySQL database, seed data, and a Postman collection for every route

##### Out of scope for this version

- Student-created categories; managers control the active category list
- SMS or push notifications

- WebSockets (the chat uses polling instead)

- Spare-part inventory

- Permanently deleting requests. Students may soft-delete their own requests only within the configured status limit.

### 2. Technology and project setup

The stack is fixed by the proposal. The libraries below are our recommendation and can be replaced by the back-end developer if there is a good reason.

| **Part** | **Choice** | **Note** |
| --- | --- | --- |
| Runtime and framework | Node.js with Express | Fixed by the proposal |
| Database | MySQL | Fixed by the proposal. Use the mysql2 driver with parameterized queries |
| Authentication | JWT (jsonwebtoken) | Bearer token, expires after 8 hours |
| Password hashing | bcrypt | Cost factor 10 or higher |
| File upload | multer and file-type | Optional JPG/PNG photos; verify image signatures |
| CORS | cors | Allow only the front-end address |
| Input validation | A validation library such as express-validator or joi, or hand-written validators | One style for the whole project |
| Configuration | dotenv | Secrets are never committed to GitHub |
| API testing | Postman | Required by NFR-10 |
| Teamwork | GitHub repository, branches, GitHub Projects board | Required by NFR-09 |

#### 2.1 Suggested folder structure

backend/

  src/

    app.js            Express app: middleware, routes, error handler

    server.js         Starts the server

    config/           db.js (MySQL pool), env.js

    middleware/       auth.js, requireRole.js, validate.js, upload.js, errorHandler.js

    routes/           auth, users, requests, messages, notifications

    controllers/      one file per route group

    services/         statusService, notificationService (business rules)

    utils/            errors.js (AppError), code.js (DF-0012), dates.js

  db/

    schema.sql        CREATE TABLE statements

    seed.sql or seed.js   Demo accounts and sample requests

  uploads/            Photos (not committed)

  postman/            Exported collection and environment

  .env.example        Variable names without secrets

#### 2.2 Environment variables

| **Variable** | **Example** | **Meaning** |
| --- | --- | --- |
| PORT | 3000 | Server port. Local base URL is http://localhost:3000/api |
| DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME | localhost, 3306, dormfix, ***, dormfix | MySQL connection |
| JWT_SECRET | long random string | Signs the tokens. Never commit it |
| JWT_EXPIRES_IN | 8h | Token lifetime from the API contract |
| CORS_ORIGIN | http://localhost:5500,http://127.0.0.1:5500,http://localhost:5501,http://127.0.0.1:5501 | Front-end addresses allowed by CORS |
| UPLOAD_DIR | uploads | Where photos are saved |
| MAX_UPLOAD_MB | 5 | Photo size limit |

After setting the backend environment, run `npm run db:migrate` to apply additive schema updates, including dorm tenancy. Existing rows are assigned to the Demo Dorm and preserved; this migration does not reset or recreate the database. Never run `npm run db:reset` against existing data.

### 3. Database requirements

Use MySQL with InnoDB tables, foreign keys, and utf8mb4. Store dorm ownership on the tenant-scoped tables and enforce same-dorm user, request and category relationships with composite keys. Child tables such as messages, photos, history and cost reports remain tenant-scoped through their globally unique parent request ID.

#### 3.1 Tables

##### dorms

| **Column** | **Type** | **Rule** |
| --- | --- | --- |
| id | INT UNSIGNED, PK, auto increment | Tenant ID |
| name | VARCHAR(100) | Public dorm name |
| slug | VARCHAR(100), UNIQUE | Used to select a dorm before login |
| status | ENUM('active','suspended') | Suspended dorms cannot log in |

##### users

| **Column** | **Type** | **Rule** |
| --- | --- | --- |
| id | INT UNSIGNED, PK, auto increment |  |
| dorm_id | INT UNSIGNED, FK → dorms.id | Required; authenticated tenant scope |
| name | VARCHAR(100) | Required |
| login | VARCHAR(50) | Required, UNIQUE with dorm_id |
| password_hash | VARCHAR(255) | Required. bcrypt hash. Never returned by the API |
| role | ENUM('student','manager','technician') | Required. One role per account |
| room_number | VARCHAR(20) | Students only, otherwise NULL |
| phone_number | VARCHAR(30) | Optional contact number |
| created_at | DATETIME | Default now (UTC) |

##### profile_change_requests

| **Column** | **Type** | **Rule** |
| --- | --- | --- |
| id | INT UNSIGNED, PK, auto increment | Request ID |
| user_id | INT UNSIGNED, FK → users.id | Student requesting the change |
| requested_name | VARCHAR(100) | Required |
| requested_room_number | VARCHAR(20) | Required |
| requested_phone_number | VARCHAR(30) | Optional |
| status | ENUM('pending','approved','rejected') | Defaults to pending |
| reviewed_by | INT UNSIGNED, FK → users.id | NULL until reviewed |
| reviewed_at | DATETIME | NULL until reviewed |
| created_at | DATETIME | Submission or pending-request resubmission time |

Keep reviewed requests as history. A student may edit an existing pending request; once it is approved or rejected, a later submission creates a new request. Apply requested profile fields only when the manager approves.

##### requests

| **Column** | **Type** | **Rule** |
| --- | --- | --- |
| id | INT UNSIGNED, PK, auto increment | Used to build the Request ID, see 3.2 |
| dorm_id | INT UNSIGNED, FK → dorms.id | Required; matches the student, technician and category dorm |
| student_id | INT UNSIGNED, FK → users.id | Required. Taken from the token, never from the body |
| room_number | VARCHAR(20) | Required, not empty |
| problem_type | VARCHAR(50), FK → problem_categories(category_key) | Required active category in the same dorm |
| description | TEXT | Required, 5 to 1000 characters |
| photo_path | VARCHAR(255) | Legacy single-photo column retained during migration |
| priority | ENUM('normal','urgent') | Default 'normal' |
| status | ENUM('Submitted','Assigned','In progress','Done') | Default 'Submitted' |
| technician_id | INT UNSIGNED, FK → users.id | NULL until assigned. Must be a user with role technician |
| estimated_time | DATETIME | NULL until assigned |
| completed_at | DATETIME | NULL until Done; used to group monthly reports |
| confirmed_by_student | TINYINT(1) | Default 0 |
| rating | TINYINT UNSIGNED | NULL, or 1 to 5 (CHECK constraint) |
| created_at, updated_at | DATETIME | UTC. updated_at changes on every update |

##### request_photos

| **Column** | **Type** | **Rule** |
| --- | --- | --- |
| id | INT UNSIGNED, PK, auto increment | Photo ID |
| request_id | INT UNSIGNED, FK → requests.id | Required |
| file_name | VARCHAR(255) | Random server-generated name; never a public path |
| mime_type | ENUM('image/jpeg','image/png') | Verified from file contents |
| sort_order | TINYINT UNSIGNED | 1 to 5, unique per request |

##### status_history

| **Column** | **Type** | **Rule** |
| --- | --- | --- |
| id | INT UNSIGNED, PK |  |
| request_id | INT UNSIGNED, FK → requests.id | Required |
| old_status | ENUM (same as requests.status) | NULL for the first row. Recommended by the Project Requirements (section 6) |
| status | ENUM (same as requests.status) | The new status. Required |
| changed_by | INT UNSIGNED, FK → users.id | Required |
| changed_at | DATETIME | Default now (UTC) |
| note | VARCHAR(500) | NULL. Holds the reopen reason. This is our addition, see section 12 |

##### Assignment and repair cost history

`request_assignment_history` appends an entry for every assignment or reassignment, including technician, manager, estimated time, and timestamp. Do not overwrite or delete earlier entries.

`request_cost_reports` stores each technician-submitted revision with one currency (KHR or USD), labor amount, notes, submitter, and a link to the prior revision. `request_cost_report_items` stores each material name, quantity, unit cost, and generated line total. `request_cost_reviews` stores one immutable manager decision per report: approved or changes requested, with reviewer, note, and time. Corrections are appended as new revisions.

`requests.completed_at` records when the request enters Done and is backfilled from status history for requests already complete when migrating.

##### messages

| **Column** | **Type** | **Rule** |
| --- | --- | --- |
| id | INT UNSIGNED, PK | Also used by the after parameter |
| request_id | INT UNSIGNED, FK → requests.id | Required |
| sender_id | INT UNSIGNED, FK → users.id | Required |
| text | VARCHAR(500) | Required, 1 to 500 characters |
| created_at | DATETIME | Default now (UTC) |

##### notifications

| **Column** | **Type** | **Rule** |
| --- | --- | --- |
| id | INT UNSIGNED, PK |  |
| dorm_id | INT UNSIGNED, FK → dorms.id | Required; must match the recipient and request |
| user_id | INT UNSIGNED, FK → users.id | The person who receives it |
| request_id | INT UNSIGNED, FK → requests.id | Required |
| type | ENUM('assigned','status_changed','reopened','new_message') | Required |
| text | VARCHAR(255) | Ready-to-show text, for example "Your request DF-0012 is now In progress." |
| is_read | TINYINT(1) | Default 0. Exposed to the API as read |
| created_at | DATETIME | Default now (UTC) |

#### 3.2 Request ID

The Request ID shown to students is code: the letters DF- followed by requests.id padded with zeros to 4 digits (id 12 gives DF-0012). It can be built in code when a row is returned, so no extra column is needed. Search by Request ID must accept DF-0012 (and should also accept 12).

#### 3.3 Indexes

- users(dorm_id, login) UNIQUE

- requests(student_id, created_at) for "my requests"

- requests(status, priority, created_at) for the open list

- requests(technician_id, status) for technicians

- requests(room_number) and requests(problem_type) for search and filters

- messages(request_id, id) for chat polling with after

- notifications(dorm_id, user_id, is_read, created_at) for the unread badge
- profile_change_requests(status, created_at) for the manager review queue

- status_history(request_id, changed_at)
- request_assignment_history(request_id, assigned_at, id)
- request_cost_reports(request_id, revision)

#### 3.4 Seed data

The seed script (`npm run seed`) creates demo accounts for local testing and Postman. New dorm managers use the public signup flow described in SaaS Phase 2. All passwords are stored as bcrypt hashes.

| **Role** | **How many** | **Example (from the API Documentation)** |
| --- | --- | --- |
| Manager | 1 | Dorm Manager (changedBy example in the request history) |
| Technician | 2 or 3 | Chea Vuthy (id 8), Heng Sovann (id 9) |
| Student | 3 or more | Sok Dara, room B-204 (id 3) |
| Requests | 5 to 10 sample rows | Mix of statuses and priorities so the dashboard and the open list look real at the demo |

### 4. Authentication and authorization

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| BE-01 | POST /auth/login accepts dormSlug, login and password. On success it returns a token and user (id, name, role, dormSlug, roomNumber). | Must | FR-01, FR-02 |
| BE-02 | A missing field returns 400 VALIDATION_ERROR. A wrong login or wrong password returns 401 UNAUTHORIZED with the same message for both, so nobody can guess which accounts exist. | Must | FR-01 |
| BE-03 | Passwords are compared with bcrypt. Plain-text passwords are never stored, logged or returned. password_hash never appears in any response. | Must | NFR-05 |
| BE-04 | The JWT contains the user id and role and expires after 8 hours. The secret comes from the environment. | Must | API 2.1 |
| BE-05 | GET /auth/me returns the current user (id, name, role, dormSlug, roomNumber). The front-end calls it when a page loads. | Must | FR-02, FR-03 |
| BE-06 | Auth middleware protects every private route. Public login, public dorm configuration and dorm branding routes do not require a token. The server loads tenant context from the authenticated user's database record. No token, a wrong token or an expired token on a private route returns 401 UNAUTHORIZED. | Must | NFR-06 |
| BE-07 | A requireRole middleware returns 403 FORBIDDEN when the role is not allowed. Roles are checked on the server for every route. Hiding a button on a page is not enough. | Must | FR-03, NFR-06 |
| BE-08 | Logout needs no route. The front-end deletes the token. | Must | FR-04 |

#### Who can call what

| **Route** | **Student** | **Manager** | **Technician** | **Platform owner** |
| --- | --- | --- | --- | --- |
| POST /auth/login | Yes | Yes | Yes | Phase 4 |
| GET /auth/config?dorm=<slug>, GET /dorms/:slug/branding | Public | Public | Public | Public |
| GET /auth/me | Yes | Yes | Yes | Phase 4 |
| GET /users, GET /users?role=technician | No | Yes | No | No |
| GET /users/:id/photo | No | Yes | No | No |
| GET, POST /users/me/profile-change | Yes | No | No | No |
| GET /users/profile-change-requests | No | Yes | No | No |
| PATCH /users/profile-change-requests/:id | No | Yes | No | No |
| POST /requests | Yes | No | No | No |
| GET /requests | Own only | All | All (see section 12) | No |
| GET /requests/open | No | All open | Open and assigned to them | No |
| GET /requests/:id | Own only | Yes | Yes | No |
| PATCH /requests/:id/priority | No | Yes | No | No |
| PATCH /requests/:id/assign | No | Yes | No | No |
| PATCH /requests/:id/status | No | Yes | Only if assigned to them | No |
| POST /requests/:id/confirm, /rating, /reopen | Own only | No | No | No |
| GET and POST /requests/:id/messages | Own only | Yes | Yes | No |
| GET /notifications, PATCH /notifications/:id/read | Own only | Own only | Own only | No |
| Platform administration | No | No | No | Phase 2/4 |

Managers can view every user profile in account management, including private profile photos, but must not be able to change manager accounts through the student/technician account controls. The manager-only `/users/:id/photo` route serves a requested user's image privately; do not expose photo files through a public static path. Student and technician role filtering for the technician assignment list must continue to exclude inactive accounts.

Students manage profile photos directly. Name, room number, and optional phone number changes must be submitted through `/users/me/profile-change` and take effect only after a manager approves them. The API must prevent students from reviewing changes and managers or technicians from submitting a student profile change. A manager decision is atomic: on approval, apply all requested fields and mark the request approved; on rejection, preserve the current user fields and mark the request rejected. Never permit a reviewed request to be decided again.

### 5. Functional requirements by module

Priority: **Must** = needed for the W1 demo. **Should** = do it if time allows. The IDs BE-xx are new and point back to the FR, NFR and API sections they come from.

#### 5.1 Creating requests (student)

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| BE-10 | POST /requests (student only) creates a request with status Submitted and priority normal. student_id comes from the token. | Must | FR-05, FR-08 |
| BE-11 | Validate the body: roomNumber not empty; problemType is one of the eight supported categories; description is 5 to 1000 characters. Otherwise return 400 VALIDATION_ERROR with message and a fields object, for example { "roomNumber": "Required" }. | Must | FR-09 |
| BE-12 | Trim spaces from text fields before saving and before checking length. | Must | FR-09 |
| BE-13 | Return 201 with the new request: id, code, roomNumber, problemType, description, photos, photoUrls, photoUrl (first photo or null), priority, status, technician (null), estimatedTime (null), createdAt. | Must | FR-07 |
| BE-14 | In the same database transaction, write the first status_history row (old_status NULL, status Submitted, changed_by the student). | Must | FR-19 |
| BE-15 | Accept up to five optional JPG/PNG photos as repeated multipart/form-data field `photos`, each no larger than 5 MB. JSON without photos must keep working. Verify actual file signatures, use random server-generated names, and save file metadata in request_photos in the request transaction. | Should | FR-06 |
| BE-16 | Serve each photo from authenticated GET /requests/:id/photos/:photoId. Students can access only photos on their own requests; staff can access photos according to their API role. Never expose the upload directory as a public static route. Invalid types, excessive count, or oversized files return 400 VALIDATION_ERROR. | Should | FR-06 |

#### 5.2 Reading requests

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| BE-20 | GET /requests returns { data, page, limit, total }, newest first. A student gets only their own requests. Staff get all requests. | Must | FR-10, FR-12, FR-14 |
| BE-21 | Query parameter q searches room number, Request ID and problem type (for example B-204, DF-0012, plumbing). Search is done in SQL, not in JavaScript, so it stays fast. | Must | FR-20, NFR-02 |
| BE-22 | Query parameters status, priority and problemType filter the list. An unknown value returns 400 VALIDATION_ERROR. | Should | FR-21 |
| BE-23 | Paging: page (default 1), limit (default 20, maximum 100). A bigger limit is cut to 100. A page or limit below 1 returns 400. | Must | API 6 |
| BE-24 | Each list item has: id, code, roomNumber, problemType, priority, status, technician ({ id, name } or null), estimatedTime, createdAt, updatedAt. | Must | API 6 |
| BE-25 | GET /requests/open (manager, technician) returns every request whose status is not Done, urgent first, then oldest first. The manager gets all open requests. A technician gets only the open requests assigned to them. Same list shape as GET /requests. | Must | FR-17, FR-22 |
| BE-26 | GET /requests/:id returns one request with student (id, name), all list fields, description, photos, photoUrls, photoUrl (first photo or null), confirmedByStudent, rating and history (status, changedBy as a name, changedAt) in time order. | Must | FR-11, FR-19 |
| BE-27 | A student who opens another student's request gets 403 FORBIDDEN. An id that does not exist returns 404 NOT_FOUND. An id that is not a number returns 400. | Must | FR-12 |

#### 5.3 Manager actions

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| BE-30 | GET /users (manager only) lists student, technician, and manager profiles for account management. GET /users?role=technician lists active technicians for assignment. Managers may read any user's profile photo through authenticated GET /users/:id/photo; no public photo URL is exposed. Manager accounts are view-only in the student/technician account controls. | Must | FR-16 |
| BE-31 | PATCH /requests/:id/priority (manager only) sets priority to normal or urgent and returns the updated request. Another value returns 400. | Must | FR-15 |
| BE-32 | PATCH /requests/:id/assign (manager only) takes technicianId and estimatedTime (ISO 8601). It checks that technicianId is a user with role technician (else 400) and that the request is not Done (else 409). | Must | FR-16 |
| BE-33 | When the request is Submitted, assigning changes the status to Assigned, writes a status_history row and creates an assigned notification for the student and the assigned technician. A request cannot become Assigned without a technician. | Must | FR-18, FR-19, FR-13 |
| BE-34 | The manager can call assign again to change the technician or the estimated time. The status stays the same unless the request was Submitted. | Must | API 6 |
| BE-35 | Every assignment or reassignment appends request_assignment_history in the same transaction. GET /users?role=technician includes activeRequestCount and availability (`free` when zero unfinished assignments, otherwise `busy`). | Must | UX |
| BE-36 | The manager's assignment selector shows each technician's free/busy state and unfinished request count. Managers may still choose a busy technician. | Must | UX |

#### 5.4 Status updates (technician and manager)

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| BE-40 | PATCH /requests/:id/status takes status and moves the request forward by one step. Allowed: Assigned → In progress, and In progress → Done. | Must | FR-18 |
| BE-41 | Any other change (for example Submitted → Done, Done → In progress, or the same status again) returns 409 INVALID_TRANSITION. Submitted → Assigned is allowed only through /assign. | Must | Status rules |
| BE-42 | Only the manager or the technician assigned to this request can change the status. Another technician gets 403 FORBIDDEN. | Must | FR-18, NFR-06 |
| BE-43 | Every successful change writes a status_history row with old status, new status, user and time, and updates requests.updated_at. History rows are never edited or deleted. | Must | FR-19 |
| BE-44 | Every successful change creates a status_changed notification for the student, with text such as "Your request DF-0012 is now In progress." | Must | FR-13 |
| BE-45 | The request update, the history row and the notification are saved in one database transaction. If one fails, none is saved. | Must | NFR-08 |
| BE-46 | Before moving In progress to Done, require a submitted cost report for the request. If the latest revision has changes requested, reject Done until a correction is submitted. Manager review may happen after completion. Set completed_at on the successful Done transition. | Must | Repair costs |

#### 5.5 Repair costs and monthly reports

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| BE-47 | Only the assigned technician can submit a cost report. The initial report is required before completion; after completion, a new revision is accepted only when correcting manager-requested changes. Each report contains one currency, labor, optional notes, and up to 20 itemized materials. | Must | Repair costs |
| BE-48 | A pending report blocks another submission. A manager decision is append-only and can occur once per report. An approved latest revision blocks further submission; a changes-requested report may be corrected only by appending a new revision. | Must | History |
| BE-49 | Only a manager can approve a report or request changes. A changes request requires a note. Preserve all report and review revisions. | Must | Authorization |
| BE-50 | Managers can read a monthly completion-date report with completed request counts by problem category, approved totals split by KHR/USD, category spend, and paginated request details. Only a latest approved revision contributes to spending. | Must | Reporting |
| BE-51 | Managers can list pending cost reports and open their request to review the full itemization and history. | Must | Reporting |

#### 5.6 Closing a request (student)

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| BE-52 | POST /requests/:id/confirm (owner student) works only when the status is Done. It sets confirmed_by_student to true and returns the updated request. If the status is not Done it returns 409. | Must | FR-27 |
| BE-53 | POST /requests/:id/rating (owner student) takes rating, a whole number from 1 to 5. A wrong number returns 400. If the repair is not confirmed yet or already has a rating, it returns 409. | Should | FR-28 |
| BE-54 | POST /requests/:id/reopen (owner student) works only when the status is Done (else 409). It sets the status back to Assigned with the same technician, writes a status_history row (the optional reason goes in note) and returns the updated request. | Should | FR-29 |
| BE-55 | On reopen the server creates a reopened notification for active managers and the assigned technician. The request appears in GET /requests/open again. | Should | FR-29 |
| BE-56 | On reopen, confirmed_by_student is set back to false, rating and completed_at are cleared, so the next repair can be confirmed and rated again and is no longer counted as currently completed. | Should | FR-29 |

#### 5.7 Chat messages

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| BE-60 | GET /requests/:id/messages returns { data: [...] } in time order. Each message has id, requestId, sender (id, name, role), text, createdAt. | Must | FR-24 |
| BE-61 | The optional query parameter after (a message id) returns only messages with a bigger id. The front-end uses it to poll every few seconds. With no new messages the answer is { "data": [] }. | Must | FR-25 |
| BE-62 | POST /requests/:id/messages takes text (1 to 500 characters after trimming). It returns 201 with the new message. Empty text returns 400. | Must | FR-23 |
| BE-63 | Only the student who owns the request and staff (manager, technician) can read or write messages. Anyone else gets 403. | Must | FR-26 |
| BE-64 | A new message creates a new_message notification for the other side: for a student message, the assigned technician and the manager; for a staff message, the student. The sender never notifies themselves. | Must | API 7 |
| BE-65 | Messages are never edited or deleted through the API. Message text is stored exactly as sent and escaped by the front-end when shown. | Must | NFR-08 |

#### 5.8 Notifications

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| BE-70 | Notifications are created only by the server, as described in the rules above, with a type of assigned, status_changed, reopened or new_message. | Must | FR-13 |
| BE-71 | GET /notifications returns the notifications of the current user only, newest first, as { data: [{ id, requestId, type, text, read, createdAt }] }. ?unread=true returns only unread ones (used for the badge). | Must | FR-13 |
| BE-72 | PATCH /notifications/:id/read marks one notification as read and returns { id, read: true }. A notification of another user returns 404 (or 403). | Must | API 8 |

#### 5.9 Dorm tenancy (SaaS Phase 1)

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| SUB-01 | Add dorms and tenant ownership to users, requests, problem_categories, system_settings and notifications. Other request-related records are scoped through their parent request; user profile changes are scoped through their user. Login names are unique within a dorm. | Must | Data model |
| SUB-02 | Use an additive migration to create one Demo Dorm and associate all existing rows with it. Preserve existing rows, history and uploaded files; do not reset or delete data. | Must | Migration |
| SUB-03 | Derive dorm_id from the authenticated user's database record for protected APIs. Ignore tenant IDs supplied in request bodies, query parameters or paths. The pre-authentication login uses a dorm slug to select the tenant. | Must | Authorization |
| SUB-04 | Return 404 when a user tries to access another dorm's requests, photos, messages, cost reports, notifications, accounts or other records. Include cross-dorm regression tests. | Must | Privacy |
| SUB-05 | Each dorm has a shareable login URL using login.html?dorm=<slug>. Show the link after signup/email verification and in the manager's Branding settings. Resolve public dorm branding by slug and keep English and Khmer support. | Must | Login |

### 5.10 SaaS product requirements (Phases 2–4)

These requirements supersede the earlier single-dorm and out-of-scope statements above. The phase descriptions identify the intended release order; unfinished endpoints are not live until implemented and tested.

#### Customer and plans

- A **dorm** is one customer and its data is private to that dorm.
- A **dorm manager** signs up, becomes the dorm's admin, and can create student and technician accounts.
- A **platform owner** is a DormFix team member with the new `platform_admin` role. Platform owners manage plans, dorm status and payment approvals, but cannot read dorm chats or photos.
- Store plan names, active state, limits and feature flags in the database. Store prices by plan and billing period so platform owners can change future prices without code changes.

| Plan | Price per month | Active students | Active technicians | Cost reports | CSV export | Custom main color | Hide DormFix branding |
| --- | ---: | ---: | ---: | --- | --- | --- | --- |
| Free trial | $0 for 14 days | 20 | 2 | Yes | No | No | No |
| Starter | $9 | 50 | 3 | No | No | No | No |
| Pro (most popular) | $19 | 200 | 10 | Yes | Yes | Yes | No |
| Business | $39 | 1,000 | 30 | Yes | Yes | Yes | Yes |

All plans allow dorm name, logo and background branding. If cost reports are not included in a plan, a technician may complete a request without a cost report.

| Plan | Monthly | 1 year (2 months free) | 2 years (6 months free) |
| --- | ---: | ---: | ---: |
| Starter | $9 | $90 (save $18) | $162 (save $54) |
| Pro | $19 | $190 (save $38) | $342 (save $114) |
| Business | $39 | $390 (save $78) | $702 (save $234) |

The public pricing page offers Monthly / 1 year / 2 years, selects 1 year first, and shows each billing total, monthly equivalent and saving. Limits do not change with the billing period. A subscription retains its paid price until its current period ends.

#### Registration and billing rules

- The public journey is landing page → pricing → plan → sign-up → paid-plan receipt upload and email verification → payment approval or free-trial activation → dorm setup.
- Sign-up collects manager name, login name, email, password, dorm name and plan. The manager can sign in with either login name or email. Hash passwords and create the dorm, manager and initial subscription in one database transaction.
- Manager email is required and globally unique. A manager email can receive only one free trial.
- Start a 14-day free trial when the manager verifies their email; no payment is needed for a trial.
- The server calculates every price and ignores amounts supplied by a browser. Never collect or store card numbers.
- Paid payment in version 1 uses an amount-specific dynamic KHQR and manual receipt review. The server encodes the confirmed USD amount and payment reference in the QR; during paid signup, the manager uploads a private JPG/PNG receipt no larger than 5 MB before leaving the signup flow. A short-lived payment-scoped token authorizes this upload until email verification; afterward the manager can use Billing. Only its dorm and the platform owner can access the receipt. A static QR image and ABA PayWay link remain optional fallbacks.
- A period starts when payment is approved and lasts 1, 12 or 24 calendar months. If the same day does not exist in the ending month, use that month's last day. Store dates in UTC.
- A manager may pay a renewal up to 30 days early; the next period starts after the existing end date. During the seven-day past-due grace period, renewal remains available and its paid period starts on approval. Upgrades credit `price paid × unused days ÷ total period days`, never charge less than zero, and start a new period on approval (after the trial ends when upgrading from a trial). Downgrades and shorter periods start at renewal and are blocked if current use exceeds the new limits.
- Managers may cancel at period end. Access remains until then; no further reminders are sent. Version 1 does not refund payments; state this before payment.
- Limit sign-up, login and password-reset attempts. Ignore client-only permission and plan-limit checks: enforce both on the server.

| Subscription state | Meaning and access |
| --- | --- |
| `pending_payment` | Account not yet verified or payment not approved. The account stays inactive until email verification; a verified paid-plan manager can use billing only |
| `trial` | Free 14-day period within trial limits |
| `active` | Paid plan access |
| `past_due` | Ended less than 7 days ago; full access with a warning |
| `expired` | Trial or grace period ended; read-only, but the manager can still pay |
| `cancelled` | Cancellation period ended; read-only, but the manager can subscribe again |

An active subscription marked cancel-at-period-end remains usable through its end date. Early renewal does not change the current subscription state. Keep payment and subscription history; never delete it for non-payment.

#### Required SaaS data

| Table | Required data |
| --- | --- |
| `dorms` | id, name, unique slug, status, created_at |
| `plans` | id, code, name, student/technician limits, feature flags, active |
| `plan_prices` | id, plan_id, months (1, 12, 24), price_usd, active |
| `subscriptions` | id, dorm_id, plan_id, months, price_paid, state, starts_at, ends_at, cancel_at_period_end |
| `payments` | id, dorm_id, subscription_id, amount, method, private receipt_file, status, reject_reason, reviewed_by, reviewed_at |
| `dorm_branding` | dorm_id, brand_name, logo_file, background_file, primary_color |
| `email_tokens` | user_id, type (verify/reset; reset values are legacy and unused), token_hash, expires_at, used_at |
| `users` | Add email, required and unique for dorm managers; keep existing tenant logins and legacy accounts working |

#### SaaS endpoints and product pages

The canonical request/response and error contract lives in [03-api-documentation.md](./03-api-documentation.md). The following routes are part of the SaaS scope. The API document marks each route's current implementation status:

| Route | Access | Purpose |
| --- | --- | --- |
| GET `/plans` | Public | Active plans and period prices |
| POST `/contact` | Public | Email a visitor's message to the active platform administrators |
| POST `/signup` | Public | Create a dorm, manager and pending trial/subscription atomically; send an email verification link |
| POST `/auth/verify-email`, `/auth/resend-verification` | Public | One-time email verification and resend |
| POST `/auth/platform-login` | Public | Authenticate a separately provisioned platform owner |
| GET `/dorms/:slug/branding` | Public | Resolve login-page branding only |
| GET `/billing` | Manager | Current plan, usage, dates and payments |
| GET `/billing/khqr` | Manager | Return the configured private KHQR image |
| GET `/billing/payments/:id/khqr` | Manager | Return a payment-specific KHQR containing the server-calculated amount |
| POST `/billing/checkout` | Manager | Server-calculated new, renewal or upgrade amount |
| POST `/billing/payments/:id/receipt` | Manager | Upload a private receipt |
| GET `/billing/payments/:id/receipt` | Manager | Read only the current dorm's receipt |
| POST `/billing/cancel` | Manager | Cancel at period end |
| PUT `/branding` | Manager | Save brand name, color and images |
| GET `/platform/dorms`, `/platform/payments` | Platform owner | List dorms and payments for review |
| GET `/platform/reports` | Platform owner | View date-filtered revenue, payment, dorm and subscription reports plus per-dorm plan usage |
| GET `/platform/reports/export.csv` | Platform owner | Export a selected platform report to CSV |
| GET `/platform/payments/:id/receipt` | Platform owner | Read a payment receipt for review |
| PATCH `/platform/payments/:id` | Platform owner | Approve or reject with a reason |
| PATCH `/platform/dorms/:id/status` | Platform owner | Suspend or reactivate a dorm |
| PATCH `/platform/dorms/:id/archive` | Platform owner | Reversibly archive or restore a dorm without deleting tenant records or billing history |

New error codes: 409 `PLAN_LIMIT_REACHED`, 403 `SUBSCRIPTION_READ_ONLY`, 409 `PAYMENT_ALREADY_REVIEWED`, 409 `TRIAL_ALREADY_USED`, 503 `KHQR_CONFIGURATION_INVALID`.

#### Current implementation snapshot

- Live: public plans and paid/free-trial signup with email verification; About and Contact pages, with contact messages emailed to active platform administrators; dorm password help that directs locked-out users to their dorm manager, with manager-issued temporary passwords for student/technician accounts; dorm brand-name/color/logo/background setup for managers; public dorm branding lookup; active student/technician plan-limit enforcement; scheduled downgrades at period end; separate platform-owner login; platform dashboard, dorm suspension/reactivation/archive/restore, and plan/price management; manager billing summary, server-priced checkout, amount-specific KHQR generation, private receipt upload/read and period-end cancellation; platform payment listing, private receipt read and approve/reject; subscription expiry processing and read-only enforcement after the seven-day grace period.
- A renewal is available starting 30 days before period end and during the seven-day past-due grace period. An upgrade purchased during a trial starts when that trial ends. Cancelled subscriptions receive no further expiry reminders.
- Platform reporting is live: date-filtered approved revenue and payment trends, dorm/subscription status and lifecycle activity, per-dorm plan usage, and CSV exports. Plan management remains the current editor for limits, features, prices, activation and deactivation; plan creation and deletion are not part of this scope.
- Configure dynamic KHQR with `KHQR_BAKONG_ACCOUNT_ID`, `KHQR_MERCHANT_NAME` and `KHQR_MERCHANT_CITY`; set `KHQR_ACCOUNT_TYPE=merchant` and also provide `KHQR_MERCHANT_ID` and `KHQR_ACQUIRING_BANK` for a merchant account. Dynamic QR includes the server-calculated USD amount and expires after 30 minutes; managers can refresh it. Receipt upload and owner approval remain required. `KHQR_IMAGE_PATH` and `KHQR_PAYMENT_URL` are optional legacy fallbacks. Provision the separate platform account with `PLATFORM_ADMIN_NAME`, `PLATFORM_ADMIN_EMAIL` and `PLATFORM_ADMIN_PASSWORD` in the ignored `backend/.env`, then run `npm run platform-admin:create`; the bootstrap script stores only a password hash in the database. Run `npm run billing:process` from a daily scheduler to send reminders and apply expiry transitions. Keep platform credentials and payment settings in the ignored backend `.env`, not source control.

Required pages: `index.html` (problem, solution, how it works, features, pricing and FAQ); `about.html` (DormFix overview and team); `contact.html` (public contact form emailed to platform administrators); `signup.html` (plan/period, account/dorm, summary/terms); legacy `forgot-password.html` and `reset-password.html` URLs (bilingual instructions to contact the dorm manager; no self-service reset); `checkout.html` (amount, KHQR, receipt and approval state); `staff/setup.html` (branding wizard); `staff/billing.html` (plan, usage, dates, renew, upgrade, cancel and payment history); and `platform/` pages for dashboard, dorms, payment review, reports, plans and prices. Interactive pages have loading, empty, error and success states.

Emails use one service with settings in `.env`; in development, messages are printed to the console. Send one-time verification links that expire after 24 hours, plus welcome, payment received/approved/rejected (including reason), expiry (30 days for annual and 2-year plans, 7 and 1 days), and expired emails. Do not send password-reset links.

#### Implementation phases

| ID | Requirement |
| --- | --- |
| SUB-10 | Landing page includes the problem, how it works, features/screenshots, pricing with period switch, FAQ and “Start free trial”; do not invent testimonials, customer counts or statistics. |
| SUB-11 | Validate and hash the manager's signup fields on the server. |
| SUB-12 | Create the dorm, manager and subscription in one transaction. |
| SUB-13 | Activate an account after its manager verifies their email; website sign-in uses login/email and password. |
| SUB-14 | Support KHQR receipt upload and platform-owner approval/rejection through a replaceable payment service. |
| SUB-15 | Never collect or store payment card numbers. |
| SUB-16 | Implement the subscription states and access rules above. |
| SUB-17 | Send required expiry notices; provide 7 days of grace, then enforce read-only access without deleting data. |
| SUB-20 | Show a first-login branding wizard with preview; allow skip and later editing in Settings. |
| SUB-21 | Accept PNG/JPG only, verify file contents and use random file names; logo limit 2 MB, background limit 5 MB, no SVG uploads. |
| SUB-22 | Apply each dorm's branding to its login page and signed-in app header. Use the dorm's brand name and uploaded logo; use DormFix defaults when nothing is configured. |
| SUB-23 | Keep text readable over any background with a dark overlay; warn when a chosen color has low contrast. |
| SUB-30 | Managers create student and technician accounts with temporary passwords using account management. |
| SUB-31 | Enforce active-account plan limits on the server and provide a clear upgrade action. |
| SUB-32 | Billing shows plan, usage bars, days left, expiry, payment history, upgrade, downgrade and cancel. |
| SUB-33 | Upgrades start after approval; downgrades start next period and are blocked while usage exceeds new limits. |
| SUB-34 | Platform dashboard shows dorms, subscriptions, payments awaiting review and monthly income; platform owners cannot read student chats or photos. |
| SUB-35 | Platform owners can view date-filtered revenue/payment trends and dorm/subscription growth, status, expiry and cancellation reports. |
| SUB-36 | Platform owners can compare active students and technicians with each dorm's current plan limits and export reports to CSV. Reports contain no tenant chats or photos. |

#### Definition of done

1. A manager selects a plan, signs up, verifies email, pays when required and receives approval, then sets the dorm brand.
2. The manager creates technician and student accounts and the full repair flow continues to work.
3. A second dorm has distinct branding and cannot see the first dorm's data.
4. Plan limits and subscription expiry behave as specified.
5. All Postman tests pass.

#### SaaS acceptance tests

| Test | Expected |
| --- | --- |
| Buy Pro for 1 year, approved on 15 Jan 2027 | $190; period ends 15 Jan 2028 |
| Buy Starter for 2 years | $162; period is 24 calendar months |
| Renew 10 days early | New period is added after the current end date |
| Starter dorm adds active student number 51 | 409 `PLAN_LIMIT_REACHED` |
| Expired dorm creates a request | 403 `SUBSCRIPTION_READ_ONLY` |
| Browser submits a lower checkout amount | Server price is used |
| Platform owner approves the same payment twice | Second attempt returns 409 |
| Dorm A requests dorm B's receipt or photo | 404 |

### 6. Business rules

#### 6.1 Status flow

A request moves forward in this order: **Submitted → Assigned → In progress → Done**.

| **From** | **To** | **Route** | **Who** | **Extra effect** |
| --- | --- | --- | --- | --- |
| (new) | Submitted | POST /requests | Student | First history row |
| Submitted | Assigned | PATCH /assign | Manager | Needs a technician. Notifies the student |
| Assigned | In progress | PATCH /status | Assigned technician or manager | Notifies the student |
| In progress | Done | PATCH /status | Assigned technician or manager | Requires a submitted cost report, sets completed_at, and notifies the student |
| Done | Assigned | POST /reopen | Owner student | Same technician. Notifies manager and technician |

Every other change returns 409 INVALID_TRANSITION.

#### 6.2 Notification triggers

| **Event** | **Type** | **Receiver** |
| --- | --- | --- |
| Manager assigns a Submitted request | assigned | Student and assigned technician |
| Technician or manager changes the status | status_changed | Student |
| Student reopens a request | reopened | Manager and assigned technician |
| A chat message is sent | new_message | The other side (see BE-64) |

#### 6.3 Data that must never be lost

- Requests have a student-only soft-delete route up to the configured status limit. Messages, history, and notifications have no delete route. Soft-deleted request records and history are retained.

- A reopened request keeps its old history, messages and technician.

- Assignment entries, cost revisions, and manager review decisions are append-only. A latest unapproved or changes-requested cost report is not included in monthly approved spending.

- All multi-step writes (create + history, status + history + notification) use a transaction.

### 7. API contract rules

| **Topic** | **Rule** |
| --- | --- |
| Base URL | http://localhost:3000/api (local). https://<your-subdomain>/api only if the hosting bonus is done |
| Format | JSON, UTF-8. Content-Type: application/json (multipart only for the photo) |
| Authentication | Authorization: Bearer <token> on every route except login |
| Dates | ISO 8601 in UTC with a Z, for example 2026-12-28T09:30:00Z. Store UTC in MySQL and convert on output |
| Field names | camelCase in JSON (roomNumber), snake_case in MySQL (room_number). Convert in one place |
| Success | Single item: the object directly. List: { data, page, limit, total } |
| Allowed values | Status: Submitted, Assigned, In progress, Done. Priority: normal, urgent. Problem type: plumbing, electrical, furniture, appliances, doors_locks, internet_wifi, heating_air_conditioning, other. Roles: student, manager, technician; `platform_admin` in SaaS Phase 4 |

#### 7.1 Error format

{

  "error": "VALIDATION_ERROR",

  "message": "Room number is required.",

  "fields": { "roomNumber": "Required" }

}

| **HTTP** | **error** | **When** |
| --- | --- | --- |
| 400 | VALIDATION_ERROR | Missing or wrong input, wrong id format, unknown filter value |
| 401 | UNAUTHORIZED | No token, wrong token, expired token, wrong login or password |
| 403 | FORBIDDEN | The role is not allowed, or the request belongs to another student |
| 404 | NOT_FOUND | The request, user or message does not exist |
| 409 | INVALID_TRANSITION | The status change or action is not allowed in the current status |
| 500 | SERVER_ERROR | Unexpected error. Log the details on the server, send only a safe message |

A single error-handling middleware must produce every error response, so the front-end can always show message. fields is included for validation errors. Stack traces and SQL errors are never sent to the client.

### 8. Non-functional requirements for the back-end

| **ID** | **Area** | **Requirement** | **Related** |
| --- | --- | --- | --- |
| BE-NF1 | Speed | Opening one request takes well under 5 seconds, and search finds a request in under 10 seconds. Use the indexes in 3.3 and server-side filtering. Aim for under 1 second per call on the demo laptop. | NFR-01, NFR-02 |
| BE-NF2 | Security | Passwords are hashed with bcrypt. Every route except login checks the token and the role. | NFR-05, NFR-06 |
| BE-NF3 | Security | All input is validated on the server. All SQL uses parameterized queries (? placeholders). No SQL is built by joining strings. | NFR-07 |
| BE-NF4 | Security | CORS allows only the front-end origin from CORS_ORIGIN. Secrets live in .env, which is in .gitignore. | NFR-06 |
| BE-NF5 | Security | Uploaded photos are checked for type and size, renamed with a random name, and never executed. | NFR-07 |
| BE-NF6 | Reliability | Requests are never physically erased. Students may soft-delete their own requests only up to the configured status limit, and their history remains in the database. Transactions protect multi-step writes. | NFR-08 |
| BE-NF7 | Maintainability | Code is in the GitHub repository with branches and pull requests. Routes, controllers and business rules are in separate files. Somoun has regular commits. | NFR-09 |
| BE-NF8 | Testing | Every route has a Postman test (see section 9). | NFR-10 |
| BE-NF9 | Compatibility | The API works for the front-end in current Chrome and Edge and in a phone browser (JSON, CORS preflight for PATCH and Authorization header). | NFR-11 |
| BE-NF10 | Operations | The server logs each request (method, route, status code, time) and each error. Logs never contain passwords or tokens. |  |
| BE-NF11 | Demo safety | The API and database run on the presenting laptop the day before the demo. A script resets the demo data (schema + seed) in one command. | NFR-12 |

### 9. Testing requirements (Postman)

Every route must have at least one passing Postman test, and the collection must run from top to bottom for the final presentation. Soriya Mut writes the Postman tests for the team, and Somoun Kea fixes what they find. Test each route in Postman before the front-end connects to it.

#### 9.1 Collection setup

- Environment variables: baseUrl, studentToken, managerToken, technicianToken, requestId, technicianId.

- Login requests save the token into a variable with a test script.

- Folders: Auth, Users, Requests, Manager actions, Technician actions, Student actions, Messages, Notifications.

- The collection and environment are exported into the postman/ folder in the repository.

#### 9.2 Main flow (from the API Documentation, section 9)

| **Step** | **Call** | **Expected result** |
| --- | --- | --- |
| 1 | POST /auth/login as a student, including dormSlug | Token saved in a variable |
| 2 | POST /requests | 201, request created, code returned |
| 3 | POST /auth/login as the manager, including dormSlug | Manager token |
| 4 | GET /requests/open | The new request is in the list |
| 5 | PATCH /requests/:id/priority | Priority is urgent |
| 6 | GET /users?role=technician, then PATCH /requests/:id/assign | Status is Assigned |
| 7 | PATCH /requests/:id/status as the technician | In progress, then Done |
| 8 | GET /notifications as the student | One notification for each change |
| 9 | POST /requests/:id/messages as student, then as staff | Both messages appear in GET /requests/:id/messages |
| 10 | POST /requests/:id/confirm, then /rating | Request confirmed and rated |

#### 9.3 Error and permission tests

| **Test** | **Expected** |
| --- | --- |
| Create a request with an empty room number, a wrong problem type, or a 3-character description | 400 VALIDATION_ERROR with fields |
| Call any route without a token, or with an expired token | 401 UNAUTHORIZED |
| Student calls PATCH /assign, GET /users or GET /requests/open | 403 FORBIDDEN |
| Student opens another student's request or its messages | 403 FORBIDDEN |
| Open a request id that does not exist | 404 NOT_FOUND |
| Change status Submitted → Done, or Done → In progress | 409 INVALID_TRANSITION |
| A technician who is not assigned changes the status | 403 FORBIDDEN |
| Assign a user who is not a technician | 400 VALIDATION_ERROR |
| Confirm a request that is not Done; rate before confirming; submit a second rating | 409 |
| Rating of 0, 6 or 3.5 | 400 VALIDATION_ERROR |
| Empty chat message; message with 501 characters | 400 VALIDATION_ERROR |
| Upload a 6 MB file, or a non-image file | 400 VALIDATION_ERROR |
| Login with a wrong password and with an unknown login | 401, same message |

### 10. Timeline and build order

Build in the order recommended by the API Documentation: Requests (create, list, get), then status and assign, then chat, then notifications. The Should items go last.

| **Week** | **Back-end work** | **Done when** |
| --- | --- | --- |
| W52 | Repository, branches and board with Soriya. MySQL schema and seed data. Express server, auth (login, me, middleware, roles). Requests: create, list, get, open list. First Postman tests. | API creates and lists requests; the front-end can log in and show real data |
| W53 | Priority, assign, status with history. Confirm, rating, reopen. Chat messages with after. Notifications. Photo upload. CORS with the real front-end. Postman tests for every route. Hosting if time allows. | All features work together; Postman collection saved |
| W1 | Fix bugs, code freeze, reset script, run the app on the presenting laptop, help record the backup video. | Final presentation and live demo |

### 11. Definition of done and acceptance

#### 11.1 A route is done when

- It matches the API Documentation (path, method, body, response, error codes).

- It checks the token and the role.

- It validates input and uses parameterized SQL.

- It has a passing Postman test for success and for at least one error case.

- It is merged into the main branch through a pull request.

#### 11.2 Demo checklist the back-end must support

| **#** | **Demo check** | **Back-end items** |
| --- | --- | --- |
| 1 | A student fills in the form and sees a Request ID on the screen | BE-10, BE-11, BE-13 |
| 2 | A student opens the request and sees the status in under 5 seconds | BE-20, BE-26, BE-NF1 |
| 3 | A student sends a message, and the staff see it and reply on the same page | BE-60 to BE-64 |
| 4 | Staff find a request by room, problem type or Request ID in under 10 seconds | BE-21, BE-NF1 |
| 5 | One page shows all requests that are not Done, urgent first | BE-25 |
| 6 | Manager assigns, technician updates status, student sees the change and gets a notification | BE-31 to BE-33, BE-40 to BE-44, BE-70, BE-71 |
| 7 | Student confirms and rates the repair, and can reopen a Done request | BE-52 to BE-56 |
| 8 | The Postman collection runs successfully for every route | Section 9 |
### 12. Resolved integration decisions

- A technician's assigned-work list is `GET /requests/open`; `GET /requests` remains the staff-wide list.
- The request form supports the eight built-in categories, and managers may manage bilingual categories.
- Request photos are optional, configurable up to five JPG/PNG files (no more than 5 MB each, also limited by server configuration).
- Students may edit or soft-delete only their own requests while they remain within the manager-configured status limit. Deletion preserves the request record and history.
- Reopening a completed request returns it to Assigned with the same technician, preserves prior history, stores an optional reason in `status_history.note`, and clears the prior confirmation and rating.
- The assigned technician receives an assignment notification. Chat remains available after a request is Done.
- A student-profile change is applied only after manager approval. Manager account controls do not allow editing manager accounts.

---

## 3. Frontend requirements (FE)

### 1. Purpose and scope

This document lists everything the front-end of DormFix must do. Students use it on their phone to send a repair request, follow its status and chat with the staff. The dorm manager and technicians use it on a laptop to see every request, set priority, assign work and answer students. The front-end talks to the back-end only through the REST API in the API Documentation.

**Goal of the front-end:** a student can send a request and see its status in a few taps, and the staff can find any request in seconds, so no request is lost or forgotten.

##### In scope

- Login and logout for students, dorm managers, technicians and platform owners
- Public landing, pricing, manager signup with email verification
- Manager billing and setup pages as their API phases are implemented

- Student pages: new request form, my requests list, request status page with chat, confirm, rating and reopen

- Staff pages: dashboard with all requests, search and filters, open-requests page, request management (priority, assign, status) and staff chat

- Manager pages: shared system settings, bilingual request categories, and student/technician account management

- English and Khmer language controls, with the Kantumruy Pro font for Khmer

- Profile photo uploads for logged-in users

- In-app notifications (badge and list) after login

- Connecting every page to the API with fetch and async/await

##### Out of scope for this version

- Native mobile app (students use the browser on their phone)

- SMS or push notifications

- WebSockets (the chat refreshes by polling every few seconds)

- User-created request categories (managers control the category list)

- Front-end frameworks are not required. The proposal names plain HTML, CSS and JavaScript.

### 2. Technology and conventions

| **Part** | **Choice** | **Note** |
| --- | --- | --- |
| Markup and style | HTML5 and CSS3 | One shared stylesheet for colors, buttons, forms and badges, plus small page-specific files |
| Script | JavaScript (ES modules, DOM, fetch, async/await) | No jQuery. A small framework is allowed only if the whole team agrees |
| API | REST API from the API Documentation | Base URL local: http://localhost:3000/api. Put it in one constant |
| Layout | Responsive CSS (flexbox or grid, media queries) | Student pages designed phone-first |
| Browsers | Current Chrome and Edge, and a phone browser | NFR-11 |
| Teamwork | GitHub, branches, GitHub Projects board | Both front-end developers have commits |

#### 2.1 Suggested folder structure

frontend/

  index.html              Redirects to login or to the right home page

  login.html

  student/

    new-request.html

    my-requests.html

    request.html          Status, history, chat, confirm, rating, reopen

  staff/

    dashboard.html        All requests, search, filters

    open.html             Not-Done requests, urgent first

    request.html          Manage one request + staff chat
    settings.html         Manager-only system settings and categories
    accounts.html         Manager-only account management

  change-password.html    Required first-login password change

  css/

    base.css              Colors, typography, buttons, forms, badges

    student.css, staff.css

  js/

    config.js             API_BASE_URL, polling intervals

    api.js                fetch wrapper (token, errors)

    auth.js               login, logout, route guard

    ui.js                 toast, loading, empty state, badges, date format

    notifications.js      Badge and notification list (shared)

    chat.js               Polling chat component (shared by both sides)

    pages/                One script per page

  assets/                 Logo, icons

#### 2.2 Who builds what

| **Owner** | **Pages and code** |
| --- | --- |
| Ly Ne | login.html, student/*, and the shared code others reuse: api.js, auth.js, ui.js, base.css. Build the shared code first (W52) so both developers use it. |
| Sysokhreaksmey Pich | staff/* (dashboard, open requests, request management, staff chat), and the shared chat.js and notifications.js together with Ly Ne. |
| Both | Test every page against the real API, review each other's pull requests, agree on file names and CSS variable names. |

**Tip: **While the back-end is not ready, build against the example responses in the API Documentation. A small mock module (a flag in config.js that returns sample JSON instead of calling fetch) lets both front-end developers work in W52 without waiting.

### 3. Pages and routes

| **Page** | **Role** | **API calls** | **Owner** |
| --- | --- | --- | --- |
| index.html | Public | GET /plans | Shared |
| signup.html | Public | GET /plans, POST /signup, GET/POST /signup/payments/:id/* | Shared |
| verify-email.html | Public | POST /auth/verify-email, /auth/resend-verification | Shared |
| login.html | Everyone | POST /auth/login, GET /auth/me; direct locked-out users to dorm manager | Ly Ne |
| forgot-password.html, reset-password.html | Public | Explain that users must contact their dorm manager; no recovery API | Shared |
| change-password.html | Logged-in users with a temporary password | POST /auth/change-password | Shared |
| student/new-request.html | Student | POST /requests | Ly Ne |
| student/my-requests.html | Student | GET /requests | Ly Ne |
| student/request.html?id= | Student | GET /requests/:id, confirm, rating, reopen, messages | Ly Ne |
| staff/dashboard.html | Manager, technician | GET /requests (q, status, priority, problemType, page, limit) | Sysokhreaksmey |
| staff/open.html | Manager, technician | GET /requests/open | Sysokhreaksmey |
| staff/request.html?id= | Manager, technician | GET /requests/:id, priority, assign, status, messages, GET /users?role=technician | Sysokhreaksmey |
| staff/settings.html | Manager | GET, PUT /settings; GET, POST, PATCH /categories | Shared |
| staff/accounts.html | Manager | GET, POST, PATCH /users | Shared |
| staff/setup.html (Phase 3) | Manager | GET, PUT /branding | Shared |
| staff/billing.html (Phase 2) | Manager | GET /billing, POST /billing/checkout, POST /billing/payments/:id/receipt, POST /billing/cancel | Shared |
| platform/*.html (Phase 4) | Platform owner | GET /platform/dorms, /platform/payments; PATCH /platform/payments/:id, /platform/dorms/:id/status | Shared |
| Notification badge and list | All logged-in users | GET /notifications, PATCH /notifications/:id/read | Shared |

After login the user goes to a home page that depends on the role: a student to **My requests**, the manager and technicians to **Open requests**. The id of a request is passed in the URL (?id=12), so a page can be refreshed or shared without losing its place.

### 4. Shared requirements (all pages)

#### 4.1 Login, session and role guard

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| FE-01 | The login page has a login name field, a password field (hidden input) and a Log in button. Both fields are checked before sending. On success it saves the token and user and goes to the home page of the role. | Must | FR-01, FR-02 |
| FE-02 | A wrong login or password shows the server message under the form, keeps the login name, and clears the password. The button is disabled while the request runs, so it cannot be sent twice. | Must | FR-01 |
| FE-03 | Every page except login runs a guard when it loads: no token goes to the login page; otherwise call GET /auth/me. If the answer is 401, delete the token and go to login with the message "Your session expired. Please log in again." | Must | FR-03, NFR-06 |
| FE-04 | The guard checks the role. A student who opens a staff page (or the reverse) is sent to their own home page. The menu shows only links the role may use. | Must | FR-03 |
| FE-05 | A Log out button is on every page. It deletes the token and user data and goes to the login page. | Must | FR-04 |
| FE-06 | The header shows the user's name and role. | Should | FR-02 |
| FE-07 | The token is saved in localStorage (inside try/catch) so a refresh keeps the user logged in until the token expires after 8 hours. | Must | API 2.1 |
| FE-08 | The public landing page and login page provide example account buttons. Clicking one fills the matching seeded username and password; the user then clicks Sign in to authenticate normally. | Should |  |

**Important: **Hiding buttons only improves the experience. The server checks roles too. Never rely on the front-end for security.

#### 4.2 API client (`api.js`)

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| FE-10 | One function wraps fetch: adds Authorization: Bearer <token>, sets Content-Type: application/json for JSON bodies, parses JSON and returns the data. No page calls fetch directly. | Must | API 1, 2.1 |
| FE-11 | For the photo, send FormData and do not set Content-Type by hand (the browser sets the boundary). | Should | FR-06 |
| FE-12 | Every error is turned into one object with status, error, message and fields, matching the API error format. A network failure becomes a friendly message such as "Cannot reach the server. Check your connection and try again." | Must | API 2.4 |
| FE-13 | Central handling: 401 logs the user out (FE-03); 403 shows the message and a button back to the home page; 404 shows a "Request not found" state; 409 shows the message and reloads the data; 500 shows "Something went wrong, please try again". | Must | API 2.4 |
| FE-14 | The base URL and polling intervals live only in config.js, so switching to the hosted URL changes one line. | Must | API 1 |

#### 4.3 Feedback, loading and errors

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| FE-20 | Every list and detail page shows a loading state while waiting (spinner or skeleton), an empty state ("You have no requests yet" with a button to create one), and an error state with a Retry button. | Must | NFR-01 |
| FE-21 | Buttons that call the API are disabled while the call runs, to stop double clicks (for example two requests created by one tap). | Must | FR-07 |
| FE-22 | Success and failure messages appear as a toast or inline message (for example "Status updated"). They use aria-live so screen readers read them. | Must |  |
| FE-23 | Server validation errors (fields) are shown next to the matching input, with the main message above the form. | Must | FR-09 |
| FE-24 | Never show raw error objects, stack traces or HTTP codes to the user. | Must |  |

#### 4.4 Showing data safely and clearly

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| FE-30 | All user text (description, chat messages, names, reasons) is inserted with textContent (or escaped), never with innerHTML. This stops script injection through chat or descriptions. | Must | NFR-07 |
| FE-31 | Dates from the API are ISO 8601 UTC. Show them in the user's local time in one format, for example 29 Dec 2026, 10:00. Use one formatDate function everywhere. | Must | API 1 |
| FE-32 | A null technician shows "Not assigned yet". A null estimatedTime shows "Not set yet". | Must | FR-11 |
| FE-33 | Status and priority are always shown as a badge with a text label and a color (see section 7), never by color alone. | Must | NFR-03 |
| FE-34 | The Request ID shown to people is the code (for example DF-0012), never the raw id. | Must | FR-07 |
| FE-35 | If photos are attached, show each photo as a small thumbnail that opens larger. Each thumbnail must have alt text. | Should | FR-06 |

#### 4.5 Notifications (shared)

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| FE-40 | After login, every page shows a bell with a badge of the unread count from GET /notifications?unread=true. The badge is hidden when the count is 0. | Must | FR-13 |
| FE-41 | The count is refreshed when a page loads and then every 15 to 30 seconds while the tab is visible. Polling pauses when the tab is hidden. | Must | FR-13 |
| FE-42 | Clicking the bell opens a list (newest first) with the notification text, time and a different style for unread. Clicking one calls PATCH /notifications/:id/read and opens the request page of its requestId. | Must | FR-13 |
| FE-43 | Types assigned, status_changed, reopened and new_message each have a small icon or label. An unknown type still shows its text. | Should | API 8 |
| FE-44 | When the count goes up while the user is on the page, show a short toast with the new text. | Should | FR-13 |

### 5. Student pages (Ly Ne)

Student pages are used on a phone first. They must work well from 320 px wide, with large touch targets and no sideways scrolling.

#### 5.1 New request form

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| FE-50 | Form fields: **Room number** (text, pre-filled from user.roomNumber, editable), **Problem type** (active categories from the API, with English and Khmer labels), **Description** (textarea), **Photos** (optional file input within configured limits). | Must | FR-05, FR-06 |
| FE-51 | Check before sending: room number not empty; problem type chosen; description 5 to 1000 characters (show a live counter). Show a clear message next to each wrong field. Do not send the form if it is wrong. | Must | FR-09 |
| FE-52 | Photo check before upload: JPG or PNG only, within the system's configured count and size limits, with previews and Remove buttons. Say clearly that photos are optional. | Should | FR-06 |
| FE-53 | Send POST /requests, using multipart/form-data when photos are included. While waiting, disable the button and show "Sending...". | Must | FR-05 |
| FE-54 | On 201, show a confirmation screen with the **Request ID** (code) in large text, the status Submitted, and two buttons: "View this request" and "Back to my requests". | Must | FR-07, FR-08 |
| FE-55 | If the server returns 400, show the field messages and keep what the student typed. | Must | FR-09 |

#### 5.2 My requests list

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| FE-60 | Call GET /requests. Show each request as a card (phone) with: Request ID, problem type, room, status badge, priority badge if urgent, technician name or "Not assigned yet", and created date. Newest first, as returned by the server. | Must | FR-10 |
| FE-61 | A student sees only their own requests. The page never shows other students' data (the API already restricts this). | Must | FR-12 |
| FE-62 | Tapping a card opens the request status page. A "New request" button is always visible. | Must | FR-05 |
| FE-63 | Use paging (page, limit) with a "Load more" button or Next/Previous buttons when total is bigger than the items shown. | Should | API 6 |
| FE-64 | Optional status filter (All, Open, Done) using the status parameter. | Should | FR-21 |
| FE-65 | Requests that are Done but not confirmed show a small "Please confirm" hint, so the student remembers to close the loop. | Should | FR-27 |

#### 5.3 Request status page

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| FE-70 | Call GET /requests/:id and show: Request ID, problem type, room, description, photo, priority, current status, technician's name, estimated time. The status must be visible without scrolling on a phone and appear in under 5 seconds. | Must | FR-11, NFR-01 |
| FE-71 | Show a progress bar with the four steps (Submitted, Assigned, In progress, Done). Steps already reached are marked, the current step is highlighted. | Must | FR-11 |
| FE-72 | Show the history as a timeline from history: status, who changed it (changedBy), and date and time. | Must | FR-11, FR-19 |
| FE-73 | If the request belongs to another student, the API returns 403: show "You cannot open this request" with a back button. | Must | FR-12 |
| FE-74 | The page refreshes the request data every 15 to 30 seconds (and after each action) while visible, so a status change appears without a manual refresh. | Should | FR-13 |
| FE-75 | Below the details, show the chat (section 5.4). | Must | FR-23 |

#### 5.4 Chat (student side, shared component)

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| FE-80 | Show messages in time order with the sender's name, role and time. The student's own messages are aligned to one side and staff messages to the other, with different colors. | Must | FR-24 |
| FE-81 | A text box and a Send button (Enter sends on desktop; on phones Enter makes a new line and the button sends). Check: trim spaces, 1 to 500 characters, show a counter. Empty messages are not sent. | Must | FR-23 |
| FE-82 | On load, call GET /requests/:id/messages. Then poll every 3 to 5 seconds with ?after=<last message id> and append only the new messages. Never reload or flicker the whole list. | Must | FR-25 |
| FE-83 | Do not duplicate messages: a message just sent by the user and the same message returned by polling must appear once (use the message id). | Must | FR-24 |
| FE-84 | Scroll to the newest message after sending. When new messages arrive while the user has scrolled up, do not jump; show a "New messages" button. | Should |  |
| FE-85 | Stop polling when the tab is hidden or the user leaves the page (clearInterval, visibilitychange), and continue when it is visible again. Only one timer may run at a time. | Must | FR-25 |
| FE-86 | If sending fails, keep the typed text and show an error with a Retry option. | Must |  |
| FE-87 | The chat works for the owner student and for staff only. A 403 shows a clear message. | Must | FR-26 |

#### 5.5 Confirm, rate and reopen

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| FE-90 | When the status is Done and confirmedByStudent is false, show a clear box: "The technician marked this as done. Is the problem fixed?" with buttons **Yes, it is fixed** (POST /confirm) and **No, the problem is still there / came back** (reopen). | Must | FR-27 |
| FE-91 | After confirming, show a rating of 1 to 5 stars (buttons or radio inputs with labels, not only icons) and a Submit button that calls POST /rating. When rating is already set, show the stars as read-only with "Thank you for your rating". | Should | FR-28 |
| FE-92 | Reopen opens a small form with a reason (optional, max 500 characters) and calls POST /reopen. After success, reload the request: the status is Assigned again and the timeline shows the reopen. | Should | FR-29 |
| FE-93 | Reopen is available while the status is Done, also after confirmation, as the API allows it. Ask "Are you sure?" before sending. | Should | FR-29 |
| FE-94 | When the API answers 409 (for example the status is no longer Done), show the message and reload the request. | Must | API 6 |

### 6. Staff pages (Sysokhreaksmey Pich)

Staff pages are designed for a laptop or desktop screen (1024 px and wider) and must still be usable on a tablet. The manager has all actions. A technician sees the same pages with fewer buttons.

#### 6.1 Dashboard: all requests, search and filters

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| FE-100 | Call GET /requests and show a table with columns: Request ID, Room, Problem type, Priority, Status, Technician, Estimated time, Created, Updated. Each row opens the request management page. | Must | FR-14 |
| FE-101 | A search box sends q to the server (room, Request ID or problem type, for example B-204, DF-0012, plumbing). Wait 300 ms after the last key before calling the API, and ignore old answers if a newer search was sent. Results appear in well under 10 seconds. | Must | FR-20, NFR-02 |
| FE-102 | Filters for Status, Priority and Problem type (drop-downs) that use the API parameters. A "Clear filters" button resets everything. Filters and search work together. | Should | FR-21 |
| FE-103 | Paging with page and limit (20 per page), a page indicator and the total count ("Showing 1 to 20 of 57"). | Must | API 6 |
| FE-104 | Urgent rows are visibly marked (badge plus a color stripe). Status and priority use the badges in section 7. | Must | FR-15, FE-33 |
| FE-105 | Empty result shows "No requests match your search" with a Clear filters button. | Must |  |
| FE-106 | The table has a Refresh button and refreshes automatically every 30 to 60 seconds while visible, keeping the current search and filters. | Should | FR-22 |

#### 6.2 Open requests page

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| FE-110 | Call GET /requests/open and show every request that is not Done. Keep the server order (urgent first, then oldest first). Do not re-sort in the browser. | Must | FR-22 |
| FE-111 | This is the home page of the manager and technicians. It shows a count of open requests and a separate count of urgent ones. | Must | FR-22 |
| FE-112 | Show how long each request has been waiting (for example "3 days") from createdAt, so old requests stand out. | Should | FR-22 |
| FE-113 | A technician sees only the open requests assigned to them (the API filters this). The page text says "Your assigned requests". | Must | FR-17 |
| FE-114 | Requests that are Submitted (no technician yet) are highlighted for the manager as "Needs assignment". | Should | FR-16 |

#### 6.3 Request management page

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| FE-120 | Call GET /requests/:id and show all details: Request ID, student name, room, problem type, description, photo, priority, status, technician, estimated time, rating, confirmed or not, and the history timeline. | Must | FR-11, FR-19 |
| FE-121 | **Priority (manager only):** a control to switch between normal and urgent, calling PATCH /priority. After success update the badge and show a toast. | Must | FR-15 |
| FE-122 | **Assign (manager only):** a drop-down filled from GET /users?role=technician and a date-time input for the estimated time. Send technicianId and estimatedTime as ISO 8601 UTC (convert from the local input). Both fields are required. Allowed again to change the technician or time, but hidden when the status is Done. | Must | FR-16 |
| FE-123 | **Status buttons:** show only the next allowed step. Assigned shows "Start work" (→ In progress). In progress shows "Mark as done" (→ Done). Submitted shows the text "Assign a technician first". Done shows no status button. Ask for confirmation before "Mark as done". | Must | FR-18 |
| FE-124 | A technician sees the status buttons only on requests assigned to them. For others the buttons are hidden and the page is read-only except the chat. | Must | FR-17, FR-18 |
| FE-125 | After every action, reload the request so the page always shows the data from the server, and the new history row appears. | Must | FR-19 |
| FE-126 | A 409 INVALID_TRANSITION or 403 shows the server message and reloads the request (another staff member may have changed it). | Must | API 2.4 |
| FE-127 | If the student reopened the request, show the reopen reason from the timeline note (when the API provides it) and highlight it. | Should | FR-29 |

#### 6.4 Staff chat

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| FE-130 | The management page contains the same chat component as the student page (FE-80 to FE-87), with the student's name shown in the heading. | Must | FR-23 to FR-26 |
| FE-131 | Staff messages show the sender's name and role (Manager or Technician), so the student knows who is answering. | Must | FR-24 |
| FE-132 | On the open and dashboard lists, requests with an unread new_message notification show a small "New message" marker. | Should | FR-13 |

### 7. Design and usability requirements

#### 7.1 Status and priority badges

| **Value** | **Label** | **Suggested color** | **Meaning** |
| --- | --- | --- | --- |
| Submitted | Submitted | Grey | The student has sent it |
| Assigned | Assigned | Blue | Given to a technician |
| In progress | In progress | Amber | Work has started |
| Done | Done | Green | Finished, the student confirms or reopens |
| urgent | Urgent | Red | Shown on top in the open list |
| normal | Normal | No badge or light grey | Default |

Define the colors as CSS variables in base.css so they are the same on all pages.

#### 7.2 Responsive design, usability and accessibility

| **ID** | **Requirement** | **Priority** | **Related** |
| --- | --- | --- | --- |
| FE-140 | Student pages work well at 320 to 480 px wide: one column, text at least 16 px, buttons and links at least 44 px high, no horizontal scrolling. | Must | NFR-03 |
| FE-141 | Staff pages work on laptop and desktop screens. On narrow screens the table scrolls sideways inside its own box, or turns into cards, without breaking the page. | Must | NFR-04 |
| FE-142 | Every page has <meta name="viewport" content="width=device-width, initial-scale=1"> and a clear <title>. | Must | NFR-03 |
| FE-143 | A student can send a request without training: the form has one screen, short labels, and helper text. The main action is the most visible button. | Must | NFR-03 |
| FE-144 | Every input has a visible <label>. Keyboard focus is visible, and forms can be used with the keyboard. Text and background have enough contrast. | Should | NFR-03 |
| FE-145 | Use plain, short English that matches the labels in the API (Submitted, Assigned, In progress, Done). | Must |  |
| FE-146 | Navigation: a top bar (or bottom bar on phones for students) with My requests, New request, language control and notification bell. For staff: Open requests, All requests, manager-only tools, the bell and Log out. | Must | FR-03 |

#### 7.3 Language, profile and manager tools

- The language selector supports English and Khmer. Use Kantumruy Pro whenever Khmer is active; a user's saved preference takes precedence over the system default.
- Student notifications and language controls stay in the page header, separate from the navigation sidebar.
- Every signed-in user can upload or remove their own JPG/PNG profile photo.
- Managers can change dorm/contact details, default language, request edit/delete status limits, notification behavior, and photo limits.
- Managers can create bilingual request categories and activate/deactivate them without losing old request references.
- Managers can create and edit student/technician accounts, reset temporary passwords, and activate/deactivate accounts. New and reset temporary passwords must be changed at next sign-in; deactivation preserves history.

### 8. Non-functional requirements for the front-end

| **ID** | **Area** | **Requirement** | **Related** |
| --- | --- | --- | --- |
| FE-NF1 | Speed | The student sees the status of a request in under 5 seconds after opening it. Show a loading state at once, and request only the data the page needs. | NFR-01 |
| FE-NF2 | Speed | Staff find any request in under 10 seconds. Search is done on the server with a short delay after typing, not by loading everything. | NFR-02 |
| FE-NF3 | Usability | Student pages are responsive for phones. Staff pages work on laptops. | NFR-03, NFR-04 |
| FE-NF4 | Security | Escape all user text (FE-30). Never put the password anywhere except the login request. Remove the token on logout and on 401. | NFR-05, NFR-07 |
| FE-NF5 | Reliability | Polling timers are stopped when the page is hidden or closed. A failed poll does not break the page; it retries on the next interval. | NFR-12 |
| FE-NF6 | Maintainability | No duplicated code: one API client, one chat component, one badge function, one date function. Code is in GitHub with branches, and both front-end developers have commits. | NFR-09 |
| FE-NF7 | Compatibility | Works in current Chrome and Edge and in a phone browser. | NFR-11 |
| FE-NF8 | Demo safety | The app runs on the presenting laptop the day before the demo, with the real API. A 2-minute backup video is recorded. | NFR-12 |

### 9. Rules per status (what the screen shows)

This table keeps the student page and the staff page consistent with the back-end status rules.

| **Status** | **Student sees** | **Manager can** | **Assigned technician can** |
| --- | --- | --- | --- |
| Submitted | Status, no technician ("Not assigned yet"), chat | Set priority, assign a technician and estimated time | Nothing (not assigned yet), can read |
| Assigned | Technician name and estimated time, chat | Change priority, technician or time; change status to In progress | Start work (→ In progress) |
| In progress | Status, technician, estimated time, chat | Change priority, technician or time; mark Done | Mark as done (→ Done) |
| Done | Confirm box, then rating. Reopen button, chat | Read only; chat | Read only; chat |
| Reopened (Assigned again) | Timeline shows the reopen; chat | See it on the open list again | See it on their open list again |

### 10. Testing requirements

Postman tests belong to the API, but the front-end needs its own checks. Before the code freeze, both front-end developers run this list against the real API with the seed accounts.

| **#** | **Check** | **Expected** |
| --- | --- | --- |
| 1 | Log in as student, manager and technician with right and wrong passwords | Correct home page for each role; clear error for a wrong password |
| 2 | Open a staff URL while logged in as a student, and a student URL as staff | Redirected to the user's own home page |
| 3 | Submit the form empty, with a 3-character description, with a wrong photo type | Messages beside each field; nothing sent |
| 4 | Submit a valid request | Request ID (DF-xxxx) on screen; request visible in My requests and on the staff list |
| 5 | Open the request as the student | Status and details shown in under 5 seconds |
| 6 | Student sends a message; staff reply on another browser window | Each side sees the other's message within a few seconds, once only |
| 7 | Search the staff list by room, Request ID and problem type | Correct request found in under 10 seconds |
| 8 | Open requests page with urgent and normal requests | Urgent first, then oldest first; Done requests are not shown |
| 9 | Manager sets urgent, assigns a technician; technician starts and finishes the work | Badges and timeline update; student sees a notification for each change |
| 10 | Student confirms, rates, then reopens a Done request | Each step works; request returns to the open list as Assigned |
| 11 | Wait until the token expires, or delete it, then use a page | Sent to login with a session-expired message |
| 12 | Stop the back-end and use a page | Friendly "cannot reach the server" message with Retry; no blank page |
| 13 | Check at 360 px and at 1280 px wide, in Chrome, Edge and a phone browser | No broken layout, no sideways scrolling on student pages |
| 14 | Type <b>test</b> or a script tag in a description and a chat message | Shown as plain text, never run |

### 11. Timeline and build order

| **Week** | **Front-end work** | **Done when** |
| --- | --- | --- |
| W52 | Repository and board, shared api.js, auth.js, ui.js, base.css. Login page and role guard. Student new-request form and My requests list (Ly Ne). Staff dashboard list with search, built on the sample responses and then on the real API (Sysokhreaksmey). | A student can create and see a request; staff can see the list |
| W53 | Request status page, timeline, chat component, confirm, rating and reopen (Ly Ne). Open requests page, request management actions, staff chat, filters (Sysokhreaksmey). Notification badge and list (both). Connect all pages to the real API. Responsive polish. | All features work together with the back-end |
| W1 | Fix bugs, code freeze, run the test list in section 10, check phone and laptop layouts, rehearse the demo, help record the backup video. | Final presentation and live demo |

### 12. Acceptance: demo checklist

The project is accepted when all of these pass in the live demo.

| **#** | **Demo check** | **Front-end items** |
| --- | --- | --- |
| 1 | A student fills in the form and sees a Request ID on the screen | FE-50 to FE-54 |
| 2 | A student opens the request and sees the status in under 5 seconds | FE-60, FE-70, FE-71, FE-NF1 |
| 3 | A student sends a message in a request, and the staff see it and reply on the same page | FE-80 to FE-87, FE-130, FE-131 |
| 4 | Staff search by room, problem type or Request ID and find the request in under 10 seconds | FE-101, FE-NF2 |
| 5 | One page shows all requests that are not Done, urgent first | FE-110, FE-111 |
| 6 | The manager assigns a technician, the technician updates the status, the student sees the change and gets a notification | FE-121 to FE-125, FE-40 to FE-42, FE-74 |
| 7 | The student confirms the repair is fixed, and can reopen a Done request | FE-90 to FE-93 |
| 8 | The Postman collection runs for every route (checked together with the back-end) | FE-14, section 10 |

### 13. Resolved integration decisions

| **#** | **Topic** | **Decision** |
| --- | --- | --- |
| 1 | Technician work list | Use `GET /requests/open` for assigned work. `GET /requests` remains the staff-wide list; technicians cannot act on requests assigned to someone else. |
| 2 | Reopen reason | The API returns the optional reason as a history entry `note`. Show it when present (FE-127 is Should). |
| 3 | Done reminder | Show a confirmation hint on the student's request card and notify the student when the request becomes Done. |
| 4 | Notification language | Show server-provided notification text without translating it in the front end. |
| 5 | Room number on a new request | Pre-fill it from the student's account, but allow the student to edit it. |
| 6 | Chat after completion | Keep chat available after a request is Done. |
| 7 | CORS | Configure the allowed front-end origins through `CORS_ORIGIN`; document any changed local or hosted address in the setup instructions. |
| 8 | Proposal wording | Interpret "orders" in the proposal timeline as repair requests. |
