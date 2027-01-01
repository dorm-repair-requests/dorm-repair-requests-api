|  | Passerelles Numériques Cambodia – BP 511 St. 371, PhumTropeangChhuk (BoreySorla) Sangkat Tek Thla, Khan Russey Keo, Phnom Penh info@passerellesnumeriques.org +855 (023) 99 55 00 |
| --- | --- |

Proposal: Dorm Repair Request Tracker

JavaScript Team Project · WEP & SNAC Generation 2027

# Cover information

| **Item** | **Details** |
| --- | --- |
| Project title | DormFix: Dorm Repair Request Tracker |
| Class / Group | Class A · Group 01 |
| Members and roles | Soriya Mut (team lead, DevOps), Somoun Kea (back-end), Ly Ne (front-end), Sysokhreaksmey Pich (front-end) |
| Follow-up teacher | Yon Yen |
| Date | 22 December 2026 |

# 1. Introduction

Many students live in the dorm. When something breaks in the room, like a water tap, a toilet, a light or a socket, they have to ask the dorm staff to fix it. Right now students tell the staff by phone call or go and tell them in person. Nothing is written down, and the student cannot see what happens after that.

To understand the problem, we made an online survey with 15 questions. 11 dorm students answered (10 from Year 2 and 1 from Year 1). We asked how they send repair requests, what problems they have, how long the repair takes, if they get any update, and what they want to improve. We also asked them to give a score from 1 to 5 for the current system.

This proposal explains the problem we found, our objectives, the solution we plan to build, how our team will work, and the risks we expect. We will build and present the solution by W1.

# 2. Problem statement

Students report repair problems by phone call or in person, so there is no record and no confirmation. They cannot see if anyone is working on their request. Many requests are slow, lost or ignored.

**Evidence from our research:**

- All 8 students who had sent a request used a phone call (5) or told the staff in person (3). Nobody used an online system.

- Only 2 of 11 students always get an update after they send a request. The other 9 get an update only sometimes or rarely.

- 6 of 11 students said a repair takes 4 days or more. Only 1 said it is fixed on the same day.

- 6 of 11 students said a request was ignored, lost or repeated at least once. One student wrote: “I requested a leaking pipe repair, waited over a week with no response, and found out my request was lost.”

- Tracking the request status got the lowest score of all questions (3.09 out of 5). 5 of 11 students asked for an online form, status tracking or notifications. One student also wants to contact the technician online and get a faster reply.

**Impact:** students wait for days and do not know if anyone will come. Some have to send the same request again. One student said the bathroom was fixed, but the problem came back after a few days. Without a record, the staff also cannot easily see which requests are still waiting.

# 3. Objectives

By the final presentation in W1, DormFix will reach these objectives:

| **Objective** | **How we will check it at the demo** |
| --- | --- |
| Students can send a repair request online, without calling or going to the office | A student fills in the form and sees a Request ID on the screen |
| Students can check the status of their request online | A student opens the request and sees the status in under 5 seconds |
| Students and staff can talk about a request inside the app | A student sends a message in a request, and the staff see it and reply on the same page |
| Staff can find any request quickly | Staff search by room, problem type or Request ID and find it in under 10 seconds |
| No request is lost or forgotten | One page shows all requests that are not Done yet, urgent ones first |

# 4. Proposed solution

DormFix is a web app for dorm repair requests. Students use it on their phone to report a problem, follow it and chat with the staff, without calling or going to the office. The dorm manager and technicians use it on a dashboard to record, assign and follow every request, and to answer the students.

**How it works:**

1. A student finds a problem in the room. They log in to DormFix and fill in a short form: room number, problem type, description and up to five optional photos. Problem types include plumbing, electrical, furniture, appliances, doors and locks, internet and Wi-Fi, heating and air conditioning, and other.

2. The app gives the request a unique Request ID and shows a confirmation on the screen. The request appears on the staff dashboard.

3. The dorm manager sets the priority (urgent or normal) and gives the request to a technician. The technician updates the status when the work moves on: *Submitted → Assigned → In progress → Done*.

4. The student opens DormFix and sees the status, the technician’s name and the estimated time. The student also gets a notification when the status changes.

