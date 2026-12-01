// =========================================
// Report Lost / Report Found forms
// The form's data-type ("lost" or "found") decides where it is sent.
// =========================================
const reportForm = document.getElementById("report-form");
const reportType = reportForm.dataset.type;
const submitBtn = reportForm.querySelector('button[type="submit"]');

reportForm.addEventListener("submit", async event => {
    event.preventDefault();
    submitBtn.disabled = true;

    try {
        const res = await fetch(`${API_URL}/${reportType}`, {
            method: "POST",
            body: new FormData(reportForm)
        });
        if (!res.ok) throw new Error(`Server answered ${res.status}`);

        alert(`${reportType === "lost" ? "Lost" : "Found"} item reported successfully!`);
        window.location.href = `recent-${reportType}.html`;
    } catch (err) {
        console.error(err);
        alert("Could not send your report. Is the backend running?");
        submitBtn.disabled = false;
    }
});
