import { refreshPlayers, me } from "../state.js";
import { h, avatar, fmtRating } from "../ui.js";
import { isInstalled, isIOS, canPrompt, promptInstall } from "../install.js";

// Switch player / Sign out live here. Personal stats and the pixel avatar editor come later.
export async function renderProfile({ switchPlayer, signOut }) {
  await refreshPlayers();          // so the rating shown is current
  const player = me();

  const header = player
    ? h("div", { class: "card profile-head" },
        avatar(player, { large: true }),
        h("div", {},
          h("div", { class: "profile-name" }, player.name),
          h("div", { class: "muted" }, `Rating ${fmtRating(player.rating)} · ${player.games} games`)))
    : null;

  const actions = h("div", { class: "card stack" },
    h("button", { class: "secondary block", onclick: switchPlayer }, "Switch player"),
    h("button", {
      class: "danger block",
      onclick: () => {
        if (confirm("Sign out of this device? You'll need the passcode again.")) signOut();
      },
    }, "Sign out"));

  return h("div", {},
    h("h2", {}, "My profile"),
    header,
    installCard(),
    actions,
    h("p", { class: "muted" }, "Personal stats and a pixel-art avatar are coming later."));
}


// Hidden once the app is already running from the home screen.
function installCard() {
  if (isInstalled()) return null;
  const card = h("div", { class: "card stack" });
  const draw = () => {
    card.replaceChildren(h("h3", { style: "margin:0" }, "Add to Home Screen"));
    if (canPrompt()) {
      card.append(
        h("p", { class: "muted" }, "Open the tracker like an app, full screen, with its own icon."),
        h("button", { class: "block", onclick: promptInstall }, "Install app"));
    } else if (isIOS()) {
      card.append(h("p", { class: "muted" }, "In Safari: tap the Share button, then \u201CAdd to Home Screen\u201D."));
    } else {
      card.append(h("p", { class: "muted" },
        "On Android (Chrome): open the \u22EE menu, then \u201CInstall app\u201D or \u201CAdd to Home Screen\u201D. On iPhone (Safari): Share, then \u201CAdd to Home Screen\u201D."));
    }
  };
  draw();
  window.addEventListener("bt:installable", () => { if (card.isConnected) draw(); });
  return card;
}
