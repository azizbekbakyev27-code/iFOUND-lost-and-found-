// =========================================
// Item details page
// URL looks like: view.html?id=<item id>&type=<lost|found>
// =========================================
const itemBox = document.getElementById("item-box");
const params = new URLSearchParams(window.location.search);
const itemId = params.get("id");
const itemType = params.get("type");

async function findItem() {
    // If the link says which list the item is in, only load that list.
    const types = itemType === "lost" || itemType === "found" ? [itemType] : ["lost", "found"];
    const lists = await Promise.all(types.map(fetchItems));
    return lists.flat().find(item => item.id === itemId);
}

function renderItem(item) {
    const photo = photoUrl(item);
    const backLink = itemType ? `recent-${itemType}.html` : "home.html";

    itemBox.innerHTML = `
        <div class="item-details">
            ${photo ? `<img src="${photo}" alt="${escapeHtml(item.itemName)}" class="big-img">` : ""}

            <h1>${escapeHtml(item.itemName)}</h1>

            <p><b>Description:</b> ${escapeHtml(item.description)}</p>
            <p><b>Location:</b> ${escapeHtml(item.location)}</p>
            ${item.dateLost ? `<p><b>Date Lost:</b> ${escapeHtml(item.dateLost)}</p>` : ""}
            ${item.dateFound ? `<p><b>Date Found:</b> ${escapeHtml(item.dateFound)}</p>` : ""}
            <p><b>Reported by:</b> ${escapeHtml(item.name)}</p>
            <p><b>Contact:</b> ${escapeHtml(item.phone)}</p>

            <a href="${backLink}" class="back-btn">← Back</a>
        </div>
    `;
}

findItem()
    .then(item => {
        if (item) {
            renderItem(item);
        } else {
            itemBox.innerHTML = `<h2>Item not found.</h2><a href="home.html" class="back-btn">← Home</a>`;
        }
    })
    .catch(err => {
        console.error(err);
        itemBox.innerHTML = "<h2>Could not load this item. Is the backend running?</h2>";
    });
