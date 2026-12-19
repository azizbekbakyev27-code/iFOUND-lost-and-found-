# iFOUND — Lost & found for public places

A lost-and-found website for busy public places: train stations, metros, airports and bus
terminals. People who find something report it, people who lost something search for it,
and the two talk in a **private chat**, so nobody has to share a phone number or email.

## Project history

I started iFOUND as my **sophomore-year project**. In my **third year** I came back to it to
turn it into a complete, working website.

### Sophomore year: the first version

- **Pages:** plain HTML, CSS and JavaScript: a landing page, log in and sign up, "report lost"
  and "report found" forms, lists of recent reports, and an item page.
- **Server:** a small Express server with routes for `/lost` and `/found`. It saved reports
  in JSON files and photos in an `uploads` folder.
- **Not finished:**
  - Login only lived in the browser; there were no real accounts.
  - Every report showed the reporter's phone number to everyone.
  - The "report found" form sent empty data.
  - Most of the code sat in a few large files.

### Third year: what changed

1. **Organized the project:** pages, styles, scripts and images each in their own folder,
   and the server split into routes, middleware and database files.
2. **A real database:** PostgreSQL (Neon online, or a built-in local database for
   development) instead of JSON files.
3. **Real accounts:** sign-up and login with hashed passwords and sessions, plus input checks,
   safe photo uploads, rate limits and security headers. Sign-up checks that the email's domain
   can really receive email, and a forgotten password is reset with a 6-digit code sent by email.
4. **Private messages:** owner and finder talk inside iFOUND, so phone numbers are no longer
   shown. Also new: possible matches, "My reports", and "mark as returned".
