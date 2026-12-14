// Boot, passcode gate, "who are you" picker, and the tab router.
import * as api from "./api.js";
import { store, state, refreshPlayers, setMe, me } from "./state.js";
import { h, show, toast, friendlyError } from "./ui.js";
import { renderLeaderboard } from "./views/leaderboard.js";
import { renderLog } from "./views/log.js";
import { renderHistory } from "./views/history.js";

const tabs = document.getElementById("tabs");
const whoBtn = document.getElementById("who-btn");

// Each view is an async function that returns the DOM node to display.
const routes = { leaderboard: renderLeaderboard, log: renderLog, history: renderHistory };

function setChrome(visible) {
  tabs.hidden = !visible;
  whoBtn.hidden = !visible;
}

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
    class: "card",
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
    input, h("div", { style: "height:12px" }), button);

  show(form);
  input.focus();
}

// ---------- who are you ----------
function showWho() {
  setChrome(false);
  const nameInput = h("input", { type: "text", placeholder: "Your name", maxlength: "40", required: true });

  const list = h("div", { class: "pick-list" },
    state.players.map((p) =>
      h("button", { onclick: () => { setMe(p.id); startApp(); } }, p.name)));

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
       addForm);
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

// ---------- router ----------
let routeToken = 0; // lets us ignore a slow response if the user has already switched tab

async function route() {
  const wanted = location.hash.replace(/^#\/?/, "");
  const name = routes[wanted] ? wanted : "leaderboard";
  for (const a of tabs.querySelectorAll("a")) a.classList.toggle("active", a.dataset.route === name);

  const token = ++routeToken;
  show(h("p", { class: "muted" }, "Loading…"));
  try {
    const node = await routes[name]({ rerender: route });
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
  whoBtn.textContent = me() ? me().name : "Who am I?";
  window.scrollTo(0, 0);
  route();
}

// ---------- boot ----------
whoBtn.addEventListener("click", showWho);
window.addEventListener("hashchange", () => { if (!tabs.hidden) { window.scrollTo(0, 0); route(); } });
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
