// =========================================================
// Shared page pieces: header, tabs, footer, item cards,
// dates, toasts, confirm dialogs and form errors.
// Load after api.js and before the page's own script.
// =========================================================

const ICONS = {
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    chat: '<path d="M4 5h16v11H9l-5 4V5z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
    pin: '<path d="M12 21s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    tag: '<path d="M3 12V4h8l10 10-8 8L3 12z"/><circle cx="7.5" cy="8.5" r="1.5"/>',
    person: '<circle cx="12" cy="7" r="3.5"/><path d="M5 21v-1a7 7 0 0 1 14 0v1"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    back: '<path d="M15 6l-6 6 6 6"/>',
    camera: '<rect x="3" y="7" width="18" height="13" rx="2"/><circle cx="12" cy="13.5" r="3.5"/><path d="M8 7l2-3h4l2 3"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
    send: '<path d="M4 12l16-8-6 17-3-7-7-2z"/>',
    box: '<path d="M3 7l9-4 9 4v10l-9 4-9-4V7z"/><path d="M3 7l9 4 9-4M12 11v10"/>'
};

function icon(name) {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;
}

const CATEGORIES = {
    wallet: "Wallet or purse",
    phone: "Phone",
    keys: "Keys",
    bag: "Bag or backpack",
    documents: "Documents or cards",
    electronics: "Electronics",
    clothing: "Clothing",
    other: "Something else"
};

// ----- Text and dates -----

function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

// "2026-11-30" -> "30 Nov 2026" (read as UTC so it never shifts a day)
function formatDay(isoDay) {
    if (!isoDay) return "";
    const date = new Date(isoDay + "T00:00:00Z");
    return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(date);
}

function timeAgo(isoTime) {
    const then = new Date(isoTime);
    const seconds = Math.round((Date.now() - then.getTime()) / 1000);
    if (seconds < 60) return "just now";
    if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
    if (seconds < 172800) return "yesterday";
    return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(then);
}

function clockTime(isoTime) {
    return new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(new Date(isoTime));
}

function todayIso() {
    const now = new Date();
    const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 10);
}

function params() {
    return new URLSearchParams(location.search);
}

// ----- Item pieces -----

function typePill(type) {
    return type === "lost"
        ? '<span class="pill pill-lost">Lost</span>'
        : '<span class="pill pill-found">Found</span>';
}

function statusPill(status) {
    return status === "returned" ? '<span class="pill pill-returned">Returned</span>' : "";
}

function photoHtml(item, className = "item-photo", alt = "") {
    if (item.photo_url) {
        return `<img class="${className}" src="${escapeHtml(item.photo_url)}" alt="${escapeHtml(alt)}" loading="lazy">`;
    }
    return `<div class="photo-placeholder">${icon("box")}<span>No photo</span></div>`;
}

function itemCard(item) {
    return `
        <a class="item-card" href="/pages/item.html?id=${encodeURIComponent(item.id)}">
            ${photoHtml(item, "item-photo", item.title)}
            <div class="item-body">
                <div class="pills">${typePill(item.type)}${statusPill(item.status)}</div>
                <div class="item-title">${escapeHtml(item.title)}</div>
                <div class="item-meta">
                    <span>${icon("pin")}${escapeHtml(item.location)}</span>
                    <span>${icon("calendar")}${escapeHtml(formatDay(item.happened_on))}</span>
                </div>
            </div>
        </a>`;
}

function skeletonCards(count) {
    return Array.from({ length: count }, () => '<div class="skeleton" aria-hidden="true"></div>').join("");
}

function emptyState({ iconName = "search", title, text, actionHtml = "" }) {
    return `<div class="empty">${icon(iconName)}<h3>${escapeHtml(title)}</h3><p>${escapeHtml(text)}</p>${actionHtml}</div>`;
}

// ----- Header, tabs and footer -----

let currentUser = null;

function initials(name) {
    return String(name || "?").trim().charAt(0).toUpperCase() || "?";
}