5. **A full redesign:** phone first, light and dark themes, and a new landing page.
6. **Automated tests:** 21 API tests run with `npm test`.
7. **Images I'm allowed to use:** the stock photos from the first version were replaced
   with a free Unsplash photo, and the landing page now shows a preview of a real iFOUND chat,
   built in HTML and CSS (see [Images](#images)).

## What it does

- **Browse and search** found and lost items by words, place and category, without an account.
- **Accounts**: sign up, log in and log out. Passwords are stored as bcrypt hashes, and
  sessions are kept in the database.
- **Real email check**: sign-up asks DNS whether the part after the @ exists and accepts email,
  so typos like `gmail.cmo` and made-up domains are refused. No code is needed to sign up.
- **Forgot password**: "Forgot password?" on the login page emails a 6-digit code (sent with
  Brevo). With it you choose a new password, get logged in, and other devices are logged out.
- **Report** a lost or found item, with an optional photo (JPG, PNG, WEBP or GIF, up to 5 MB).
- **Possible matches**: on your own report, see open reports from the other list with the
  same category, place or title words.
- **Private messages** per item between the owner and one other person, with unread badges.
  Others only ever see your first name and initial.
- **My reports**: edit, delete, mark as returned, or reopen.
- **Help & safety** page, a 404 page, and a phone-first design with light and dark themes.

## Run it on your computer

You need **Node.js 22.12 or newer** (you have 24). From the project folder:

```
npm install
npm run dev
```

Open **http://localhost:3000**. Stop the server with **Ctrl + C**.

The commands work from the project folder or from `Backend`. The project folder's
`package.json` passes them on to `Backend`, where the app lives.

That's all. With no database settings, the app uses **PGlite**: a full PostgreSQL that runs
inside Node. Nothing to install or sign up for. Its files live **outside the project**, in
`C:\Users\<you>\AppData\Local\ifound\pglite` on Windows (`~/.local/share/ifound/pglite`
elsewhere). That's on purpose: OneDrive and Dropbox turn files into "cloud placeholders" that
a database can't open, and syncing a database while it writes can damage it. The server
prints the folder it uses when it starts.

### Settings (`Backend/.env`)

Copy `Backend/.env.example` to `Backend/.env` and fill in:

| Setting | What it is |
|---|---|
| `PORT` | The local port, `3000` by default. |
| `SESSION_SECRET` | Long random text that signs the login cookie. Make one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Required in production. |
| `DATABASE_URL` | **Optional.** Leave empty for the local database. To use **Neon**: Neon → your project → Connect → copy the connection string, and change `sslmode=require` to `sslmode=verify-full`. |
| `PGLITE_DIR` | **Optional.** A different folder for the local database. Never pick a OneDrive or Dropbox folder. |
| `BREVO_API_KEY` | Sends the password reset codes through [Brevo](https://www.brevo.com). **Optional on your computer:** without it, the code is printed in the terminal where the server runs. **Required online.** |
| `EMAIL_FROM` | The sender address you confirmed in Brevo (Senders). Needed with `BREVO_API_KEY`. |
| `EMAIL_FROM_NAME` | The sender name people see, `iFOUND` by default. |

If your Neon database still has the first test `items` table from Phase 1, the server stops
with a message telling you to run `npm run db:reset -- --yes` once.

### Commands (from the project folder or `Backend`)

| Command | What it does |
|---|---|
| `npm run dev` | Starts the server and restarts it whenever you save a file |
| `npm start` | Starts the server (used in production) |
| `npm test` | Runs the 21 API tests on a fresh in-memory database |
| `npm run db:check` | Checks the database connection |
| `npm run db:setup` | Creates the tables (the server also does this on start) |
| `npm run db:reset -- --yes` | **Deletes everything** and creates empty tables (development only) |

## How it's built

```
Lost-and-Found-/
├── Backend/                    Node.js + Express 5
│   ├── server.js               prepares the database, then starts the app
│   ├── app.js                  builds the app: security headers, sessions, routes, pages
│   ├── db/
│   │   ├── schema.sql          users, items, conversations, messages, sessions, password reset codes
│   │   ├── index.js            query(): Neon via "pg", or PGlite when DATABASE_URL is empty
│   │   ├── session-store.js    keeps login sessions in the database
│   │   └── check.js / setup.js / reset.js
│   ├── routes/
│   │   ├── auth.js             /api/auth/...           sign up, log in, forgot password, me
│   │   ├── items.js            /api/items/...          browse, report, edit, delete, matches
│   │   ├── me.js               /api/me/...             my reports, unread count
│   │   └── conversations.js    /api/conversations/...  private chats
│   ├── services/               email domain check, sending emails (Brevo), reset codes
│   ├── middleware/             who is logged in, photo uploads, spam limits, errors
│   ├── validation/schemas.js   input rules (zod)
│   └── tests/api.test.js       node:test + supertest
│
└── Frontend/                   plain HTML, CSS and JavaScript, no build step
    ├── index.html              landing page
    ├── 404.html
    ├── pages/                  browse, item, report, messages, my-reports, login, signup, reset-password, help
    ├── css/app.css             the whole design system (light and dark)
    ├── js/
    │   ├── api.js              talks to /api
    │   ├── ui.js               header, tabs, cards, dates, toasts, dialogs, form errors
    │   └── <page>.js           one script per page
    └── assets/                 photos and the favicon
```

### API

All JSON, all under `/api`. "Owner" means the person who posted the item, and the server checks
it on every request.

| Method | Path | Who | Does |
|---|---|---|---|
| POST | `/auth/signup` | anyone | Create an account and log in (refuses email domains that can't receive email) |
| POST | `/auth/login` | anyone | Log in (rate limited) |
| POST | `/auth/logout` | member | Log out |
| POST | `/auth/forgot-password` | anyone | Email a 6-digit reset code to `{ email }` (same answer whether or not the account exists) |
| POST | `/auth/reset-password` | anyone | `{ email, code, password }`: set a new password and log in (5 tries per code) |
| GET | `/auth/me` | anyone | The logged-in user, or `null` |
| GET | `/items?type=found&q=&category=&status=open&page=1` | anyone | Search, 12 per page |
| GET | `/items/:id` | anyone | One item |
| POST | `/items` | member | Report an item (form with optional `photo`) |
| PATCH | `/items/:id` | owner | Edit, change photo, or set `status` to `returned` / `open` |
| DELETE | `/items/:id` | owner or admin | Delete it, with its photo and chats |
| GET | `/items/:id/matches` | owner | Possible matches from the other list |
| POST | `/items/:id/conversations` | member | Open, or reuse, a chat with the poster |
| GET | `/me/items` | member | My reports with unread counts |
| GET | `/me/unread` | member | Unread messages, for the badge |
| GET | `/conversations` | member | My chats |
| GET | `/conversations/:id` | in that chat | What the chat is about |
| GET | `/conversations/:id/messages?after=ID` | in that chat | New messages (also marks them read) |
| POST | `/conversations/:id/messages` | in that chat | Send a message |

### Security in short

- **Passwords:** bcrypt hashes only. A wrong email and a wrong password give the same answer.
- **Reset codes:** 6 random digits, stored only as a hash, valid for 15 minutes, 5 wrong tries
  per code, a new one at most once a minute.
- **Sessions:** a new session id on login; cookies are `httpOnly` and `SameSite=Lax`, and
  `Secure` in production.
- **Database:** every query uses `$1, $2` placeholders, never glued strings.
- **Input:** every form and query string is checked with zod on the server.
- **Uploads:** images only, 5 MB at most, saved under a random name chosen by the server. Only a
  clean copy is kept, made with [sharp](https://sharp.pixelplumbing.com): hidden details such as
  the GPS location in phone photos are removed.
- **Spam limits:** per account, 20 reports, 60 edits and 20 new chats an hour, and 60 messages
  every 10 minutes.
- **Headers:** helmet sets them, including a content policy that only allows this site's own
  scripts.
- **Privacy:** nobody else ever sees your email or full name.

## Images

Every image in the site is either made for this project or free to use:

| File | What it is |
|---|---|
| `Frontend/assets/images/station-hero.jpg`, `station-hero-small.jpg` | Photo by [Alex Heuvink](https://unsplash.com/@heuvink) on [Unsplash](https://unsplash.com/photos/train-station-at-daytime-Yk7U1aYCPio), free to use under the [Unsplash License](https://unsplash.com/license) |
| `Frontend/assets/icons/favicon.svg` | The iFOUND icon, drawn in code |

Photos people upload with their reports are stored by the server (`Backend/uploads`) and are
not part of the repository.

## Going online (later)

The app is ready for a host like Render: set `NODE_ENV=production`, `SESSION_SECRET`, a
Neon `DATABASE_URL`, and `BREVO_API_KEY` + `EMAIL_FROM` (the server won't start online without them), with `Backend` as the root folder and `npm start` as the start command.
One thing to change first: free hosts wipe their disk on every restart, so uploaded photos
should move to a storage service such as Cloudinary (see the build plan).
