// =========================================================
// Report form, for a new report (?type=lost|found) or editing (?edit=ID)
// =========================================================

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
let editing = null;          // the report being edited, or null for a new one
let removeExisting = false;  // the owner removed the saved photo
let previewUrl = null;

const TEXT = {
    lost: {
        date: "When did you lose it?",
        place: "Where did you lose it?",
        hint: "Colour, brand, what was inside, anything that helps a finder recognise it."
    },
    found: {
        date: "When did you find it?",
        place: "Where did you find it?",
        hint: "Describe it so the owner can recognise it, but leave one detail out (what's inside, a sticker, a name). You'll ask the owner to name it."
    }
};

function chosenType() {
    const checked = document.querySelector('input[name="type"]:checked');
    return checked ? checked.value : null;
}

function updateTypeText() {
    const text = TEXT[chosenType() || "lost"];
    document.getElementById("date-label").textContent = text.date;
    document.getElementById("location-label").textContent = text.place;
    document.getElementById("description-hint").textContent = text.hint;
    const placeholder = chosenType() === "found"
        ? "e.g. Black leather wallet, found on a bench near the ticket machines."
        : "e.g. Black leather wallet with a bus pass inside.";
    document.getElementById("description").placeholder = placeholder;
}

function showPreview(src, name) {
    document.getElementById("preview-img").src = src;
    document.getElementById("preview-name").textContent = name;
    document.getElementById("dropzone-empty").hidden = true;
    document.getElementById("dropzone-preview").hidden = false;
}

function clearPreview() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    document.getElementById("photo").value = "";
    document.getElementById("dropzone-empty").hidden = false;
    document.getElementById("dropzone-preview").hidden = true;
}

function setUpPhotoPicker(form) {
    const input = document.getElementById("photo");
    const zone = document.getElementById("dropzone");

    input.addEventListener("change", () => {
        clearFormErrors(form);
        const file = input.files[0];
        if (!file) return;
        if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) {
            input.value = "";
            showFormErrors(form, { message: "Please choose an image.", fields: { photo: "The photo must be a JPG, PNG, WEBP or GIF image." } });
            return;
        }
        if (file.size > MAX_PHOTO_BYTES) {
            input.value = "";
            showFormErrors(form, { message: "That photo is too big.", fields: { photo: "The photo is too big. The limit is 5 MB." } });
            return;
        }
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = URL.createObjectURL(file);
        showPreview(previewUrl, file.name);
    });

    for (const name of ["dragenter", "dragover"]) {
        zone.addEventListener(name, () => zone.classList.add("dragging"));
    }
    for (const name of ["dragleave", "drop"]) {
        zone.addEventListener(name, () => zone.classList.remove("dragging"));
    }

    document.getElementById("change-photo").addEventListener("click", () => input.click());
    document.getElementById("remove-photo").addEventListener("click", () => {
        if (editing && editing.photo_url && !input.files.length) removeExisting = true;
        clearPreview();
    });
}

function fillForm(item) {
    document.getElementById("form-title").textContent = "Edit report";
    document.getElementById("form-lead").textContent = "Change anything that's out of date.";
    document.getElementById("submit").textContent = "Save changes";
    document.getElementById("cancel").href = `/pages/item.html?id=${item.id}`;
    document.title = "Edit report — iFOUND";

    document.querySelectorAll('input[name="type"]').forEach(radio => {
        radio.checked = radio.value === item.type;
        radio.disabled = true;    // a lost report can't turn into a found one
    });
    for (const field of ["title", "category", "happened_on", "location", "description"]) {
        document.getElementById(field).value = item[field];
    }
    if (item.photo_url) showPreview(item.photo_url, "Current photo");
}

async function setUpReport() {
    await initPage({ active: "report", requireLogin: true, requireVerified: true });

    const form = document.getElementById("report-form");
    const submit = document.getElementById("submit");
    document.getElementById("happened_on").max = todayIso();
    document.getElementById("happened_on").value = todayIso();

    const editId = params().get("edit");
    if (editId) {
        try {
            const { item } = await api.get(`/items/${encodeURIComponent(editId)}`);
            if (!item.is_owner) throw new Error("You can only edit your own reports.");
            editing = item;
            fillForm(item);
        } catch (error) {
            form.innerHTML = emptyState({
                iconName: "info", title: "Can't edit this report", text: error.message,
                actionHtml: '<a class="btn btn-primary" href="/pages/my-reports.html">Go to my reports</a>'
            });
            return;
        }
    } else {
        const type = params().get("type");
        const radio = document.querySelector(`input[name="type"][value="${type === "found" ? "found" : "lost"}"]`);
        if (type === "found" || type === "lost") radio.checked = true;
    }

    updateTypeText();
    document.querySelectorAll('input[name="type"]').forEach(radio => radio.addEventListener("change", updateTypeText));
    setUpPhotoPicker(form);

    form.addEventListener("submit", async event => {
        event.preventDefault();
        clearFormErrors(form);

        if (!editing && !chosenType()) {
            showFormErrors(form, { message: "Please check the highlighted fields.", fields: { type: "Choose whether you lost or found it." } });
            return;
        }

        const data = new FormData(form);
        if (!document.getElementById("photo").files.length) data.delete("photo");
        if (editing) {
            data.delete("type");
            if (removeExisting && !data.has("photo")) data.set("remove_photo", "true");
        }

        setBusy(submit, true);
        try {
            const { item } = editing
                ? await api.patch(`/items/${editing.id}`, data)
                : await api.post("/items", data);
            location.assign(`/pages/item.html?id=${item.id}${editing ? "" : "&new=1"}`);
        } catch (error) {
            if (error.status === 401) {
                location.assign(loginUrl());
                return;
            }
            showFormErrors(form, error);
            setBusy(submit, false);
        }
    });
}

document.addEventListener("DOMContentLoaded", setUpReport);
