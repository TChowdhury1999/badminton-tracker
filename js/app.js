// Boot, passcode gate, "who are you" picker, hamburger menu, and the page router.
import * as api from "./api.js";
import { store, state, refreshPlayers, setMe, me } from "./state.js";
import { h, show, toast, avatar, friendlyError } from "./ui.js";
import { renderDashboard } from "./views/dashboard.js";
import { renderMatches } from "./views/matches.js";
import { renderProfile } from "./views/profile.js";
import { renderStats } from "./views/stats.js";
import { openAddMatch } from "./views/addMatch.js";

const fab = document.getElementById("fab");
const FAB_PAGES = new Set(["dashboard", "matches"]); // pages that show the floating Add match button
const menuBtn = document.getElementById("menu-btn");
const menu = document.getElementById("menu");
const backdrop = document.getElementById("menu-backdrop");
const menuWho = document.getElementById("menu-who");

// Each page is an async function that returns the DOM node to display.
const routes = { dashboard: renderDashboard, matches: renderMatches, stats: renderStats, profile: renderProfile };

// ---------- hamburger menu ----------
function openMenu() {
  menu.classList.add("open");
  backdrop.classList.add("open");
  menuBtn.setAttribute("aria-expanded", "true");
}
function closeMenu() {
  menu.classList.remove("open");
  backdrop.classList.remove("open");
  menuBtn.setAttribute("aria-expanded", "false");
}
menuBtn.addEventListener("click", () => (menu.classList.contains("open") ? closeMenu() : openMenu()));
backdrop.addEventListener("click", closeMenu);
menu.addEventListener("click", (e) => { if (e.target.closest("a")) closeMenu(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });

// Show or hide the menu button (hidden on the passcode / who-are-you screens).
function setChrome(visible) {
  menuBtn.hidden = !visible;
  if (!visible) { closeMenu(); fab.hidden = true; }
}
fab.addEventListener("click", () => openAddMatch({ onDone: route }));

// ---------- passcode gate ----------
async function tryPasscode(code) {
  api.setPasscode(code);
  await refreshPlayers();          // throws "Wrong passcode" if it's not right
  store.set("passcode", code);     // only remembered once it has worked
}

function showGate(message) {
  setChrome(false);
  const input = h("input", {
    type: "password", placeholder: "Group passcode", required: true,
    autocomplete: "off", autocapitalize: "none", autocorrect: "off", spellcheck: "false",
  });
  const button = h("button", { class: "block", type: "submit" }, "Enter");

  const form = h("form", {
    class: "card stack",
    onsubmit: async (e) => {
      e.preventDefault();
      button.disabled = true;
      try {
        await tryPasscode(input.value.trim());
        await afterUnlock();
      } catch (err) {
        // A wrong passcode re-shows the gate via the "bt:wrong-passcode" event below.
        if (!err.wrongPasscode) { toast(friendlyError(err)); button.disabled = false; }
      }
    },
  },
    h("h2", {}, "Enter the group passcode"),
    message ? h("p", { class: "error" }, message) : null,
    input, button);

  show(form);
  input.focus();
}

// ---------- who are you ----------
function showWho() {
  setChrome(false);
  const nameInput = h("input", { type: "text", placeholder: "Your name", maxlength: "40", required: true });

  const list = h("div", { class: "pick-list" },
    state.players.map((p) =>
      h("button", { onclick: () => { setMe(p.id); startApp(); } }, avatar(p), p.name)));

  const addForm = h("form", {
    class: "card",
    onsubmit: async (e) => {
      e.preventDefault();
      try {
        const id = await api.addPlayer(nameInput.value);
        await refreshPlayers();
        setMe(id);
        startApp();
      } catch (err) { if (!err.wrongPasscode) toast(friendlyError(err)); }
    },
  },
    h("h3", { style: "margin-top:0" }, "Not on the list?"),
    h("div", { class: "form-row" }, nameInput, h("button", { type: "submit" }, "Add me")));

  show(h("h2", {}, "Who are you?"),
       h("p", { class: "muted" }, "Used to record who logged or changed a match."),
       state.players.length ? list : null,
       addForm,
       // If someone is already signed in (we got here from "Switch player"), allow backing out.
       me() ? h("button", { class: "secondary block", onclick: startApp }, "Cancel") : null);
}

async function afterUnlock() {
  const saved = Number(store.get("me"));
  if (saved && state.players.some((p) => p.id === saved)) {
    state.meId = saved;
    startApp();
  } else {
    showWho();
  }
}

function signOut() {
  store.remove("passcode");
  store.remove("me");
  api.setPasscode("");
  state.players = [];
  state.meId = null;
  history.replaceState(null, "", location.pathname); // forget which page we were on
  showGate();
}

// ---------- router ----------
let routeToken = 0; // lets us ignore a slow response if the user has already switched page

async function route() {
  const wanted = location.hash.replace(/^#\/?/, "");
  const name = routes[wanted] ? wanted : "dashboard";
  fab.hidden = !FAB_PAGES.has(name);
  for (const a of menu.querySelectorAll("a")) a.classList.toggle("active", a.dataset.route === name);

  const token = ++routeToken;
  show(h("p", { class: "muted" }, "Loading…"));
  try {
    const node = await routes[name]({ rerender: route, switchPlayer: showWho, signOut });
    if (token === routeToken) show(node);
  } catch (err) {
    if (err.wrongPasscode) return;        // the gate is already being shown
    if (token === routeToken) {
      show(h("div", { class: "card" },
        h("p", { class: "error" }, friendlyError(err)),
        h("button", { onclick: route }, "Try again")));
    }
  }
}

function startApp() {
  setChrome(true);
  menuWho.textContent = me() ? `Playing as ${me().name}` : "";
  window.scrollTo(0, 0);
  route();
}

// ---------- boot ----------
window.addEventListener("hashchange", () => { if (!menuBtn.hidden) { window.scrollTo(0, 0); route(); } });
window.addEventListener("bt:wrong-passcode", () => {
  store.remove("passcode");
  showGate("That passcode wasn't accepted.");
});

(async function boot() {
  const saved = store.get("passcode");
  if (!saved) return showGate();
  try {
    await tryPasscode(saved);
    await afterUnlock();
  } catch (err) {
    if (!err.wrongPasscode) {
      show(h("div", { class: "card" },
        h("p", { class: "error" }, friendlyError(err)),
        h("button", { onclick: () => location.reload() }, "Try again")));
    }
  }
})();
