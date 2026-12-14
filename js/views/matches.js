// Every match, newest first, grouped by day. Tap one to see details, edit, delete or restore.
import * as api from "../api.js";
import { h, fmtDateLong } from "../ui.js";
import { matchItem } from "../matchItem.js";
import { openMatchDetail } from "./matchDetail.js";

const PAGE_SIZE = 40;
let showDeleted = false;   // these two stay as you left them while the app is open
let shown = PAGE_SIZE;

export async function renderMatches({ rerender }) {
  const all = await api.getMatches(true);                  // everything, deleted included; filtered below
  const deletedCount = all.filter((m) => m.deleted).length;
  if (!deletedCount) showDeleted = false;

  const list = h("div", {});

  // Redraws the list from data we already have (used by the toggle and "Show more": no refetch).
  function draw() {
    const visible = showDeleted ? all : all.filter((m) => !m.deleted);
    if (!visible.length) {
      list.replaceChildren(h("div", { class: "card" }, h("p", { class: "muted" }, "No matches yet.")));
      return;
    }
    const nodes = [];
    let day = null;
    let ul = null;
    for (const m of visible.slice(0, shown)) {
      if (m.played_at !== day) {              // new day -> new heading + card
        day = m.played_at;
        ul = h("ul", { class: "matches" });
        nodes.push(h("h3", {}, fmtDateLong(day)), h("div", { class: "card" }, ul));
      }
      ul.append(matchItem(m, { showMeta: true, onOpen: (match) => openMatchDetail(match, { onChanged: rerender }) }));
    }
    if (visible.length > shown) {
      nodes.push(h("button", {
        class: "secondary block",
        onclick: () => { shown += PAGE_SIZE; draw(); },
      }, `Show more (${visible.length - shown} left)`));
    }
    list.replaceChildren(...nodes);
  }
  draw();

  const toggle = deletedCount
    ? h("label", { class: "toggle" },
        h("input", {
          type: "checkbox", checked: showDeleted,
          onchange: (e) => { showDeleted = e.target.checked; draw(); },
        }),
        `Show deleted (${deletedCount})`)
    : null;

  return h("div", {},
    h("div", { class: "section-head page-head" }, h("h2", {}, "Matches"), toggle),
    list);
}
