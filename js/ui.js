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

// ---------- pixel-art avatars ----------
// A drawing is 16x16 pixels, each on (1) or off (0). In the database it's 64 hex characters:
// row by row from the top-left, each hex character holds 4 pixels (leftmost = highest bit).
export const AVATAR_SIZE = 16;

// "00ff..." -> Uint8Array(256) of 0/1. Anything malformed -> null.
export function avatarToPixels(hex) {
  if (typeof hex !== "string" || !/^[0-9a-f]{64}$/i.test(hex)) return null;
  const px = new Uint8Array(AVATAR_SIZE * AVATAR_SIZE);
  for (let i = 0; i < 64; i++) {
    const nibble = parseInt(hex[i], 16);
    for (let b = 0; b < 4; b++) px[i * 4 + b] = (nibble >> (3 - b)) & 1;
  }
  return px;
}

// Uint8Array(256) of 0/1 -> "00ff...", or null if nothing is drawn.
export function pixelsToAvatar(px) {
  if (!px.some((v) => v)) return null;
  let hex = "";
  for (let i = 0; i < 64; i++) {
    const nibble = (px[i * 4] << 3) | (px[i * 4 + 1] << 2) | (px[i * 4 + 2] << 1) | px[i * 4 + 3];
    hex += nibble.toString(16);
  }
  return hex;
}

// The "on" pixels as one SVG path, joining runs of pixels in a row into a single rectangle.
// Only numbers go into the path, never user text, so this is safe.
function pixelPath(px) {
  let d = "";
  for (let y = 0; y < AVATAR_SIZE; y++) {
    let x = 0;
    while (x < AVATAR_SIZE) {
      if (!px[y * AVATAR_SIZE + x]) { x++; continue; }
      const start = x;
      while (x < AVATAR_SIZE && px[y * AVATAR_SIZE + x]) x++;
      d += `M${start} ${y}h${x - start}v1h${start - x}z`;
    }
  }
  return d;
}

const SVG_NS = "http://www.w3.org/2000/svg";

// A player's picture: their pixel drawing if they have one, otherwise a coloured circle with
// their initial. Both use the same colours (picked from the player's id).
// player.avatar can be a hex string or a Uint8Array (the editor's live preview passes one).
export function avatar(player, { large = false } = {}) {
  const hue = (Number(player.id) * 47) % 360;
  const cls = "avatar" + (large ? " large" : "");
  const px = player.avatar instanceof Uint8Array ? player.avatar : avatarToPixels(player.avatar);

  if (px && px.some((v) => v)) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${AVATAR_SIZE} ${AVATAR_SIZE}`);
    svg.setAttribute("shape-rendering", "crispEdges"); // keep pixels sharp, no blurry edges
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", pixelPath(px));
    path.setAttribute("fill", "currentColor");          // = the avatar's text colour in CSS
    svg.append(path);
    return h("span", { class: cls + " pixel", style: `--hue:${hue}`, "aria-hidden": "true" }, svg);
  }

  const initial = (Array.from((player.name || "?").trim())[0] || "?").toUpperCase();
  return h("span", { class: cls, style: `--hue:${hue}`, "aria-hidden": "true" }, initial);
}

// Turns raw database errors into something a human can read.
export function friendlyError(err) {
  const msg = err && err.message ? err.message : String(err);
  if (/duplicate key/i.test(msg)) return "That name already exists.";
  if (/wrong passcode/i.test(msg)) return "Wrong passcode.";
  if (/failed to fetch|networkerror/i.test(msg)) return "Can't reach the server. Check your connection.";
  return msg;
}
