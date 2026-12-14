// The match form pop-up, used for both "Add match" and "Edit match": a court you tap to
// choose players, score controls, a live win-probability bar, an optional date, and submit.
//
// It is plain DOM, built once. Instead of re-rendering everything on each change (which would
// wipe a score box while you're typing in it), small functions below update just the pieces
// that changed, and update() refreshes the derived bits (probability, hints, button states).
import * as api from "../api.js";
import { state, refreshPlayers } from "../state.js";
import { h, toast, avatar, fmtRating, fmtDate, friendlyError } from "../ui.js";

const pad = (n) => String(n).padStart(2, "0");
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const num = (s) => parseInt(s, 10) || 0; // "" -> 0

// Soft warning only (never blocks): flags scores that aren't a normal finish, to catch typos.
// Normal = 21 with the other side on 19 or fewer; deuce games won by exactly 2 (up to 30);
// or an 8-0 whitewash.
function unusualScore(a, b) {
  const w = Math.max(a, b);
  const l = Math.min(a, b);
  const normal =
    (w === 21 && l <= 19) ||
    (w >= 22 && w <= 29 && w - l === 2) ||
    (w === 30 && l >= 28) ||
    (w === 8 && l === 0);
  return normal ? "" : "That's not a usual finishing score. Double-check it before submitting.";
}

// ---------- the two ways in ----------

// onDone is called after a match is saved (the page uses it to refresh itself).
export function openAddMatch({ onDone } = {}) {
  openMatchForm({
    title: "Add match",
    initial: { slots: [state.meId, null, null, null], a: "0", b: "0", date: todayStr() },
    submitLabel: "Submit match",
    successMessage: "Match logged",
    submit: (p) => api.submitMatch({ by: state.meId, ...p }),
    onDone,
  });
}

// match is a row from get_matches.
export function openEditMatch({ match, onDone } = {}) {
  openMatchForm({
    title: "Edit match",
    initial: {
      slots: [match.a1, match.a2, match.b1, match.b2],
      a: String(match.score_a), b: String(match.score_b), date: match.played_at,
    },
    submitLabel: "Save changes",
    successMessage: "Match updated",
    submit: (p) => api.editMatch({ by: state.meId, matchId: match.id, ...p }),
    requireChange: true,   // nothing to save until something is different
    showDate: true,        // the date row starts open when editing
    onDone,
  });
}

