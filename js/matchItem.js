// One match as a tappable list row. Shared by the dashboard ("Recent games") and the Matches page.
import { state } from "./state.js";
import { h, fmtDate, fmtDateTime, fmtDelta } from "./ui.js";

// A single team line: names, score, and that team's rating change.
export function matchRow(team, score, delta, won) {
  const up = delta != null && Number(delta) >= 0;
  return h("div", { class: "match-row" + (won ? " won" : "") },
    h("span", { class: "match-team" }, team),
    h("span", { class: "match-score" }, score),
    h("span", { class: "match-delta " + (up ? "up" : "down") }, delta == null ? "" : fmtDelta(delta)));
}

// m is a row from get_matches. showMeta adds the "Logged by … · edited" line.
export function matchItem(m, { onOpen, showMeta = false } = {}) {
  const aWon = m.score_a > m.score_b;
  const mine = [m.a1, m.a2, m.b1, m.b2].includes(state.meId);

  let meta = null;
  if (showMeta) {
    const who = m.created_by_name || "unknown";
    meta = h("div", { class: "match-meta" },
      `Logged by ${who} · ${fmtDateTime(m.created_at)}`,
      m.edits ? ` · edited ${m.edits}×` : "");
  }

  return h("li", { class: "match" + (mine ? " mine" : "") + (m.deleted ? " deleted" : "") },
    h("button", { type: "button", class: "match-card", onclick: () => onOpen && onOpen(m) },
      h("div", { class: "match-top" },
        h("span", { class: "match-date" }, fmtDate(m.played_at)),
        m.deleted ? h("span", { class: "badge" }, "Deleted") : null),
      matchRow(`${m.a1_name} & ${m.a2_name}`, m.score_a, m.delta_a, aWon),
      matchRow(`${m.b1_name} & ${m.b2_name}`, m.score_b, m.delta_b, !aWon),
      meta));
}
