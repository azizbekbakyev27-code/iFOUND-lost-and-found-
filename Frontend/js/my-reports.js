// =========================================================
// My reports: open and returned tabs, quick actions, and the account box
// =========================================================

let reports = [];
let tab = "open";

function reportRow(item) {
    const unread = item.unread
        ? `<span class="unread-note">${item.unread} new message${item.unread === 1 ? "" : "s"}</span>`
        : item.chats ? `<span class="small muted">${item.chats} chat${item.chats === 1 ? "" : "s"}</span>` : "";
    const toggle = item.status === "open"
        ? `<button class="btn btn-primary btn-small" data-action="returned" data-id="${item.id}">${icon("check")}Mark returned</button>`
        : `<button class="btn btn-ghost btn-small" data-action="reopen" data-id="${item.id}">Reopen</button>`;
    return `
        <article class="report-row">
            ${photoHtml(item, "thumb", item.title)}
            <div class="report-info">
                <div class="pills">${typePill(item.type)}${statusPill(item.status)}</div>
                <h3><a href="/pages/item.html?id=${item.id}">${escapeHtml(item.title)}</a></h3>
                <div class="item-meta">
                    <span>${icon("pin")}${escapeHtml(item.location)}</span>
                    <span>${icon("calendar")}${escapeHtml(formatDay(item.happened_on))}</span>
                    ${unread}
                </div>
            </div>
            <div class="report-actions">
                ${item.unread ? '<a class="btn btn-amber btn-small" href="/pages/messages.html">Open messages</a>' : ""}
                <a class="btn btn-ghost btn-small" href="/pages/report.html?edit=${item.id}">Edit</a>
                ${toggle}
            </div>
        </article>`;
}

function render() {
    const open = reports.filter(r => r.status === "open");
    const returned = reports.filter(r => r.status === "returned");
    document.getElementById("count-open").textContent = `(${open.length})`;
    document.getElementById("count-returned").textContent = `(${returned.length})`;
    document.querySelectorAll("[data-tab]").forEach(button => {
        button.setAttribute("aria-pressed", String(button.dataset.tab === tab));
    });

    const list = tab === "open" ? open : returned;
    const box = document.getElementById("reports");
    if (list.length) {
        box.innerHTML = list.map(reportRow).join("");
        return;
    }
    box.innerHTML = tab === "open"
        ? emptyState({
            iconName: "box",
            title: reports.length ? "Nothing open right now" : "You haven't reported anything yet",
            text: "Lost something, or found something that isn't yours? Report it and people can message you.",
            actionHtml: '<a class="btn btn-amber" href="/pages/report.html">Report an item</a>'
        })
        : emptyState({
            iconName: "check",
            title: "No returned items yet",
            text: "When an item is back with its owner, mark the report as returned and it moves here."
        });
}

async function load() {
    try {
        reports = (await api.get("/me/items")).items;
        render();
    } catch (error) {
        document.getElementById("reports").innerHTML =
            emptyState({ iconName: "info", title: "Couldn't load your reports", text: error.message });
    }
}

async function setUpMyReports() {
    const user = await initPage({ active: "mine", requireLogin: true });

    document.getElementById("account-avatar").textContent = initials(user.name);
    document.getElementById("account-name").textContent = user.name;
    document.getElementById("account-email").textContent = user.email;
    document.getElementById("account").hidden = false;

    if (params().get("deleted")) {
        toast("Report deleted.");
        history.replaceState(null, "", location.pathname);
    }

    await load();

    document.querySelectorAll("[data-tab]").forEach(button => {
        button.addEventListener("click", () => {
            tab = button.dataset.tab;
            render();
        });
    });

    document.getElementById("reports").addEventListener("click", async event => {
        const button = event.target.closest("[data-action]");
        if (!button) return;
        const status = button.dataset.action === "returned" ? "returned" : "open";
        setBusy(button, true);
        try {
            const { item } = await api.patch(`/items/${button.dataset.id}`, { status });
            reports = reports.map(r => (r.id === item.id ? { ...r, ...item } : r));
            render();
            toast(status === "returned" ? "Marked as returned. It's in the Returned tab now." : "Report reopened.");
        } catch (error) {
            toast(error.message, { error: true });
            setBusy(button, false);
        }
    });

    document.getElementById("logout").addEventListener("click", async () => {
        try {
            await api.post("/auth/logout");
        } finally {
            location.assign("/");
        }
    });
}

document.addEventListener("DOMContentLoaded", setUpMyReports);
