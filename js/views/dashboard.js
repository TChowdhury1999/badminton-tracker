import * as api from "../api.js";
import { state, refreshPlayers } from "../state.js";
import { h, avatar, fmtRating, ordinal, friendlyError } from "../ui.js";
import { matchItem } from "../matchItem.js";
import { openMatchDetail } from "./matchDetail.js";

// Players need at least this many games to appear in the ranked list.
// (Bump to ~5 once the group has some history. Keep it at 1 unless you also change
//  "players with at least one game" in the get_player_summary SQL function.)
const MIN_GAMES_FOR_RANK = 1;
const RECENT_GAMES = 5;

// Runs a request but turns an ordinary failure into { error } so one broken card
// doesn't blank the whole page. A wrong passcode still bubbles up to the gate.
async function safely(fn) {
  try {
    return { value: await fn() };
  } catch (err) {
    if (err.wrongPasscode) throw err;
    return { error: err };
  }
}

export async function renderDashboard({ rerender }) {
  // The three requests don't depend on each other, so run them together.
  const [rows, summary, recent] = await Promise.all([
    refreshPlayers(), // sorted by rating, highest first
    safely(() => api.getPlayerSummary(state.meId)),
    safely(() => api.getMatches(false, RECENT_GAMES)),
  ]);

  const ranked = rows.filter((p) => p.games >= MIN_GAMES_FOR_RANK);
  const unranked = rows.filter((p) => p.games < MIN_GAMES_FOR_RANK);

  const rankedList = ranked.length
    ? h("ol", { class: "board" }, ranked.map((p, i) => playerRow(p, i + 1)))
    : h("p", { class: "muted" }, "No games logged yet. Tap “Add match” to log the first one.");

  return h("div", {},
    statsCard(summary),
    h("h2", {}, "Leaderboard"),
    h("div", { class: "card" }, rankedList),
    unranked.length ? h("h3", {}, "Yet to play") : null,
    unranked.length ? h("div", { class: "card" }, h("ul", { class: "board" },
      unranked.map((p) => playerRow(p, null)))) : null,
    h("div", { class: "section-head" },
      h("h3", {}, "Recent games"),
      h("a", { href: "#/matches" }, "See all")),
    recentCard(recent, rerender));
}

// ---------- your stats ----------
function trend(value) {
  const v = Math.round(Number(value));
  if (v > 0) return h("span", { class: "trend up" }, `▲ ${v}`);
  if (v < 0) return h("span", { class: "trend down" }, `▼ ${Math.abs(v)}`);
  return h("span", { class: "trend flat" }, "– no change");
}

function tile(label, value, extra, trendNode) {
  return h("div", { class: "tile" },
    h("div", { class: "tile-label" }, label),
    h("div", { class: "tile-value" }, value, extra),
    h("div", { class: "tile-trend" }, trendNode));
}

function statsCard(result) {
  if (result.error) {
    return h("div", { class: "card" },
      h("p", { class: "error" }, `Couldn't load your stats: ${friendlyError(result.error)}`));
  }
  const s = result.value;
  const meRow = state.players.find((p) => p.id === state.meId);
  const hasGames = s.window_games > 0;
  const n = s.window_games;

  return h("div", { class: "card" },
    h("div", { class: "stats-head" }, meRow ? avatar(meRow) : null, h("span", { class: "stats-name" }, s.name)),
    h("div", { class: "tiles" },
      tile("Rating", fmtRating(s.rating), null, hasGames ? trend(s.rating_change) : null),
      tile("Rank",
        hasGames ? ordinal(s.rank) : "–",
        hasGames ? h("span", { class: "tile-of" }, ` of ${s.ranked}`) : null,
        hasGames ? trend(s.rank_change) : null)),
    h("p", { class: "caption" },
      hasGames
        ? `Changes are over your last ${n} game${n === 1 ? "" : "s"}.`
        : "Play a game to see your rank and how it changes."));
}

// ---------- leaderboard ----------
function playerRow(p, rank) {
  const record = p.games ? `${p.wins}W ${p.games - p.wins}L` : "0 games";
  return h("li", { class: "row" + (p.id === state.meId ? " me" : "") },
    h("span", { class: "rank" }, rank ?? "–"),
    avatar(p),
    h("span", { class: "name" }, p.name),
    h("span", { class: "record" }, record),
    h("span", { class: "rating" }, fmtRating(p.rating)));
}

// ---------- recent games ----------
function recentCard(result, rerender) {
  if (result.error) {
    return h("div", { class: "card" },
      h("p", { class: "error" }, `Couldn't load recent games: ${friendlyError(result.error)}`));
  }
  if (!result.value.length) {
    return h("div", { class: "card" }, h("p", { class: "muted" }, "No games yet."));
  }
  const open = (match) => openMatchDetail(match, { onChanged: rerender });
  return h("div", { class: "card" }, h("ul", { class: "matches" },
    result.value.map((m) => matchItem(m, { onOpen: open }))));
}
