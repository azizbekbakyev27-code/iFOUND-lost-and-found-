// =========================================
// Login + Sign-up pages
// There is no real account system yet: sign-up only remembers the
// user's name in localStorage, and login just opens the home page.
// TODO: send these forms to the backend once it has login/signup routes.
// =========================================
const authForm = document.getElementById("auth-form");

authForm.addEventListener("submit", event => {
    event.preventDefault();

    // Only the sign-up form has a name field.
    const nameInput = document.getElementById("fullname");
    if (nameInput) {
        localStorage.setItem(USER_NAME_KEY, nameInput.value.trim());
    }

    window.location.href = "home.html";
});
