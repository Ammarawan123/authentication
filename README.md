# Authentication

A React authentication client and Express API with PostgreSQL storage. The API supports account registration with email or phone verification, login, logout, current-user lookup, and password reset.

## Requirements

- Node.js and npm
- PostgreSQL
- Email provider credentials for email verification and password reset
- Twilio credentials if phone verification is needed

## Setup

### 1. Configure the backend

In `backend/config.env`, set the following variables. Keep real credentials out of source control.

```env
PORT=4000
FRONTEND_URL=http://localhost:5173
DATABASE_URL=postgresql://postgres:your_password@localhost:5432/auth_db

JWT_SECRET_KEY=replace_with_a_long_random_secret
JWT_EXPIRE=7d

SMTP_HOST=smtp.gmail.com
SMTP_SERVICE=gmail
SMTP_PORT=465
SMTP_MAIL=your_email@example.com
SMTP_PASSWORD=your_email_provider_app_password

# Required only for phone verification
TWILIO_SID=your_twilio_account_sid
TWILIO_AUTH_TOKEN=your_twilio_auth_token
TWILIO_PHONE_NUMBER=your_twilio_phone_number
```

Create a PostgreSQL database matching the database name in `DATABASE_URL`. Then initialize its users table from the backend directory:

```bash
cd backend
psql -d auth_db -f database/schema.sql
```

Install dependencies and start the API:

```bash
npm install
npm start
```

The API listens on the port configured by `PORT` (4000 by default).

### 2. Start the frontend

In a separate terminal:

```bash
cd client
npm install
npm run dev
```

Vite serves the frontend at `http://localhost:5173` by default. `FRONTEND_URL` in the backend config must match the frontend's origin exactly. Restart the backend after changing its config.

## API routes

All routes are prefixed with `/api/v1/user`.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/register` | Register and send a verification code |
| `POST` | `/otp-verification` | Verify an account |
| `POST` | `/login` | Log in |
| `GET` | `/logout` | Log out; requires the auth cookie |
| `GET` | `/me` | Get the current user; requires the auth cookie |
| `POST` | `/password/forgot` | Request a password-reset link |
| `PUT` | `/password/reset/:token` | Set a new password |

Authentication uses an HTTP-only cookie. The client sends credentials with API requests.

## Project structure

```text
backend/
  app.js
  server.js
  controllers/
  database/
    dbconnection.js
    schema.sql
  middlewares/
  models/
  routes/
  utils/
  config.env
client/
  src/
```

Unverified accounts are periodically removed after 30 minutes. Passwords are hashed with bcrypt before storage.

## Troubleshooting

- **CORS error:** Make sure `FRONTEND_URL` matches the address shown by Vite, then restart the backend.
- **Database relation does not exist:** Run `database/schema.sql` against the database named in `DATABASE_URL`.
- **Verification email/SMS fails:** Check the corresponding SMTP or Twilio configuration in `backend/config.env`.
