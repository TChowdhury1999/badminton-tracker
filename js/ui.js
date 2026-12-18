// Tiny UI helpers. Everything is built with DOM nodes + textContent, never innerHTML,
// so a player name like "<script>" can't inject code into the page.

// h("div", { class: "card", onclick: fn }, "text", childNode, ...)
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === "class") el.className = value;
    else if (key.startsWith("on")) el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (value === true) el.setAttribute(key, "");
    else el.setAttribute(key, value);
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

const viewEl = document.getElementById("view");
export function show(...nodes) {
  viewEl.replaceChildren(...nodes.flat().filter((n) => n != null && n !== false));
}

let toastTimer;
export function toast(message) {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3500);
}

export const fmtRating = (n) => Math.round(Number(n));

// "+12" / "−8" / "0" (with a proper minus sign)
export function fmtDelta(n) {
  const v = Math.round(Number(n));
  return v > 0 ? `+${v}` : v < 0 ? `−${Math.abs(v)}` : "0";
}

// 1 -> "1st", 2 -> "2nd", 11 -> "11th", 23 -> "23rd"
export function ordinal(n) {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  return `${n}${{ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th"}`;
}

// "2026-12-14" -> "Mon 14 Dec"
export function fmtDate(iso) {
  return new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

// "2026-12-14" -> "Mon 14 Dec 2026"
export function fmtDateLong(iso) {
  return `${fmtDate(iso)} ${iso.slice(0, 4)}`; // built from fmtDate so the two always match (no stray comma)
}

// a timestamp from the database -> "14 Dec, 21:32" (in the viewer's own time zone)
export function fmtDateTime(ts) {
  return new Date(ts).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

// A player's picture. Today: a coloured circle with their initial.
// Later: draw the pixel-art image here instead, and every screen picks it up.
export function avatar(player, { large = false } = {}) {
  const initial = (Array.from((player.name || "?").trim())[0] || "?").toUpperCase();
  const hue = (Number(player.id) * 47) % 360;
  return h("span", { class: "avatar" + (large ? " large" : ""), style: `--hue:${hue}`, "aria-hidden": "true" }, initial);
}

// Turns raw database errors into something a human can read.
export function friendlyError(err) {
  const msg = err && err.message ? err.message : String(err);
  if (/duplicate key/i.test(msg)) return "That name already exists.";
  if (/wrong passcode/i.test(msg)) return "Wrong passcode.";
  if (/failed to fetch|networkerror/i.test(msg)) return "Can't reach the server. Check your connection.";
  return msg;
}
