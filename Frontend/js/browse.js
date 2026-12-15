// =========================================================
// Browse: Found / Lost tabs, search, filters and "Show more".
// The filters live in the address (?type=lost&q=keys) so a search can be shared.
// =========================================================

const state = { type: "found", q: "", category: "all", status: "open", page: 1 };
let requestNumber = 0;   // ignore answers to searches that were replaced by newer ones

const COPY = {
    found: {
        title: "Found items",
        lead: "Things people found and handed in. Is one of them yours?",
        noun: "found item"
    },
    lost: {
        title: "Lost items",
        lead: "Things people are looking for. Found one of them? Message the owner.",
        noun: "lost item"
    }
};

function readAddress() {
    const p = params();
    state.type = p.get("type") === "lost" ? "lost" : "found";
    state.q = (p.get("q") || "").slice(0, 100);
    state.category = CATEGORIES[p.get("category")] ? p.get("category") : "all";
    state.status = ["open", "returned", "all"].includes(p.get("status")) ? p.get("status") : "open";
}

function writeAddress() {
    const p = new URLSearchParams({ type: state.type });
    if (state.q) p.set("q", state.q);
    if (state.category !== "all") p.set("category", state.category);
    if (state.status !== "open") p.set("status", state.status);
    history.replaceState(null, "", "?" + p.toString());
}

function syncControls() {
    document.querySelectorAll(".segmented [data-type]").forEach(button => {
        button.setAttribute("aria-pressed", String(button.dataset.type === state.type));
    });
    document.getElementById("q").value = state.q;
    document.getElementById("category").value = state.category;
    document.getElementById("status").value = state.status;
    document.getElementById("page-title").textContent = COPY[state.type].title;
    document.getElementById("page-lead").textContent = COPY[state.type].lead;
    document.title = `${COPY[state.type].title} — iFOUND`;
}

function emptyFor() {
    const searching = state.q || state.category !== "all";
    if (state.type === "found") {
        return emptyState({
            iconName: "search",
            title: searching ? "Nothing found that matches" : "Nothing has been handed in yet",
            text: "Report it as lost. Finders browsing the Lost list can message you, and you'll see possible matches on your report.",
            actionHtml: '<a class="btn btn-amber" href="/pages/report.html?type=lost">Report a lost item</a>'
        });
    }
    return emptyState({
        iconName: "search",
        title: searching ? "No lost reports match" : "No one is looking for anything right now",
        text: "Found something? Report it so its owner can find it.",
        actionHtml: '<a class="btn btn-amber" href="/pages/report.html?type=found">Report a found item</a>'
    });
}

async function load({ append = false } = {}) {
    const results = document.getElementById("results");
    const count = document.getElementById("result-count");
    const moreWrap = document.getElementById("more-wrap");
    const moreButton = document.getElementById("more");
    const mine = ++requestNumber;

    if (!append) {
        state.page = 1;
        results.innerHTML = skeletonCards(6);
        moreWrap.hidden = true;
    } else {
        setBusy(moreButton, true);
    }

    const query = new URLSearchParams({
        type: state.type, q: state.q, category: state.category, status: state.status, page: String(state.page)
    });

    try {
        const data = await api.get("/items?" + query.toString());
        if (mine !== requestNumber) return;

        const cards = data.items.map(itemCard).join("");
        if (append) results.insertAdjacentHTML("beforeend", cards);
        else results.innerHTML = data.total ? cards : emptyFor();

        const noun = COPY[state.type].noun;
        count.textContent = data.total ? `${data.total} ${noun}${data.total === 1 ? "" : "s"}` : "";
        moreWrap.hidden = !data.has_more;
    } catch (error) {
        if (mine !== requestNumber) return;
        results.innerHTML = emptyState({ iconName: "info", title: "Couldn't load reports", text: error.message });
        count.textContent = "";
    } finally {
        setBusy(moreButton, false);
    }
}

function debounce(fn, ms) {
    let timer;
    return (...args) => {
        clearTimeout(timer);
        timer = setTimeout(() => fn(...args), ms);
    };
}

async function setUpBrowse() {
    await initPage({ active: "browse" });
    readAddress();
    syncControls();
    load();

    document.querySelectorAll(".segmented [data-type]").forEach(button => {
        button.addEventListener("click", () => {
            if (state.type === button.dataset.type) return;
            state.type = button.dataset.type;
            syncControls();
            writeAddress();
            load();
        });
    });

    const searchNow = () => {
        state.q = document.getElementById("q").value.trim();
        writeAddress();
        load();
    };
    document.getElementById("q").addEventListener("input", debounce(searchNow, 300));
    document.getElementById("filters").addEventListener("submit", event => {
        event.preventDefault();
        searchNow();
    });
    for (const id of ["category", "status"]) {
        document.getElementById(id).addEventListener("change", event => {
            state[id] = event.target.value;
            writeAddress();
            load();
        });
    }
    document.getElementById("more").addEventListener("click", () => {
        state.page += 1;
        load({ append: true });
    });
}

document.addEventListener("DOMContentLoaded", setUpBrowse);