function renderHeader(user, active) {
    const header = document.getElementById("site-header");
    if (!header) return;
    const link = (key, href, label, extra = "") =>
        `<a href="${href}"${active === key ? ' aria-current="page"' : ""}>${label}${extra}</a>`;

    header.innerHTML = `
        <div class="container">
            <a class="wordmark" href="/"><span class="wordmark-dot" aria-hidden="true"></span>iFOUND</a>
            <nav class="main-nav" aria-label="Main">
                ${link("browse", "/pages/browse.html", "Browse")}
                ${link("messages", "/pages/messages.html", "Messages", '<span class="nav-badge" data-unread hidden></span>')}
                ${link("mine", "/pages/my-reports.html", "My reports")}
                ${link("help", "/pages/help.html", "Help")}
            </nav>
            <div class="header-actions">
                <a class="btn btn-amber btn-small btn-report" href="/pages/report.html">${icon("plus")}Report an item</a>
                ${user
                    ? `<a class="avatar" href="/pages/my-reports.html" title="${escapeHtml(user.name)}" aria-label="Your account: ${escapeHtml(user.name)}">${escapeHtml(initials(user.name))}</a>`
                    : `<a class="header-link" href="/pages/login.html">Log in</a>
                       <a class="btn btn-light btn-small" href="/pages/signup.html">Sign up</a>`}
            </div>
        </div>`;
}

function renderTabbar(user, active) {
    const bar = document.getElementById("tabbar");
    if (!bar) return;
    const tab = (key, href, label, iconName, extra = "") =>
        `<a class="tab${key === "report" ? " tab-report" : ""}" href="${href}"${active === key ? ' aria-current="page"' : ""}>
            ${key === "report" ? `<span class="tab-icon">${icon(iconName)}</span>` : icon(iconName)}${label}${extra}
        </a>`;
    bar.setAttribute("aria-label", "Main");
    bar.innerHTML = `<div class="tabbar-inner">
        ${tab("browse", "/pages/browse.html", "Browse", "search")}
        ${tab("report", "/pages/report.html", "Report", "plus")}
        ${tab("messages", "/pages/messages.html", "Messages", "chat", '<span class="nav-badge" data-unread hidden></span>')}
        ${tab("mine", user ? "/pages/my-reports.html" : "/pages/login.html", user ? "Me" : "Log in", "user")}
    </div>`;
}

function renderFooter() {
    const footer = document.getElementById("site-footer");
    if (!footer) return;
    footer.innerHTML = `
        <div class="container">
            <a class="wordmark" href="/"><span class="wordmark-dot" aria-hidden="true"></span>iFOUND</a>
            <nav aria-label="Footer">
                <a href="/pages/browse.html?type=found">Found items</a>
                <a href="/pages/browse.html?type=lost">Lost items</a>
                <a href="/pages/report.html">Report an item</a>
                <a href="/pages/help.html">Help &amp; safety</a>
                <a href="/pages/help.html#contact">Contact</a>
            </nav>
            <span>Lost &amp; found for stations, metros and airports.</span>
        </div>`;
}

let emailDelivery = "email";   // "console" in development: codes are printed in the server terminal

async function refreshUnread() {
    if (!currentUser || !currentUser.email_verified) return;
    try {
        const { count } = await api.get("/me/unread");
        document.querySelectorAll("[data-unread]").forEach(badge => {
            badge.textContent = count > 9 ? "9+" : String(count);
            badge.hidden = count === 0;
        });
    } catch {
        // a missed badge update is not worth bothering anyone about
    }
}

// A strip under the header for people who haven't confirmed their email yet
function renderVerifyBanner() {
    if (!currentUser || currentUser.email_verified || location.pathname === "/pages/verify.html") return;
    const header = document.getElementById("site-header");
    if (!header || document.querySelector(".verify-banner")) return;
    header.insertAdjacentHTML("afterend", `
        <div class="verify-banner" role="status">
            <div class="container">
                ${icon("info")}
                <span>Confirm your email to report items and send messages. We sent a code to <b>${escapeHtml(currentUser.email)}</b>.</span>
                <a class="btn btn-amber btn-small" href="${verifyUrl()}">Enter the code</a>
            </div>
        </div>`);
}

