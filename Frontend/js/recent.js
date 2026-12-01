// =========================================
// Recent Lost / Recent Found lists
// The list's data-type ("lost" or "found") decides what is loaded.
// =========================================
const itemList = document.getElementById("item-list");
const listType = itemList.dataset.type;

function renderCard(item) {
    const photo = photoUrl(item);
    const image = photo
        ? `<img src="${photo}" alt="${escapeHtml(item.itemName)}" class="img">`
        : `<div class="img no-photo">No photo</div>`;

    return `
        <div class="card">
            ${image}
            <h3>${escapeHtml(item.itemName)}</h3>
            <p>${escapeHtml(item.location)}</p>
            <a href="view.html?id=${encodeURIComponent(item.id)}&type=${listType}" class="btn">View More</a>
        </div>
    `;
}

fetchItems(listType)
    .then(items => {
        if (!items.length) {
            itemList.innerHTML = `<p>No ${listType} items yet.</p>`;
            return;
        }
        // Newest first
        itemList.innerHTML = items.slice().reverse().map(renderCard).join("");
    })
    .catch(err => {
        console.error(err);
        itemList.innerHTML = "<p>Could not load items. Is the backend running?</p>";
    });
