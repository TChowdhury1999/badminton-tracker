// My stats: rating timeline (optionally against another player), headline numbers,
// best teammates, underdog duo, nemeses, session form, highlights and a full game log.
import * as api from "../api.js";
import { state, refreshPlayers } from "../state.js";
import { h, avatar, fmtRating, fmtDelta, fmtDate } from "../ui.js";
import { buildHistory, sessionsOf, playerStats, headToHead } from "../stats.js";
import { lineChart, sessionBars, dayNum } from "../chart.js";

const ME_COLOUR = "#ffd23f";      // = --accent (scoreboard yellow)
const THEM_COLOUR = "#5cc8ff";    // sky blue: yellow vs blue stays distinct for colour-blind eyes too
const FORM_SESSIONS = 12;         // bars in the session chart

// Remembered while the app is open, so leaving and coming back keeps your choices.
let xMode = "game";               // "game" | "date"
let compareId = null;

const pct = (x) => `${Math.round(x * 100)}%`;
const rec = (r) => `${r.wins}–${r.games - r.wins}`;
const signed = (n) => h("span", { class: Math.round(n) >= 0 ? "trend up" : "trend down" }, fmtDelta(n));
const playerFor = (who) => state.players.find((p) => p.id === who.id) || who; // for avatar(); inactive players fall back to {id, name}

export async function renderStats() {
  const [, rows, matches] = await Promise.all([
    refreshPlayers(),
    api.getRatingHistory(),
    api.getMatches(false, null),
  ]);
  const hist = buildHistory(rows);
  const stats = playerStats(state.meId, hist, matches);

  if (!stats.games.length) {
    return h("div", {},
      h("h2", {}, "My stats"),
      h("div", { class: "card" }, h("p", { class: "muted" }, "Play a game and your stats will show up here.")));
  }

  return h("div", {},
    h("h2", {}, "My stats"),
    timelineCard(hist, stats),
    tilesCard(stats),
    teammatesSection(stats),
    underdogSection(stats),
    opponentsSection(stats),
    formSection(stats),
    highlightsSection(stats),
    gameLog(stats));
}

// ---------- rating timeline ----------
// One player's points for the chart: by game (0 = starting rating) or by day (rating at the end of each day).
function seriesPoints(rows, mode) {
  if (mode === "game") {
    return [{ x: 0, y: rows[0].before }, ...rows.map((r, i) => ({ x: i + 1, y: r.after, note: fmtDate(r.date) }))];
  }
  return sessionsOf(rows).map((s) => ({ x: dayNum(s.date), y: s.end, note: `${fmtDelta(s.change)} that day` }));
}

function timelineCard(hist, stats) {
  const others = state.players.filter((p) => p.id !== state.meId && (hist.byPlayer.get(p.id) || []).length);
  if (compareId != null && !others.some((p) => p.id === compareId)) compareId = null;

  const chartBox = h("div", {});
  const legend = h("div", { class: "legend" });
  const h2hLine = h("p", { class: "caption" });

  const select = h("select", {
    class: "compare-select", "aria-label": "Compare with another player",
    onchange: (e) => { compareId = e.target.value ? Number(e.target.value) : null; draw(); },
  },
    h("option", { value: "" }, "Compare with…"),
    others.map((p) => h("option", { value: String(p.id), selected: p.id === compareId }, p.name)));

  const byGame = h("button", { type: "button", class: "seg-btn", onclick: () => { xMode = "game"; draw(); } }, "By game");
  const byDate = h("button", { type: "button", class: "seg-btn", onclick: () => { xMode = "date"; draw(); } }, "By date");

  function draw() {
    byGame.classList.toggle("on", xMode === "game");
    byDate.classList.toggle("on", xMode === "date");
    byGame.setAttribute("aria-pressed", String(xMode === "game"));
    byDate.setAttribute("aria-pressed", String(xMode === "date"));

    const mine = hist.byPlayer.get(state.meId);
    const series = [{ name: "You", color: ME_COLOUR, points: seriesPoints(mine, xMode) }];
    const other = compareId != null ? state.players.find((p) => p.id === compareId) : null;
    if (other) series.push({ name: other.name, color: THEM_COLOUR, points: seriesPoints(hist.byPlayer.get(other.id), xMode) });

    chartBox.replaceChildren(lineChart({ series, mode: xMode, baseline: mine[0].before }));

    // legend only when there are two lines (one line needs no key)
    legend.hidden = !other;
    legend.replaceChildren(...series.map((se) =>
      h("span", { class: "legend-item" }, h("span", { class: "legend-key", style: `background:${se.color}` }), se.name)));

    if (other) {
      const hh = headToHead(stats, other.id);
      const parts = [];
      parts.push(hh.together.games ? `Together ${rec(hh.together)}` : "Never partnered");
      parts.push(hh.against.games ? `against ${other.name} ${rec(hh.against)}` : `never played against ${other.name}`);
      h2hLine.textContent = parts.join(" · ");
    } else {
      h2hLine.textContent = xMode === "game"
        ? "Dashed line = starting rating. Tap or hover the chart for details."
        : "One point per day played (rating at the end of the day).";
    }
  }
  draw();

  return h("div", { class: "card" },
    h("div", { class: "chart-controls" },
      select,
      h("div", { class: "seg", role: "group", "aria-label": "X axis" }, byGame, byDate)),
    legend,
    chartBox,
    h2hLine);
}

// ---------- headline numbers ----------
function tile(label, value, sub) {
  return h("div", { class: "tile" },
    h("div", { class: "tile-label" }, label),
    h("div", { class: "tile-value" }, value),
    h("div", { class: "tile-sub" }, sub));
}

