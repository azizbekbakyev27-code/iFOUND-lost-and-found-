-- ===== iFOUND database schema =====
-- Safe to run many times: IF NOT EXISTS skips tables that are already there.

CREATE TABLE IF NOT EXISTS items (
    id             SERIAL PRIMARY KEY,
    type           TEXT NOT NULL CHECK (type IN ('lost', 'found')),
    title          TEXT NOT NULL,
    description    TEXT NOT NULL,
    location       TEXT NOT NULL,
    happened_on    DATE NOT NULL,
    photo          TEXT,
    reporter_name  TEXT NOT NULL,
    reporter_phone TEXT NOT NULL,
    status         TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'returned')),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
