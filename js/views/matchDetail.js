// The sheet that opens when you tap a match: full details, who logged/changed it and when,
// and the Edit / Delete / Restore actions.
import * as api from "../api.js";
import { state } from "../state.js";
import { h, toast, fmtDateLong, fmtDateTime, friendlyError } from "../ui.js";
import { matchRow } from "../matchItem.js";
import { openEditMatch } from "./addMatch.js";

const nameOf = (id) => (state.players.find((p) => p.id === id) || {}).name || `#${id}`;

// "Alice & Dan 21–16 Eve & Cara" for an old snapshot saved in the change log
function snapshotText(old) {
  return `${nameOf(old.a1)} & ${nameOf(old.a2)}  ${old.score_a}–${old.score_b}  ${nameOf(old.b1)} & ${nameOf(old.b2)}`;
}

const VERB = { edit: "edited this match", delete: "deleted this match", restore: "restored this match" };

// m is a row from get_matches. onChanged runs after an edit / delete / restore so the page can refresh.
export function openMatchDetail(m, { onChanged } = {}) {
  let busy = false;

  // ---------- history (loaded after the sheet opens) ----------
  const historyBox = h("div", {}, h("p", { class: "muted" }, "Loading history…"));

  function renderHistory(rows) {
    if (!rows.length) {
      historyBox.replaceChildren(h("p", { class: "muted" }, "No changes since it was logged."));
      return;
    }
    historyBox.replaceChildren(h("ul", { class: "history" }, rows.map((r) =>
      h("li", {},
        h("div", {}, h("span", { class: "who" }, r.changed_by_name || "Someone"), ` ${VERB[r.action] || r.action}`),
        h("div", { class: "when" }, fmtDateTime(r.logged_at)),
        r.action === "edit" ? h("div", { class: "before" }, `Before: ${snapshotText(r.old_data)}`) : null))));
  }

  api.getMatchLog(m.id).then(renderHistory).catch((err) => {
    if (!err.wrongPasscode) {
      historyBox.replaceChildren(h("p", { class: "error" }, `Couldn't load history: ${friendlyError(err)}`));
    }
  });

  // ---------- actions ----------
  async function setDeleted(deleted) {
    if (busy) return;
    if (deleted && !confirm("Delete this match? Ratings will be recalculated without it. You can restore it later from “Show deleted” on the Matches page.")) return;
    busy = true;
    refreshButtons();
    try {
      await api.setMatchDeleted({ by: state.meId, matchId: m.id, deleted });
      close();
      toast(deleted ? "Match deleted" : "Match restored");
      if (onChanged) onChanged();
    } catch (err) {
      if (!err.wrongPasscode) toast(friendlyError(err));
      busy = false;
      refreshButtons();
    }
  }

  const editBtn = h("button", {
    type: "button", class: "secondary",
    onclick: () => { close(); openEditMatch({ match: m, onDone: onChanged }); },
  }, "Edit");
  const deleteBtn = h("button", { type: "button", class: "danger", onclick: () => setDeleted(true) }, "Delete");
  const restoreBtn = h("button", { type: "button", class: "block", onclick: () => setDeleted(false) }, "Restore match");

  function refreshButtons() {
    editBtn.disabled = deleteBtn.disabled = restoreBtn.disabled = busy;
  }

  const actions = m.deleted
    ? h("div", { class: "detail-actions" }, restoreBtn)
    : h("div", { class: "detail-actions two" }, editBtn, deleteBtn);

  // ---------- layout ----------
  const aWon = m.score_a > m.score_b;
  const sheet = h("div", { class: "sheet", role: "dialog", "aria-modal": "true", "aria-label": "Match details", tabindex: "-1" },
    h("div", { class: "sheet-head" },
      h("button", { type: "button", class: "icon-btn", "aria-label": "Close", onclick: close }, "✕"),
      h("h2", {}, "Match"),
      m.deleted ? h("span", { class: "badge" }, "Deleted") : null),
    h("p", { class: "muted detail-date" }, fmtDateLong(m.played_at)),
    h("div", { class: "detail-score" },
      matchRow(`${m.a1_name} & ${m.a2_name}`, m.score_a, m.delta_a, aWon),
      matchRow(`${m.b1_name} & ${m.b2_name}`, m.score_b, m.delta_b, !aWon)),
    h("p", { class: "muted detail-meta" },
      `Logged by ${m.created_by_name || "unknown"} on ${fmtDateTime(m.created_at)}`),
    actions,
    h("h3", {}, "History"),
    historyBox);

  const root = h("div", { class: "modal" }, sheet);

  function onKey(e) { if (e.key === "Escape") close(); }

  function close() {
    root.remove();
    document.body.style.overflow = "";
    document.removeEventListener("keydown", onKey);
    window.removeEventListener("bt:wrong-passcode", close);
  }

  document.addEventListener("keydown", onKey);
  window.addEventListener("bt:wrong-passcode", close);
  // tapping the dark area around the sheet closes it (nothing is being typed here)
  root.addEventListener("click", (e) => { if (e.target === root) close(); });
  document.body.append(root);
  document.body.style.overflow = "hidden";
  sheet.focus();
}
