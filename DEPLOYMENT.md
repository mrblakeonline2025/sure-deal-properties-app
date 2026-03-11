# Deployment Guide: Sure Deal Properties

This guide explains how to deploy the Sure Deal Properties platform with a separate frontend and backend, and how to connect to external databases like Supabase (PostgreSQL) or MySQL.

## 1. Architecture Overview

- **Backend**: Node.js/Express API (currently using `better-sqlite3`).
- **Frontend**: React/Vite SPA.
- **Communication**: The frontend connects to the backend via the `VITE_API_BASE_URL` environment variable.

## 2. Separate Deployment

### Backend Deployment (e.g., Heroku, DigitalOcean, Render)
1. Set up a Node.js environment.
2. Set the following environment variables:
   - `PORT`: The port the server should listen on.
   - `FRONTEND_URL`: The URL where your frontend is hosted (for CORS).
   - `DATABASE_PATH`: Path to your SQLite file (if using SQLite).
3. Run `npm install` and `npm start`.

### Frontend Deployment (e.g., Vercel, Netlify, S3)
1. Build the frontend: `npm run build`.
2. Set the environment variable:
   - `VITE_API_BASE_URL`: The full URL of your deployed backend (e.g., `https://api.yourdomain.com`).
3. Deploy the contents of the `dist/` folder.

## 3. Connecting to External Databases

To move from SQLite to a production database, follow these steps:

### Option A: Supabase (PostgreSQL)
1. Install the PostgreSQL driver: `npm install pg @types/pg`.
2. Update `server.ts` to use `pg` instead of `better-sqlite3`.
3. Example connection:
   ```typescript
   import { Pool } from 'pg';
   const pool = new Pool({
     connectionString: process.env.DATABASE_URL,
     ssl: { rejectUnauthorized: false }
   });
   // Replace db.prepare().run() with pool.query()
   ```

### Option B: MySQL
1. Install the MySQL driver: `npm install mysql2`.
2. Update `server.ts` to use `mysql2`.
3. Example connection:
   ```typescript
   import mysql from 'mysql2/promise';
   const connection = await mysql.createConnection(process.env.DATABASE_URL);
   // Replace db.prepare().run() with connection.execute()
   ```

## 4. Production Security Checklist
- [ ] Change `FRONTEND_URL` from `*` to your actual domain.
- [ ] Implement JWT or a similar session management system (currently using mock auth).
- [ ] Ensure `GEMINI_API_KEY` is kept secret and only used on the server if possible (though currently used in frontend for direct access).
- [ ] Use HTTPS for both frontend and backend.