5. On the page of the request, the student and the staff can chat. The student can add details or ask a question, and the staff can reply. Messages stay saved with the request.

6. When the repair is finished, the technician marks the request *Done*. The student checks that the problem is fixed and confirms it. The student can also rate the service, or open the request again if the problem comes back.

**Technologies we will use:**

| **Part** | **Technology** |
| --- | --- |
| Front-end | HTML, CSS, JavaScript (DOM, fetch, async/await) |
| Back-end API | Node.js with Express |
| Database | MySQL |
| API testing | Postman |
| Teamwork | GitHub repository and GitHub Projects board |
| Hosting (DevOps bonus, if time allows) | A cloud server with a domain and subdomain |

**Options we compared:**

| **Option** | **Good points** | **Weak points** |
| --- | --- | --- |
| A. Students call or message staff, and staff reply by hand | Free, nothing to build | Staff must reply to every message by hand; no list of all requests; requests can still get lost; students cannot see the status |
| B. Buy existing maintenance software | Ready to use, has many features | Costs money every month; made for big companies or hotels, not for a dorm with a few technicians; hard to change; we learn nothing |
| C. Our own web app with request form, status tracking, chat and staff dashboard (our choice) | Students send and check requests by themselves; talk with staff and see every request in one place; fits our dorm | Takes time to build and test |

We chose option C. It solves the two main problems, lost requests and no updates, and it costs nothing for the dorm. It is also the best option for our learning, because we practise JavaScript, a Node.js API and a database on a real case.

# 5. Team roles and timeline

**Team roles:**

| **Member** | **Role** | **Main responsibilities** |
| --- | --- | --- |
| Soriya Mut | Team lead and DevOps | Plans the work and runs the GitHub Projects board. Sets up the repository and branches. Writes Postman tests for every route. Hosts the app on a cloud server with a domain. Prepares the slides and the final demo. |
| Somoun Kea | Back-end developer | Builds the Express server and the MySQL tables (users, requests, messages). Writes the API for login, requests (create, list, update status, assign technician) and chat messages. |
| Ly Ne | Front-end developer | Builds the student pages in HTML, CSS and JavaScript: login, new request form, my requests list, request status page and chat. Connects them to the API with fetch. |
| Sysokhreaksmey Pich | Front-end developer | Builds the staff dashboard: request list with search and filter, priority, assign technician, update status, and the staff chat page. Connects it to the API with fetch. |

Everyone writes JavaScript code and has commits in the repository.

**Timeline:**

| **Week** | **Main work** | **Result at the end of the week** |
| --- | --- | --- |
| W52 | Research, proposal, repo and board set-up, database and Requests API, first student pages | Proposal approved at the check-in; API creates and lists orders |
| W53 | Status updates, technician assignment, staff dashboard, chat, connect pages to the API, Postman tests, hosting if time allows | All features work together; Postman collection saved |
| W1 | Fix bugs, code freeze, slides, rehearsal | Final presentation and live demo |

# 6. Risks

| **Risk** | **Likelihood** | **Our plan** |
| --- | --- | --- |
| We learn Node.js and MySQL more slowly than planned | Medium | Build the Requests API first, follow the official docs, ask the teacher at the W53 check-in |
| A team member is sick for some days | Medium | Every task is on the board with notes, so another member can continue it |
| Front-end and API do not connect (errors, CORS) | Medium | Test each API route in Postman before connecting it to a page |
| The chat takes longer than planned | Medium | Keep it simple: messages saved in the database and refreshed every few seconds |
| Live demo fails on presentation day | Low | Run the app on the presenting laptop the day before and record a 2-minute backup video |

# 7. Conclusion

DormFix helps with a real problem in the dorm. Our survey showed that repair requests are slow, lost or ignored, and that students cannot see what happens to them. With DormFix, students send and follow their requests and chat with the staff, and the staff see every request in one place.

**Expected benefits:**

- Students save time. They see the status and chat with the staff, so they do not need to call again and again.

- Staff see all requests in one list and do not lose them.

- Our team gains real experience with JavaScript, a Node.js API, a database and teamwork on GitHub.

The project is small enough to finish in two weeks, and the dorm could really use it.

JavaScript Team Project · WEP & SNAC Generation 2027 · Page
