// =========================================================
// One report: details, plus what you can do with it.
//   Visitor  -> log in to message
//   Someone else's report -> message the finder / owner
//   Your own report -> edit, mark returned, delete, see possible matches
// =========================================================

let item = null;
let user = null;

function actionsHtml() {
    const otherSide = item.type === "found" ? "finder" : "owner";

    if (item.is_owner) {
        const toggle = item.status === "open"
            ? `<button class="btn btn-primary" data-action="returned">${icon("check")}Mark as returned</button>`
            : '<button class="btn btn-ghost" data-action="reopen">Reopen report</button>';
        return `
            <div class="notice">${icon("info")}<span>This is your report. People message you about it in <a href="/pages/messages.html">Messages</a>.</span></div>
            <div class="action-row">
                ${toggle}
                <a class="btn btn-ghost" href="/pages/report.html?edit=${item.id}">Edit</a>
                <button class="btn btn-danger" data-action="delete">Delete</button>
            </div>`;
    }

    if (item.status === "returned") {
        return `<div class="notice">${icon("check")}<span>This item has been returned, so the report is closed.</span></div>`;
    }

    const tip = item.type === "found"
        ? "Think it's yours? The finder will ask you about a detail that isn't in the description."
        : "Found it? Ask the owner to describe something about it before you meet.";
    let button;
    if (!user) {
        button = `<a class="btn btn-amber" href="${loginUrl()}">${icon("chat")}Log in to message the ${otherSide}</a>`;
    } else if (!user.email_verified) {
        button = `<a class="btn btn-amber" href="${verifyUrl()}">${icon("chat")}Confirm your email to message the ${otherSide}</a>`;
    } else {
        button = `<button class="btn btn-amber" data-action="message">${icon("chat")}Message the ${otherSide}</button>`;
    }
    return `
        <div class="action-row">${button}</div>
        <div class="notice">${icon("shield")}<span>${escapeHtml(tip)} Meet somewhere public, like the station's information desk. Your phone number is never shown.</span></div>`;
}

function render() {
    const word = item.type === "found" ? "Found" : "Lost";
    document.title = `${item.title} — iFOUND`;
    const back = document.getElementById("back-link");
    back.href = item.is_owner ? "/pages/my-reports.html" : `/pages/browse.html?type=${item.type}`;
    back.querySelector("span").textContent = item.is_owner ? "Back to my reports" : `Back to ${item.type} items`;

    document.getElementById("item").innerHTML = `
        <div class="item-layout">
            <div>${photoHtml(item, "item-photo", item.title)}</div>
            <div class="item-detail">
                <div class="pills">${typePill(item.type)}${statusPill(item.status)}<span class="pill pill-plain">${escapeHtml(CATEGORIES[item.category] || item.category)}</span></div>
                <h1>${escapeHtml(item.title)}</h1>
                <dl class="facts">
                    <dt>${icon("pin")}Where</dt><dd>${escapeHtml(item.location)}</dd>
                    <dt>${icon("calendar")}${word} on</dt><dd>${escapeHtml(formatDay(item.happened_on))}</dd>
                    <dt>${icon("person")}Posted by</dt><dd>${escapeHtml(item.owner.name)}${item.is_owner ? " (you)" : ""}</dd>
                    <dt>${icon("clock")}Posted</dt><dd>${escapeHtml(timeAgo(item.created_at))}</dd>
                </dl>
                <p class="description">${escapeHtml(item.description)}</p>
                <div class="action-box" id="actions">${actionsHtml()}</div>
            </div>
        </div>`;
}

async function loadMatches() {
    const section = document.getElementById("matches");
    if (!item.is_owner || item.status !== "open") {
        section.hidden = true;
        return;
    }
    const other = item.type === "lost" ? "found" : "lost";
    document.getElementById("matches-lead").textContent =
        `Open ${other} reports with the same category, place or words in the title.`;
    try {
        const { items } = await api.get(`/items/${item.id}/matches`);
        document.getElementById("matches-grid").innerHTML = items.length
            ? items.map(itemCard).join("")
            : emptyState({
                iconName: "search",
                title: "No matches yet",
                text: `When someone reports a similar ${other} item, it will show up here.`
            });
        section.hidden = false;
    } catch {
        section.hidden = true;
    }
}

async function handleAction(action, button) {
    if (action === "message") {
        setBusy(button, true);
        try {
            const { conversation } = await api.post(`/items/${item.id}/conversations`);
            location.assign(`/pages/messages.html?c=${conversation.id}`);
        } catch (error) {
            toast(error.message, { error: true });
            setBusy(button, false);
        }
        return;
    }

    if (action === "delete") {
        const ok = await confirmAction({
            title: "Delete this report?",
            text: "The report, its photo and its chats are removed for everyone. This can't be undone.",
            confirmLabel: "Delete report",
            danger: true
        });
        if (!ok) return;
        try {
            await api.del(`/items/${item.id}`);
            location.assign("/pages/my-reports.html?deleted=1");
        } catch (error) {
            toast(error.message, { error: true });
        }
        return;
    }

    if (action === "returned" || action === "reopen") {
        setBusy(button, true);
        try {
            const status = action === "returned" ? "returned" : "open";
            item = (await api.patch(`/items/${item.id}`, { status })).item;
            render();
            loadMatches();
            toast(status === "returned" ? "Marked as returned. Nice work!" : "Report reopened.");
        } catch (error) {
            toast(error.message, { error: true });
            setBusy(button, false);
        }
    }
}

async function setUpItem() {
    user = await initPage({ active: "browse" });
    const id = params().get("id");
    const box = document.getElementById("item");

    try {
        item = (await api.get(`/items/${encodeURIComponent(id || "")}`)).item;
    } catch (error) {
        box.innerHTML = emptyState({
            iconName: "search",
            title: error.status === 404 ? "This report doesn't exist" : "Couldn't load this report",
            text: error.status === 404 ? "It may have been deleted by the person who posted it." : error.message,
            actionHtml: '<a class="btn btn-primary" href="/pages/browse.html">Browse reports</a>'
        });
        return;
    }

    render();
    loadMatches();

    if (params().get("new") && item.is_owner) {
        toast("Your report is live. People can find it and message you now.");
        history.replaceState(null, "", `?id=${item.id}`);
    }

    box.addEventListener("click", event => {
        const button = event.target.closest("[data-action]");
        if (button) handleAction(button.dataset.action, button);
    });
}

document.addEventListener("DOMContentLoaded", setUpItem);
