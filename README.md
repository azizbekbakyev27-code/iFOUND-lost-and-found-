# iFOUND — Lost & Found

A lost-and-found website for busy public places like train stations, metro stations,
airports and bus terminals. People can report items they lost or found and browse
recent reports.

## Project structure

```
Lost-and-Found-/
├── Backend/                 Express server (API + photo uploads)
│   ├── server.js
│   └── package.json
│
└── Frontend/                Plain HTML / CSS / JS — no build step
    ├── index.html           Landing page (start here)
    │
    ├── pages/               Every other page
    │   ├── login.html
    │   ├── signup.html
    │   ├── home.html        Shown after login
    │   ├── report-lost.html
    │   ├── report-found.html
    │   ├── recent-lost.html
    │   ├── recent-found.html
    │   └── view.html        One item's details (?id=...&type=lost|found)
    │
    ├── css/
    │   ├── base.css         Shared: colors, font, reset — loaded on every page
    │   ├── landing.css      index.html
    │   ├── auth.css         login + signup
    │   ├── home.css
    │   ├── report.css       both report forms
    │   ├── recent.css       both recent lists
    │   └── view.css
    │
    ├── js/
    │   ├── config.js        API_URL — change it here if the backend moves
    │   ├── utils.js         Shared helpers (escapeHtml, photoUrl, fetchItems)
    │   ├── landing.js       Scroll-reveal animation
    │   ├── auth.js          login + signup forms
    │   ├── home.js          Welcome name + log out
    │   ├── report.js        both report forms
    │   ├── recent.js        both recent lists
    │   └── view.js
    │
    └── assets/
        ├── icons/           SVG icons
        └── images/          Photos (images/unused/ = not used by any page yet)
```

Pages that come in a lost/found pair share one CSS and one JS file. The HTML tells
the script which kind it is with a `data-type="lost"` or `data-type="found"` attribute.

## Running it

**Backend**

```
cd Backend
npm install
node server.js
```

It runs on http://localhost:3000.

**Frontend**

Open `Frontend/index.html` in a browser, or serve the `Frontend` folder with any
static server (for example the VS Code "Live Server" extension).

## API used by the frontend

| Method | Path          | Used by                         |
|--------|---------------|---------------------------------|
| POST   | `/lost`       | report-lost.html (multipart form, photo field `photo`) |
| POST   | `/found`      | report-found.html (multipart form, photo field `photo`) |
| GET    | `/lost`       | recent-lost.html, view.html     |
| GET    | `/found`      | recent-found.html, view.html    |
| GET    | `/uploads/:f` | item photos                     |

## Not built yet

- Real login / sign-up (right now sign-up only stores the name in the browser)
- Activity and Messaging pages (links in the home navbar)
- Help button on the home page
