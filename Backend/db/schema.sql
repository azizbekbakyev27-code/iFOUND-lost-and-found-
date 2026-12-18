-- ===== iFOUND database schema =====
-- Safe to run many times: IF NOT EXISTS skips anything that is already there.
-- The server runs this file automatically when it starts (see db/index.js).

-- People who signed up
CREATE TABLE IF NOT EXISTS users (
    id            SERIAL PRIMARY KEY,
    name          TEXT NOT NULL,
    email         TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,              -- bcrypt hash, never the password itself
    is_admin      BOOLEAN NOT NULL DEFAULT false,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Lost and found reports. One table for both, told apart by "type".
CREATE TABLE IF NOT EXISTS items (
    id          SERIAL PRIMARY KEY,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type        TEXT NOT NULL CHECK (type IN ('lost', 'found')),
    title       TEXT NOT NULL,
    category    TEXT NOT NULL CHECK (category IN
                  ('wallet', 'phone', 'keys', 'bag', 'documents', 'electronics', 'clothing', 'other')),
    description TEXT NOT NULL,
    location    TEXT NOT NULL,
    happened_on DATE NOT NULL,                -- the day it was lost or found
    photo       TEXT,                         -- file name in Backend/uploads, optional
    status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'returned')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS items_browse_idx ON items (type, status, created_at DESC);
CREATE INDEX IF NOT EXISTS items_user_idx   ON items (user_id);

-- One private chat per item and person (the other person is the item's owner)
CREATE TABLE IF NOT EXISTS conversations (
    id         SERIAL PRIMARY KEY,
    item_id    INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    starter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (item_id, starter_id)
);

CREATE TABLE IF NOT EXISTS messages (
    id              SERIAL PRIMARY KEY,
    conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body            TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    read_at         TIMESTAMPTZ                -- NULL = not read yet by the other person
);
CREATE INDEX IF NOT EXISTS messages_conversation_idx ON messages (conversation_id, id);

-- Login sessions, so people stay logged in when the server restarts
CREATE TABLE IF NOT EXISTS sessions (
    sid    TEXT PRIMARY KEY,
    sess   JSONB NOT NULL,
    expire TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expire_idx ON sessions (expire);

-- ===== Forgot password =====
-- One active 6-digit reset code per person. Only a hash of the code is stored, never the code.
CREATE TABLE IF NOT EXISTS password_reset_codes (
    user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    code_hash  TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    attempts   INTEGER NOT NULL DEFAULT 0,   -- wrong guesses for this code
    sent_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Left over from an earlier version that asked for a code at sign-up
DROP TABLE IF EXISTS email_codes;
ALTER TABLE users DROP COLUMN IF EXISTS email_verified_at;