function tilesCard(s) {
  const streakText = `${s.streak.won ? "W" : "L"}${s.streak.length}`;
  return h("div", { class: "card" }, h("div", { class: "tiles" },
    tile("Win rate", pct(s.winRate), `${s.wins}W ${s.losses}L in ${s.games.length} games`),
    tile("Peak rating", fmtRating(s.peak.after), fmtDate(s.peak.date)),
    tile("Best session", fmtDelta(s.bestSession.change), `${fmtDate(s.bestSession.date)} · ${rec(s.bestSession)}`),
    tile("Current streak", streakText, `Longest win streak: ${s.longestWinStreak}`),
    tile("Close games", s.close.games ? rec(s.close) : "–", "Won or lost by 2 points or fewer"),
    tile("As underdog", s.asUnderdog.games ? rec(s.asUnderdog) : "–",
      `As favourite: ${s.asFavourite.games ? rec(s.asFavourite) : "–"}`)));
}

// ---------- people ----------
function personRow(rank, who, valueNode, detail) {
  return h("li", { class: "person" },
    rank != null ? h("span", { class: "rank" }, rank) : null,
    avatar(playerFor(who)),
    h("div", { class: "person-main" },
      h("div", { class: "person-name" }, who.name),
      h("div", { class: "person-detail" }, detail)),
    valueNode);
}

function teammatesSection(s) {
  return [
    h("h3", {}, "Best teammates"),
    h("div", { class: "card" },
      h("ol", { class: "people" }, s.bestTeammates.map((p, i) =>
        personRow(i + 1, p, signed(p.elo), `${p.games} game${p.games === 1 ? "" : "s"} together · ${rec(p)}`))),
      h("p", { class: "caption" }, "Elo gained playing together. Elo pays less for wins you were expected to get, so a strong partner isn't an automatic #1.")),
  ];
}

function underdogSection(s) {
  const d = s.underdogDuo;
  const body = d
    ? [
        h("ul", { class: "people" }, personRow(null, d, h("span", { class: "big-num" }, String(d.underdogWins)),
          `${d.underdogWins} win${d.underdogWins === 1 ? "" : "s"} together when the odds were against you`)),
        h("p", { class: "caption" },
          `Best: beat ${d.bestUpset.opponents.map((o) => o.name).join(" & ")} ${d.bestUpset.myScore}–${d.bestUpset.oppScore} `,
          `with a ${pct(d.bestUpset.winChance)} chance (${fmtDate(d.bestUpset.date)}).`),
      ]
    : [h("p", { class: "muted" }, "No underdog wins yet. Win a game the odds say you'll lose and your partner shows up here.")];
  return [h("h3", {}, "Underdog duo"), h("div", { class: "card" }, ...body)];
}

function opponentsSection(s) {
  const fav = s.favouriteOpponent;
  return [
    h("h3", {}, "Nemeses"),
    h("div", { class: "card" },
      s.nemeses.length
        ? h("ol", { class: "people" }, s.nemeses.map((o, i) =>
            personRow(i + 1, o, signed(o.elo), `${o.games} game${o.games === 1 ? "" : "s"} against · ${rec(o)}`)))
        : h("p", { class: "muted" }, "Nobody has taken Elo off you overall. Yet."),
      fav ? h("p", { class: "caption" }, `Favourite opponent: ${fav.name}, `, signed(fav.elo), ` over ${fav.games} game${fav.games === 1 ? "" : "s"} (${rec(fav)}).`) : null),
  ];
}

// ---------- session form ----------
function formSection(s) {
  const bars = s.sessions.slice(-FORM_SESSIONS).map((x) => ({ date: x.date, value: x.change, games: x.games, wins: x.wins }));
  return [
    h("h3", {}, "Session form"),
    h("div", { class: "card" },
      sessionBars({ bars }),
      h("p", { class: "caption" }, `Rating change each day you played${s.sessions.length > FORM_SESSIONS ? ` (last ${FORM_SESSIONS})` : ""}.`)),
  ];
}

// ---------- highlights ----------
function gameLine(g) {
  return `${g.myScore}–${g.oppScore} with ${g.partner.name} vs ${g.opponents.map((o) => o.name).join(" & ")} · ${fmtDate(g.date)}`;
}

function highlightsSection(s) {
  const item = (title, value, g) => h("li", {},
    h("div", { class: "hl-top" }, h("span", { class: "hl-title" }, title), value),
    h("div", { class: "person-detail" }, gameLine(g)));
  return [
    h("h3", {}, "Highlights"),
    h("div", { class: "card" }, h("ul", { class: "highlights" },
      s.biggestUpset ? item("Biggest upset", h("strong", {}, `${pct(s.biggestUpset.winChance)} chance`), s.biggestUpset) : null,
      item("Best game", signed(s.bestGame.delta), s.bestGame),
      s.toughestLoss ? item("Toughest loss", signed(s.toughestLoss.delta), s.toughestLoss) : null)),
  ];
}

// ---------- game log (every number from the charts, as a list) ----------
function gameLog(s) {
  return h("details", { class: "card game-log" },
    h("summary", {}, `All your games (${s.games.length})`),
    h("ul", { class: "log" }, [...s.games].reverse().map((g) =>
      h("li", { class: g.won ? "won" : "" },
        h("div", { class: "log-main" },
          h("div", {}, `${fmtDate(g.date)} · with ${g.partner.name}`),
          h("div", { class: "person-detail" }, `vs ${g.opponents.map((o) => o.name).join(" & ")} · ${pct(g.winChance)} chance`)),
        h("div", { class: "log-score" }, `${g.myScore}–${g.oppScore}`),
        h("div", { class: "log-delta" }, signed(g.delta), h("div", { class: "person-detail" }, fmtRating(g.after)))))));
}