// Every page starts with this. Returns the logged-in user, or null.
// With requireLogin, visitors are sent to the login page and come back afterwards.
// With requireVerified, people who haven't confirmed their email go to the code page first.
async function initPage({ active = "", requireLogin = false, requireVerified = false } = {}) {
    try {
        const me = await api.get("/auth/me");
        currentUser = me.user;
        emailDelivery = me.email_delivery === "console" ? "console" : "email";
    } catch {
        currentUser = null;
    }
    renderHeader(currentUser, active);
    renderTabbar(currentUser, active);
    renderFooter();
    renderVerifyBanner();

    if ((requireLogin || requireVerified) && !currentUser) {
        location.replace(loginUrl());
        return new Promise(() => {});   // the page stops here while the browser leaves
    }
    if (requireVerified && !currentUser.email_verified) {
        location.replace(verifyUrl());
        return new Promise(() => {});
    }
    if (currentUser) {
        refreshUnread();
        setInterval(refreshUnread, 30000);
    }
    return currentUser;
}

function loginUrl() {
    return "/pages/login.html?next=" + encodeURIComponent(location.pathname + location.search);
}

function verifyUrl(next = location.pathname + location.search) {
    return "/pages/verify.html?next=" + encodeURIComponent(next);
}

// Only allow coming back to a page on this site
function safeNext(value, fallback = "/pages/browse.html") {
    return value && value.startsWith("/") && !value.startsWith("//") ? value : fallback;
}

// ----- Feedback -----

function toast(message, { error = false } = {}) {
    let area = document.querySelector(".toast-area");
    if (!area) {
        area = document.createElement("div");
        area.className = "toast-area";
        area.setAttribute("role", "status");
        area.setAttribute("aria-live", "polite");
        document.body.append(area);
    }
    const note = document.createElement("div");
    note.className = "toast" + (error ? " error" : "");
    note.textContent = message;
    area.append(note);
    setTimeout(() => note.remove(), 4000);
}

// A styled yes/no question. Resolves to true or false.
function confirmAction({ title, text, confirmLabel = "Confirm", danger = false }) {
    return new Promise(resolve => {
        const dialog = document.createElement("dialog");
        dialog.className = "confirm";
        dialog.innerHTML = `
            <h2>${escapeHtml(title)}</h2>
            <p>${escapeHtml(text)}</p>
            <div class="form-actions">
                <button class="btn btn-ghost" value="no" type="button">Cancel</button>
                <button class="btn ${danger ? "btn-danger" : "btn-primary"}" value="yes" type="button">${escapeHtml(confirmLabel)}</button>
            </div>`;
        document.body.append(dialog);
        const finish = answer => {
            dialog.close();
            dialog.remove();
            resolve(answer);
        };
        dialog.addEventListener("click", event => {
            if (event.target === dialog) finish(false);             // clicked outside
            const button = event.target.closest("button");
            if (button) finish(button.value === "yes");
        });
        dialog.addEventListener("cancel", event => {
            event.preventDefault();
            finish(false);
        });
        dialog.showModal();
        dialog.querySelector('[value="yes"]').focus();
    });
}

function setBusy(button, busy) {
    if (!button) return;
    button.disabled = busy;
    button.setAttribute("aria-busy", busy ? "true" : "false");
}

// Show an ApiError on a form: one message under each field, and a summary at the top
function showFormErrors(form, error) {
    clearFormErrors(form);
    const fields = (error && error.fields) || {};
    let first = null;
    for (const [name, message] of Object.entries(fields)) {
        const input = form.querySelector(`[name="${CSS.escape(name)}"]`);
        const field = input && input.closest(".field");
        if (!field) continue;
        field.classList.add("has-error");
        const note = document.createElement("p");
        note.className = "field-error";
        note.id = `${name}-error`;
        note.textContent = message;
        field.append(note);
        input.setAttribute("aria-invalid", "true");
        input.setAttribute("aria-describedby", note.id);
        first = first || input;
    }
    const box = form.querySelector(".form-error");
    if (box) {
        box.textContent = error ? error.message : "";
        box.hidden = !error;
    }
    (first || box)?.focus?.();
}

function clearFormErrors(form) {
    form.querySelectorAll(".field-error").forEach(note => note.remove());
    form.querySelectorAll(".has-error").forEach(field => field.classList.remove("has-error"));
    form.querySelectorAll("[aria-invalid]").forEach(input => {
        input.removeAttribute("aria-invalid");
        input.removeAttribute("aria-describedby");
    });
    const box = form.querySelector(".form-error");
    if (box) box.hidden = true;
}
