import { h } from "../ui.js";

// Milestone 2: pick the four players, enter the score, submit.
export async function renderLog() {
  return h("div", { class: "card" },
    h("h2", {}, "Log match"),
    h("p", { class: "muted" }, "Coming in the next step."));
}
