# DormFix Backend

Express + MySQL REST API for the DormFix dorm repair request and SaaS management platform.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and configure your MySQL database, `JWT_SECRET`, and `CORS_ORIGIN`.
3. Initialize the database:
   ```bash
   npm run db:migrate
   npm run seed
   ```
4. Start the API server:
   ```bash
   npm run dev
   ```
5. Run tests:
   ```bash
   npm test
   ```

## Structure

- `src/` — Express app, routes, controllers, middleware, services, and config
- `db/` — SQL schema, migrations, seed scripts, and billing lifecycle jobs
- `test/` — Node.js test suite (`node --test`)
- `postman/` — Postman collections
- `docs/` — Project proposal, requirements, and API documentation
- `uploads/` — Runtime uploaded files (ignored by Git)
