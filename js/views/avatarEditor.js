// The pixel-art avatar editor: a pop-up (bottom sheet) with a 16x16 drawing grid,
// pen / eraser, brush size, undo / redo, clear, and Save / Cancel.
// Opened from My profile by tapping your picture.
import * as api from "../api.js";
import { h, toast, avatar, avatarToPixels, pixelsToAvatar, AVATAR_SIZE, friendlyError } from "../ui.js";

const N = AVATAR_SIZE;          // 16 cells across and down
const CELL = 30;                // drawing resolution per cell; CSS scales the canvas to fit the screen
const MAX_UNDO = 100;

// player: a row from state.players. onSaved runs after a successful save (the page re-renders).
export function openAvatarEditor({ player, onSaved }) {
  const hue = (Number(player.id) * 47) % 360;
  const COLOURS = {                       // same colours avatar() uses in style.css
    paper: `hsl(${hue}, 40%, 28%)`,
    ink: `hsl(${hue}, 80%, 85%)`,
    grid: "rgba(255, 255, 255, .09)",
    cursor: "rgba(255, 255, 255, .7)",
  };

  // The drawing: one number per pixel, 0 = off, 1 = on. Index = y * 16 + x.
  const original = avatarToPixels(player.avatar) || new Uint8Array(N * N);
  let px = original.slice();
  const undoStack = [];                   // snapshots of px from before each change
  const redoStack = [];
  let tool = "pen";                       // "pen" | "eraser"
  let brush = 1;                          // brush is a brush x brush square of cells
  let busy = false;

  // ---------- canvas ----------
  const canvas = h("canvas", { class: "pixel-canvas", width: N * CELL, height: N * CELL, "aria-label": "Drawing grid" });
  const ctx = canvas.getContext("2d");
  let hover = null;                       // cell under the mouse, to outline the brush (mouse only)

  function draw() {
    ctx.fillStyle = COLOURS.paper;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = COLOURS.ink;
    for (let i = 0; i < px.length; i++) {
      if (px[i]) ctx.fillRect((i % N) * CELL, Math.floor(i / N) * CELL, CELL, CELL);
    }
    // faint grid lines so you can see where the cells are
    ctx.strokeStyle = COLOURS.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let k = 1; k < N; k++) {
      ctx.moveTo(k * CELL + 0.5, 0); ctx.lineTo(k * CELL + 0.5, canvas.height);
      ctx.moveTo(0, k * CELL + 0.5); ctx.lineTo(canvas.width, k * CELL + 0.5);
    }
    ctx.stroke();
    if (hover) {
      const s = brushStart(hover.x), t = brushStart(hover.y);
      ctx.strokeStyle = COLOURS.cursor;
      ctx.lineWidth = 2;
      ctx.strokeRect(s * CELL + 1, t * CELL + 1, brush * CELL - 2, brush * CELL - 2);
    }
  }

  // Top-left cell of the brush square, so the square is roughly centred on the pointer.
  const brushStart = (c) => c - Math.floor((brush - 1) / 2);

  // Screen position -> grid cell (clamped to the grid).
  function cellAt(e) {
    const r = canvas.getBoundingClientRect();
    const clamp = (v) => Math.max(0, Math.min(N - 1, v));
    return {
      x: clamp(Math.floor(((e.clientX - r.left) / r.width) * N)),
      y: clamp(Math.floor(((e.clientY - r.top) / r.height) * N)),
    };
  }

  function stamp({ x, y }) {
    const value = tool === "pen" ? 1 : 0;
    const sx = brushStart(x), sy = brushStart(y);
    for (let yy = sy; yy < sy + brush; yy++) {
      for (let xx = sx; xx < sx + brush; xx++) {
        if (xx >= 0 && xx < N && yy >= 0 && yy < N) px[yy * N + xx] = value;
      }
    }
  }

  // Stamp every cell on the straight line between two cells, so a fast swipe doesn't leave gaps.
  function stampLine(a, b) {
    const steps = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
    for (let i = 1; i <= steps; i++) {
      stamp({
        x: Math.round(a.x + ((b.x - a.x) * i) / steps),
        y: Math.round(a.y + ((b.y - a.y) * i) / steps),
      });
    }
  }

  // ---------- one stroke = finger/mouse down, move, up ----------
  let stroke = null;                      // { before: snapshot, last: cell } while drawing

  canvas.addEventListener("pointerdown", (e) => {
    if (busy || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId); // keep getting moves even if the finger leaves the grid
    const cell = cellAt(e);
    stroke = { before: px.slice(), last: cell };
    stamp(cell);
    draw();
  });

  canvas.addEventListener("pointermove", (e) => {
    const cell = cellAt(e);
    if (e.pointerType === "mouse") hover = cell;
    if (stroke) {
      stampLine(stroke.last, cell);
      stroke.last = cell;
    }
    draw();
  });

  function endStroke() {
    if (!stroke) return;
    if (!same(stroke.before, px)) commit(stroke.before);
    stroke = null;
  }
  canvas.addEventListener("pointerup", endStroke);
  canvas.addEventListener("pointercancel", endStroke);
  canvas.addEventListener("pointerleave", () => { hover = null; draw(); });

  const same = (a, b) => a.every((v, i) => v === b[i]);

  // Record a change for undo (`before` = how it looked before the change).
  function commit(before) {
    undoStack.push(before);
    if (undoStack.length > MAX_UNDO) undoStack.shift();
    redoStack.length = 0;                 // a new change throws away anything you could redo
    refresh();
  }

  function undo() {
    if (!undoStack.length || busy) return;
    redoStack.push(px);
    px = undoStack.pop();
    refresh();
  }

  function redo() {
    if (!redoStack.length || busy) return;
    undoStack.push(px);
    px = redoStack.pop();
    refresh();
  }

  function clearAll() {
    if (!px.some((v) => v) || busy) return;
    const before = px.slice();
    px.fill(0);
    commit(before);
  }

  // ---------- controls ----------
  const penBtn = h("button", { type: "button", class: "tool", onclick: () => setTool("pen") }, "✏️ Pen");
  const eraserBtn = h("button", { type: "button", class: "tool", onclick: () => setTool("eraser") }, "🧽 Eraser");
  const undoBtn = h("button", { type: "button", class: "tool", "aria-label": "Undo", onclick: undo }, "↶ Undo");
  const redoBtn = h("button", { type: "button", class: "tool", "aria-label": "Redo", onclick: redo }, "↷ Redo");

  function setTool(t) {
    tool = t;
    penBtn.classList.toggle("on", t === "pen");
    eraserBtn.classList.toggle("on", t === "eraser");
    penBtn.setAttribute("aria-pressed", String(t === "pen"));
    eraserBtn.setAttribute("aria-pressed", String(t === "eraser"));
  }

  const brushValue = h("span", { class: "brush-value" }, "1");
  const slider = h("input", {
    type: "range", min: "1", max: "4", step: "1", value: "1", "aria-label": "Brush size",
    oninput: (e) => {
      brush = Number(e.target.value);
      brushValue.textContent = String(brush);
      draw();
    },
  });
  const clearBtn = h("button", { type: "button", class: "chip", onclick: clearAll }, "Clear");

  const preview = h("div", { class: "avatar-preview" });
  const cancelBtn = h("button", { type: "button", class: "secondary", onclick: close }, "Cancel");
  const saveBtn = h("button", { type: "button", onclick: save }, "Save");

  // Redraw the grid + preview and enable/disable buttons to match the current state.
  function refresh() {
    draw();
    preview.replaceChildren(
      avatar({ ...player, avatar: px }),
      avatar({ ...player, avatar: px }, { large: true }));
    undoBtn.disabled = busy || !undoStack.length;
    redoBtn.disabled = busy || !redoStack.length;
    clearBtn.disabled = busy || !px.some((v) => v);
    saveBtn.disabled = busy || !dirty();
    cancelBtn.disabled = busy;
  }

  const dirty = () => !same(px, original);

  // ---------- save / close ----------
  async function save() {
    if (busy || !dirty()) return;
    busy = true;
    saveBtn.textContent = "Saving…";
    refresh();
    try {
      const hex = pixelsToAvatar(px);     // null if the grid is blank -> back to the initial
      await api.setAvatar(player.id, hex);
      player.avatar = hex;                // so every screen shows it straight away
      forceClose();
      toast(hex ? "Avatar saved" : "Avatar removed");
      if (onSaved) onSaved();
    } catch (err) {
      if (!err.wrongPasscode) toast(friendlyError(err));
      busy = false;
      saveBtn.textContent = "Save";
      refresh();
    }
  }

  function close() {
    if (busy) return;
    if (dirty() && !confirm("Discard your drawing changes?")) return;
    forceClose();
  }

  function forceClose() {
    root.remove();
    document.body.style.overflow = "";
    document.removeEventListener("keydown", onKey);
    window.removeEventListener("bt:wrong-passcode", forceClose);
  }

  function onKey(e) {
    if (e.key === "Escape") { close(); return; }
    // desktop shortcuts: Ctrl+Z = undo, Ctrl+Y or Ctrl+Shift+Z = redo (Cmd on a Mac)
    if (!(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    if (k === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); redo(); }
  }

  // ---------- layout ----------
  const sheet = h("div", { class: "sheet", role: "dialog", "aria-modal": "true", "aria-label": "Draw your avatar", tabindex: "-1" },
    h("div", { class: "sheet-head" },
      h("button", { type: "button", class: "icon-btn", "aria-label": "Close", onclick: close }, "✕"),
      h("h2", {}, "Your avatar"),
      preview),
    h("div", { class: "canvas-wrap" }, canvas),
    h("div", { class: "tool-row" }, penBtn, eraserBtn, undoBtn, redoBtn),
    h("div", { class: "brush-row" },
      h("label", { class: "muted" }, "Brush"),
      slider, brushValue, clearBtn),
    h("p", { class: "muted hint" }, "Save a blank grid to go back to your initial."),
    h("div", { class: "detail-actions two" }, cancelBtn, saveBtn));

  // Deliberately no "tap outside to close": a stroke that ends off the grid shouldn't lose your drawing.
  const root = h("div", { class: "modal" }, sheet);

  document.addEventListener("keydown", onKey);
  window.addEventListener("bt:wrong-passcode", forceClose);
  document.body.append(root);
  document.body.style.overflow = "hidden";
  setTool("pen");
  refresh();
  sheet.focus();
}
