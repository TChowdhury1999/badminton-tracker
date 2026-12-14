import * as api from "../api.js";
import { state, refreshPlayers } from "../state.js";
import { h, toast, fmtRating, friendlyError } from "../ui.js";

// Players need at least this many games to appear in the ranked list.
// (Bump to ~5 once the group has some history.)
const MIN_GAMES_FOR_RANK = 1;

export async function renderLeaderboard({ rerender }) {
  const rows = await refreshPlayers(); // already sorted by rating, highest first
  const ranked = rows.filter((p) => p.games >= MIN_GAMES_FOR_RANK);
  const unranked = rows.filter((p) => p.games < MIN_GAMES_FOR_RANK);

  const rankedList = ranked.length
    ? h("ol", { class: "board" }, ranked.map((p, i) => playerRow(p, i + 1)))
    : h("p", { class: "muted" }, "No games logged yet. Head to “Log match” to get started.");

  const nameInput = h("input", { type: "text", placeholder: "New player name", maxlength: "40", required: true });
  const addForm = h("form", {
    class: "card",
    onsubmit: async (e) => {
      e.preventDefault();
      try {
        const name = nameInput.value.trim();
        await api.addPlayer(name);
        toast(`${name} added`);
        rerender();
      } catch (err) { if (!err.wrongPasscode) toast(friendlyError(err)); }
    },
  },
    h("div", { class: "form-row" }, nameInput, h("button", { type: "submit" }, "Add player")));

  return h("div", {},
    h("h2", {}, "Leaderboard"),
    h("div", { class: "card" }, rankedList),
    unranked.length ? h("h3", {}, "Yet to play") : null,
    unranked.length ? h("div", { class: "card" }, h("ul", { class: "board", style: "padding:0" },
      unranked.map((p) => h("li", { class: "row" + (p.id === state.meId ? " me" : "") },
        h("span", { class: "rank" }, "–"),
        h("span", { class: "name" }, p.name),
        h("span", { class: "record" }, "0 games"),
        h("span", { class: "rating" }, fmtRating(p.rating))))) ) : null,
    h("h3", {}, "Add a player"),
    addForm);
}

function playerRow(p, rank) {
  return h("li", { class: "row" + (p.id === state.meId ? " me" : "") },
    h("span", { class: "rank" }, rank),
    h("span", { class: "name" }, p.name),
    h("span", { class: "record" }, `${p.wins}W ${p.games - p.wins}L`),
    h("span", { class: "rating" }, fmtRating(p.rating)));
}
