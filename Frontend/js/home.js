// =========================================
// Home page (after login)
// Greets the user by name and handles "Log Out".
// =========================================
const userName = localStorage.getItem(USER_NAME_KEY);

if (userName) {
    document.getElementById("welcome-title").textContent = `Welcome to iFOUND, ${userName}!`;
}

document.getElementById("logout-btn").addEventListener("click", () => {
    localStorage.removeItem(USER_NAME_KEY);
    window.location.href = "../index.html";
});
