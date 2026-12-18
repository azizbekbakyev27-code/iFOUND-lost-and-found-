// =========================================================
// Messages: the list of chats on the left, one chat on the right.
// On phones only one side shows at a time.
// New messages are fetched every few seconds (?after=lastId).
// =========================================================

const THREAD_POLL_MS = 4000;
const LIST_POLL_MS = 15000;

let conversations = [];
let openId = null;
let lastMessageId = 0;
let lastDay = "";
let threadTimer = null;

function dayLabel(iso) {
    const date = new Date(iso);
    const today = new Date();
    const yesterday = new Date(Date.now() - 86400000);
    if (date.toDateString() === today.toDateString()) return "Today";
    if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
    return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" }).format(date);
}

// ----- The list -----

function renderList() {
    const list = document.getElementById("convo-list");
    if (!conversations.length) {
        list.innerHTML = `<div class="inbox-empty">${emptyState({
            iconName: "chat",
            title: "No messages yet",
            text: "Open a report and tap “Message the finder” or “Message the owner”. When someone messages you about your report, it shows up here too.",
            actionHtml: '<a class="btn btn-primary" href="/pages/browse.html">Browse reports</a>'
        })}</div>`;
        return;
    }
    list.innerHTML = conversations.map(c => {
        const last = c.last_message
            ? (c.last_message.mine ? "You: " : "") + c.last_message.body
            : "No messages yet";
        const when = c.last_message ? timeAgo(c.last_message.created_at) : "";
        return `
            <a class="convo${c.unread ? " unread" : ""}" href="?c=${c.id}" data-id="${c.id}"${c.id === openId ? ' aria-current="true"' : ""}>
                ${photoHtml(c.item, "thumb", c.item.title)}
                <div>
                    <div class="convo-name">${escapeHtml(c.other.name)}</div>
                    <div class="convo-item">${c.item.type === "found" ? "Found" : "Lost"}: ${escapeHtml(c.item.title)}</div>
                    <div class="convo-last">${escapeHtml(last)}</div>
                </div>
                <div class="convo-side">
                    <span>${escapeHtml(when)}</span>
                    ${c.unread ? `<span class="nav-badge">${c.unread}</span>` : ""}
                </div>
            </a>`;
    }).join("");
}

async function loadList() {
    try {
        conversations = (await api.get("/conversations")).conversations;
        // The open chat is being read right now, so it has nothing unread
        for (const c of conversations) if (c.id === openId) c.unread = 0;
        renderList();
    } catch (error) {
        document.getElementById("convo-list").innerHTML =
            `<p class="convo muted small">${escapeHtml(error.message)}</p>`;
    }
}

// ----- One chat -----

function tipFor(conversation) {
    const finderIsMe = (conversation.item.type === "found") === conversation.i_am_owner;
    return finderIsMe
        ? "Before you agree to meet, ask them to describe something about the item that isn't in the report."
        : "Be ready to describe the item. Meet somewhere public, like the station's information desk.";
}

function renderHead(conversation) {
    const head = document.getElementById("thread-head");
    head.innerHTML = `
        <a class="btn btn-ghost btn-small thread-back" href="/pages/messages.html" aria-label="Back to all messages">${icon("back")}</a>
        ${photoHtml(conversation.item, "thumb", conversation.item.title)}
        <div>
            <a class="title" href="/pages/item.html?id=${conversation.item.id}">${escapeHtml(conversation.item.title)}</a>
            <div class="small muted">with ${escapeHtml(conversation.other.name)} ·
                ${conversation.item.status === "returned" ? "returned" : (conversation.item.type === "found" ? "found item" : "lost item")}</div>
        </div>`;
    head.hidden = false;
}

function appendMessages(messages, { initial = false } = {}) {
    const list = document.getElementById("message-list");
    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    let html = "";
    for (const message of messages) {
        const day = dayLabel(message.created_at);
        if (day !== lastDay) {
            html += `<div class="day-sep">${escapeHtml(day)}</div>`;
            lastDay = day;
        }
        html += `<div class="bubble ${message.mine ? "me" : "them"}">${escapeHtml(message.body)}<time datetime="${escapeHtml(message.created_at)}">${escapeHtml(clockTime(message.created_at))}</time></div>`;
        lastMessageId = Math.max(lastMessageId, message.id);
    }
    list.insertAdjacentHTML("beforeend", html);
    if (initial || nearBottom || messages.some(m => m.mine)) list.scrollTop = list.scrollHeight;
}

