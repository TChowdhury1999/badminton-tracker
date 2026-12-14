import { h } from "../ui.js";

// Milestone 3: list of matches with edit / delete / restore and the change log.
export async function renderHistory() {
  return h("div", { class: "card" },
    h("h2", {}, "History"),
    h("p", { class: "muted" }, "Coming in a later step."));
}
