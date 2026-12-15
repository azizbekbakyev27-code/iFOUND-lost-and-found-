// =========================================================
// Landing page: live numbers and the latest found items
// =========================================================

async function loadLanding() {
    await initPage({ active: "" });

    const grid = document.getElementById("recent-found");
    grid.innerHTML = skeletonCards(4);

    try {
        const [found, lost, returnedFound, returnedLost] = await Promise.all([
            api.get("/items?type=found"),
            api.get("/items?type=lost"),
            api.get("/items?type=found&status=returned"),
            api.get("/items?type=lost&status=returned")
        ]);

        const returned = returnedFound.total + returnedLost.total;
        if (found.total + lost.total + returned > 0) {
            document.getElementById("stat-found").textContent = found.total;
            document.getElementById("stat-lost").textContent = lost.total;
            document.getElementById("stat-returned").textContent = returned;
            document.getElementById("hero-stats").hidden = false;
        }

        grid.innerHTML = found.items.length
            ? found.items.slice(0, 4).map(itemCard).join("")
            : emptyState({
                iconName: "box",
                title: "Nothing has been handed in yet",
                text: "When someone reports a found item, it shows up here first.",
                actionHtml: '<a class="btn btn-amber" href="/pages/report.html?type=found">Report a found item</a>'
            });
    } catch (error) {
        grid.innerHTML = emptyState({ iconName: "info", title: "Couldn't load found items", text: error.message });
    }
}

document.addEventListener("DOMContentLoaded", loadLanding);