async function pollThread() {
    if (!openId) return;
    const id = openId;
    try {
        const { messages } = await api.get(`/conversations/${id}/messages?after=${lastMessageId}`);
        if (id !== openId) return;
        if (messages.length) {
            appendMessages(messages);
            refreshUnread();
        }
    } catch {
        // try again on the next round
    }
}

async function openConversation(id, { push = false } = {}) {
    clearInterval(threadTimer);
    openId = id;
    lastMessageId = 0;
    lastDay = "";
    document.getElementById("inbox").classList.add("show-thread");
    document.querySelectorAll(".convo").forEach(link => {
        if (Number(link.dataset.id) === id) link.setAttribute("aria-current", "true");
        else link.removeAttribute("aria-current");
    });
    if (push) history.pushState({ c: id }, "", `?c=${id}`);

    const empty = document.getElementById("thread-empty");
    const list = document.getElementById("message-list");
    const composer = document.getElementById("composer");

    try {
        const { conversation } = await api.get(`/conversations/${id}`);
        if (id !== openId) return;
        renderHead(conversation);
        list.innerHTML = `<div class="notice thread-tip">${icon("shield")}<span>${escapeHtml(tipFor(conversation))} Never share bank details or pay to get an item back.</span></div>`;
        const { messages } = await api.get(`/conversations/${id}/messages`);
        if (id !== openId) return;

        empty.hidden = true;
        list.hidden = false;
        composer.hidden = false;
        appendMessages(messages, { initial: true });
        if (!messages.length) {
            list.insertAdjacentHTML("beforeend", '<div class="day-sep">Say hello and describe what you are looking for.</div>');
        }
        document.getElementById("body").focus();
        threadTimer = setInterval(pollThread, THREAD_POLL_MS);

        // The messages are read now: update the list and the badge
        const entry = conversations.find(c => c.id === id);
        if (entry) entry.unread = 0;
        renderList();
        refreshUnread();
    } catch (error) {
        document.getElementById("thread-head").hidden = true;
        list.hidden = true;
        composer.hidden = true;
        empty.hidden = false;
        empty.innerHTML = `<div><h3>Couldn't open this conversation</h3><p class="small">${escapeHtml(error.message)}</p></div>`;
    }
}

function closeConversation() {
    clearInterval(threadTimer);
    openId = null;
    document.getElementById("inbox").classList.remove("show-thread");
    document.getElementById("thread-head").hidden = true;
    document.getElementById("message-list").hidden = true;
    document.getElementById("composer").hidden = true;
    document.getElementById("thread-empty").hidden = false;
    renderList();
}

function routeFromAddress() {
    const id = Number(params().get("c"));
    if (Number.isInteger(id) && id > 0) openConversation(id);
    else closeConversation();
}

function setUpComposer() {
    const form = document.getElementById("composer");
    const body = document.getElementById("body");
    const send = document.getElementById("send");

    // Grow with the text, up to the CSS max height
    body.addEventListener("input", () => {
        body.style.height = "auto";
        body.style.height = body.scrollHeight + "px";
    });
    // Enter sends, Shift+Enter makes a new line
    body.addEventListener("keydown", event => {
        if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
            event.preventDefault();
            form.requestSubmit();
        }
    });

    form.addEventListener("submit", async event => {
        event.preventDefault();
        const text = body.value.trim();
        if (!text || !openId) return;
        setBusy(send, true);
        try {
            await api.post(`/conversations/${openId}/messages`, { body: text });
            body.value = "";
            body.style.height = "auto";
            await pollThread();
            loadList();
        } catch (error) {
            toast(error.message, { error: true });
        } finally {
            setBusy(send, false);
            body.focus();
        }
    });
}

async function setUpMessages() {
    await initPage({ active: "messages", requireLogin: true, requireVerified: true });
    setUpComposer();
    await loadList();
    routeFromAddress();

    document.getElementById("convo-list").addEventListener("click", event => {
        const link = event.target.closest(".convo[data-id]");
        if (!link) return;
        event.preventDefault();
        openConversation(Number(link.dataset.id), { push: true });
    });
    document.getElementById("thread-head").addEventListener("click", event => {
        if (!event.target.closest(".thread-back")) return;
        event.preventDefault();
        history.pushState({}, "", "/pages/messages.html");
        closeConversation();
    });
    window.addEventListener("popstate", routeFromAddress);
    setInterval(loadList, LIST_POLL_MS);
}

document.addEventListener("DOMContentLoaded", setUpMessages);
