// ===== The iFOUND app =====
// Builds the Express app without starting it, so the tests can use it too.
// server.js starts it for real.
const path = require("path");
const express = require("express");
const helmet = require("helmet");
const session = require("express-session");

const { DatabaseSessionStore } = require("./db/session-store");
const { loadUser } = require("./middleware/auth");
const { UPLOADS_DIR } = require("./middleware/upload");
const { apiNotFound, pageNotFound, errorHandler } = require("./middleware/errors");
const auth = require("./routes/auth");
const items = require("./routes/items");
const me = require("./routes/me");
const conversations = require("./routes/conversations");

const FRONTEND_DIR = path.join(__dirname, "..", "Frontend");
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

// Old page addresses from before the redesign, so old links and bookmarks still work
const OLD_PAGES = {
    "/pages/home.html": "/pages/browse.html",
    "/pages/recent-found.html": "/pages/browse.html?type=found",
    "/pages/recent-lost.html": "/pages/browse.html?type=lost",
    "/pages/report-found.html": "/pages/report.html?type=found",
    "/pages/report-lost.html": "/pages/report.html?type=lost",
    "/pages/view.html": "/pages/browse.html"
};

function sessionSecret(isProduction) {
    if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
    if (isProduction) throw new Error("SESSION_SECRET is missing. Set it in the server's environment.");
    console.warn("SESSION_SECRET is not set; using a development-only secret. Set it in .env.");
    return "dev-only-secret-change-me";
}

function createApp() {
    const isProduction = process.env.NODE_ENV === "production";
    const app = express();

    // On Render the app sits behind a proxy; this lets secure cookies and rate limits see the real visitor
    if (isProduction) app.set("trust proxy", 1);

    // Security headers. The content policy only allows our own files plus Google Fonts.
    app.use(helmet({
        contentSecurityPolicy: {
            directives: {
                "default-src": ["'self'"],
                "script-src": ["'self'"],
                "style-src": ["'self'", "https://fonts.googleapis.com"],
                "font-src": ["'self'", "https://fonts.gstatic.com"],
                "img-src": ["'self'", "data:", "blob:"],
                "connect-src": ["'self'"],
                "object-src": ["'none'"],
                "frame-ancestors": ["'none'"],
                "base-uri": ["'self'"],
                "form-action": ["'self'"],
                "upgrade-insecure-requests": isProduction ? [] : null
            }
        }
    }));

    app.use(express.json({ limit: "100kb" }));
    app.use(express.urlencoded({ extended: false, limit: "100kb" }));

    app.use(session({
        name: auth.SESSION_COOKIE,
        secret: sessionSecret(isProduction),
        store: new DatabaseSessionStore(),
        resave: false,
        saveUninitialized: false,       // no cookie until someone logs in
        rolling: true,                  // each visit pushes the 30 days forward
        cookie: {
            httpOnly: true,             // page scripts can't read it
            sameSite: "lax",            // other sites can't send it with their forms
            secure: isProduction,       // HTTPS only on the real site
            maxAge: THIRTY_DAYS_MS
        }
    }));

    // ----- API -----
    const api = express.Router();
    api.use(loadUser);
    api.use("/auth", auth.router);
    api.use("/items", items.router);
    api.use("/me", me.router);
    api.use("/conversations", conversations.router);
    api.use(apiNotFound);
    app.use("/api", api);

    // ----- Photos and pages -----
    app.use("/uploads", express.static(UPLOADS_DIR, { maxAge: "7d", index: false }));

    app.get(Object.keys(OLD_PAGES), (req, res) => res.redirect(301, OLD_PAGES[req.path]));
    app.use(express.static(FRONTEND_DIR, { extensions: ["html"] }));
    app.use(pageNotFound);

    app.use(errorHandler);
    return app;
}

module.exports = { createApp };