// ---------- the form itself ----------
function openMatchForm({ title, initial, submitLabel, successMessage, submit: doSubmit, requireChange = false, showDate = false, onDone }) {
  // slots: 0 = left top, 1 = left bottom, 2 = right top, 3 = right bottom
  const slots = initial.slots.slice();
  const score = { a: initial.a, b: initial.b };   // a = left side, b = right side (kept as text while typing)
  const used21 = { a: false, b: false };
  let date = initial.date;
  let busy = false;
  let pickerEl = null;

  const key = () => JSON.stringify([slots, num(score.a), num(score.b), date]);
  const startKey = key();

  const byId = (id) => state.players.find((p) => p.id === id) || null;

  // ---------- court ----------
  const slotEls = [0, 1, 2, 3].map((i) =>
    h("button", { type: "button", class: "slot", onclick: () => openPicker(i) }));

  function renderSlot(i) {
    const p = byId(slots[i]);
    const el = slotEls[i];
    el.classList.toggle("empty", !p);
    el.setAttribute("aria-label", p ? `${p.name}. Tap to change` : "Choose a player");
    el.replaceChildren(
      ...(p
        ? [avatar(p), h("span", { class: "slot-name" }, p.name)]
        : [h("span", { class: "slot-plus" }, "+"), h("span", { class: "slot-name" }, "Add player")]));
  }

  const court = h("div", { class: "court" },
    h("div", { class: "half" }, slotEls[0], slotEls[1]),
    h("div", { class: "net" }),
    h("div", { class: "half" }, slotEls[2], slotEls[3]));

  // ---------- win probability ----------
  const probFill = h("span", { class: "prob-fill" });
  const probLeft = h("span");
  const probRight = h("span");
  const probBox = h("div", { class: "prob" },
    h("div", { class: "prob-bar" }, probFill),
    h("div", { class: "prob-text" }, probLeft, probRight));
  const probHint = h("p", { class: "muted prob-hint" }, "Pick all four players to see each side's chance of winning.");

  // ---------- scores ----------
  const inputs = {};
  const plus21 = {};

  function bump(side, delta) {
    score[side] = String(Math.min(99, Math.max(0, num(score[side]) + delta)));
    inputs[side].value = score[side];
    update();
  }

  function scoreColumn(side) {
    inputs[side] = h("input", {
      type: "text", inputmode: "numeric", pattern: "[0-9]*", class: "score-input", // digits-only + 2-char limit enforced in oninput below
      value: score[side], "aria-label": side === "a" ? "Left side score" : "Right side score",
      onfocus: (e) => e.target.select(),
      oninput: (e) => {
        const v = e.target.value.replace(/\D/g, "").slice(0, 2);
        e.target.value = v;
        score[side] = v;
        update();
      },
    });
    const step = (d) => h("button", {
      type: "button", class: "step", "aria-label": `${d > 0 ? "Plus" : "Minus"} ${Math.abs(d)}`,
      onclick: () => bump(side, d),
    }, d > 0 ? `+${d}` : `−${Math.abs(d)}`);
    // "+21" adds 21, so it can only be pressed once per side (stops an accidental double-tap making 42).
    plus21[side] = h("button", {
      type: "button", class: "plus21",
      onclick: () => { if (used21[side]) return; used21[side] = true; bump(side, 21); },
    }, "+21");
    return h("div", { class: "score-col" }, inputs[side], h("div", { class: "steps" }, step(-5), step(-1), step(1), step(5)), plus21[side]);
  }

  const scores = h("div", { class: "scores" }, scoreColumn("a"), scoreColumn("b"));

  // ---------- date (hidden until you tap the chip, unless editing) ----------
  const dateInput = h("input", {
    type: "date", value: date, max: todayStr(), "aria-label": "Date played",
    onchange: (e) => { date = e.target.value || todayStr(); update(); },
  });
  const dateRow = h("div", { class: "date-row", hidden: !showDate }, h("label", {}, "Played on"), dateInput);
  const dateBtn = h("button", {
    type: "button", class: "chip", "aria-label": "Change the date played",
    onclick: () => { dateRow.hidden = !dateRow.hidden; },
  });

  // ---------- submit ----------
  const hint = h("p", { class: "muted hint" });
  const note = h("p", { class: "warn hint" });
  const submitBtn = h("button", { type: "button", class: "block", onclick: submit }, submitLabel);

  async function submit() {
    if (busy) return;
    busy = true;
    update();
    try {
      await doSubmit({
        a1: slots[0], a2: slots[1], b1: slots[2], b2: slots[3],
        scoreA: num(score.a), scoreB: num(score.b),
        playedAt: date,
      });
      close();
      toast(successMessage);
      if (onDone) onDone();
    } catch (err) {
      if (!err.wrongPasscode) toast(friendlyError(err));
      busy = false;
      update();
    }
  }

  // ---------- derived bits ----------
  function update() {
    dateBtn.textContent = date === todayStr() ? "Today" : fmtDate(date);

    plus21.a.disabled = used21.a;
    plus21.b.disabled = used21.b;

    const full = slots.every((id) => id != null && byId(id));
    probBox.hidden = !full;
    probHint.hidden = full;
    if (full) {
      const avg = (x, y) => (Number(byId(x).rating) + Number(byId(y).rating)) / 2;
      const ea = 1 / (1 + Math.pow(10, (avg(slots[2], slots[3]) - avg(slots[0], slots[1])) / 400));
      const left = Math.round(ea * 100);
      probFill.style.width = `${(ea * 100).toFixed(1)}%`;
      probLeft.textContent = `Left ${left}%`;
      probRight.textContent = `${100 - left}% Right`;
    }

    const a = num(score.a);
    const b = num(score.b);
    let problem = "";
    if (!full) problem = "Choose all four players.";
    else if (a === b) problem = "The scores can't be level.";
    else if (requireChange && key() === startKey) problem = "No changes yet.";
    hint.textContent = problem;
    note.textContent = problem ? "" : unusualScore(a, b);
    submitBtn.disabled = busy || !!problem;
    submitBtn.textContent = busy ? "Please wait…" : submitLabel;
  }

  // ---------- player picker (a second sheet on top) ----------
  function openPicker(i) {
    closePicker();
    const taken = new Set(slots.filter((id, j) => j !== i && id != null));
    const options = state.players
      .filter((p) => !taken.has(p.id))
      .sort((x, y) => x.name.localeCompare(y.name, undefined, { sensitivity: "base" }));

    const choose = (id) => { slots[i] = id; renderSlot(i); closePicker(); update(); };

    const nameInput = h("input", { type: "text", placeholder: "New player name", maxlength: "40", required: true });
    const addForm = h("form", {
      class: "form-row",
      onsubmit: async (e) => {
        e.preventDefault();
        try {
          const id = await api.addPlayer(nameInput.value);
          await refreshPlayers();
          choose(id);
        } catch (err) { if (!err.wrongPasscode) toast(friendlyError(err)); }
      },
    }, nameInput, h("button", { type: "submit" }, "Add"));

    const list = h("div", { class: "picker-list" }, options.map((p) =>
      h("button", { type: "button", class: "pick" + (p.id === slots[i] ? " current" : ""), onclick: () => choose(p.id) },
        avatar(p), h("span", { class: "pick-name" }, p.name), h("span", { class: "muted" }, fmtRating(p.rating)))));

    pickerEl = h("div", { class: "picker-backdrop", onclick: closePicker },
      h("div", { class: "picker", role: "dialog", "aria-label": "Choose player", onclick: (e) => e.stopPropagation() },
        h("h3", { style: "margin-top:0" }, "Choose player"),
        options.length ? list : h("p", { class: "muted" }, "Everyone is already on the court."),
        h("h3", {}, "New player"),
        addForm));
    root.append(pickerEl);
  }

  function closePicker() {
    if (pickerEl) { pickerEl.remove(); pickerEl = null; }
  }

  // ---------- assemble + open / close ----------
  const sheet = h("div", { class: "sheet", role: "dialog", "aria-modal": "true", "aria-label": title, tabindex: "-1" },
    h("div", { class: "sheet-head" },
      h("button", { type: "button", class: "icon-btn", "aria-label": "Close", onclick: close }, "✕"),
      h("h2", {}, title),
      dateBtn),
    dateRow,
    court,
    probBox, probHint,
    scores,
    hint, note,
    submitBtn);

  const root = h("div", { class: "modal" }, sheet);

  function onKey(e) {
    if (e.key !== "Escape") return;
    if (pickerEl) closePicker(); else close();
  }

  function close() {
    closePicker();
    root.remove();
    document.body.style.overflow = "";
    document.removeEventListener("keydown", onKey);
    window.removeEventListener("bt:wrong-passcode", close);
  }

  document.addEventListener("keydown", onKey);
  window.addEventListener("bt:wrong-passcode", close); // passcode changed: the gate takes over
  document.body.append(root);
  document.body.style.overflow = "hidden"; // stop the page behind from scrolling
  [0, 1, 2, 3].forEach(renderSlot);
  update();
  sheet.focus();
}
