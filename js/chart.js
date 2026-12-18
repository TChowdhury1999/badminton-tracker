// Small hand-drawn SVG charts (no chart library, to keep "no npm, no build step").
// Each chart redraws itself to fit its box whenever the box changes width.
// Only numbers and dates go into the SVG; names go into the tooltip via textContent.
import { h, fmtDate, fmtDelta } from "./ui.js";

const NS = "http://www.w3.org/2000/svg";
function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
  for (const c of children) if (c != null) el.append(c);
  return el;
}
const label = (x, y, text, anchor = "middle") =>
  s("text", { x, y, "text-anchor": anchor, class: "axis" }, String(text));

// "2026-12-14" <-> a whole number of days, so dates can sit on an x axis
export const dayNum = (iso) => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5);
export const isoOfDay = (n) => new Date(n * 864e5).toISOString().slice(0, 10);

// A "round" step for axis ticks: 1, 2, 2.5, 5 or 10 times a power of ten.
function niceStep(range, target) {
  const raw = range / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
}

// A box that calls draw(box, width) once it's on screen, and again whenever its width changes.
function responsive(className, draw) {
  const box = h("div", { class: "chart " + className });
  let lastWidth = 0;
  new ResizeObserver(([entry]) => {
    const w = Math.round(entry.contentRect.width);
    if (w > 0 && w !== lastWidth) { lastWidth = w; draw(box, w); }
  }).observe(box);
  return box;
}

// Places the tooltip above the chart at pixel x, kept inside the box.
function placeTip(tip, x, width) {
  tip.hidden = false;
  const w = tip.offsetWidth;
  tip.style.left = `${Math.max(0, Math.min(width - w, x - w / 2))}px`;
}

const tipRow = (color, value, name) =>
  h("div", { class: "tip-row" },
    h("span", { class: "tip-key", style: `background:${color}` }),
    h("strong", {}, value), " ", h("span", { class: "muted" }, name));

// ---------- line chart: rating over time ----------
// series: [{ name, color, points: [{ x, y }] }] with points sorted by x.
// mode "game": x = game number (0 = starting rating). mode "date": x = dayNum(date).
// baseline: a dashed reference line (the starting rating).
export function lineChart({ series, mode, baseline }) {
  return responsive("line-chart", (box, W) => {
    const H = 220;
    const m = { l: 42, r: 14, t: 14, b: 26 };
    const all = series.flatMap((se) => se.points);
    const xs = [...new Set(all.map((p) => p.x))].sort((a, b) => a - b);

    let x0 = xs[0], x1 = xs[xs.length - 1];
    if (x0 === x1) { x0 -= 1; x1 += 1; }
    let y0 = Math.min(baseline, ...all.map((p) => p.y));
    let y1 = Math.max(baseline, ...all.map((p) => p.y));
    const pad = Math.max(8, (y1 - y0) * 0.08);
    const yStep = niceStep(y1 - y0 + pad * 2, 4);
    y0 = Math.floor((y0 - pad) / yStep) * yStep;
    y1 = Math.ceil((y1 + pad) / yStep) * yStep;

    const X = (v) => m.l + ((v - x0) / (x1 - x0)) * (W - m.l - m.r);
    const Y = (v) => m.t + ((y1 - v) / (y1 - y0)) * (H - m.t - m.b);
    const svg = s("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, class: "chart-svg", role: "img", "aria-label": "Rating over time" });

    // grid + y axis labels
    for (let v = y0; v <= y1 + 1e-9; v += yStep) {
      svg.append(s("line", { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: "grid" }),
                 label(m.l - 6, Y(v) + 4, Math.round(v), "end"));
    }
    svg.append(s("line", { x1: m.l, x2: W - m.r, y1: Y(baseline), y2: Y(baseline), class: "baseline" }));

    // x axis labels
    let ticks;
    if (mode === "game") {
      const step = Math.max(1, Math.round(niceStep(x1 - x0, 5)));
      ticks = [];
      for (let v = Math.ceil(x0 / step) * step; v <= x1; v += step) ticks.push(v);
    } else {
      const count = Math.min(xs.length, W < 420 ? 3 : 5);   // a few of the actual days played
      ticks = count === 1 ? xs : Array.from({ length: count }, (_, i) => xs[Math.round((i * (xs.length - 1)) / (count - 1))]);
    }
    const fmtX = (v) => (mode === "game" ? String(v) : fmtDate(isoOfDay(v)).replace(/^\w+ /, "")); // "14 Dec"
    for (const v of [...new Set(ticks)]) svg.append(label(X(v), H - 8, fmtX(v)));

    // the lines, with a ringed dot on each series' latest point
    for (const se of series) {
      if (se.points.length > 1) {
        const d = se.points.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join("");
        svg.append(s("path", { d, class: "series", stroke: se.color }));
      }
      const end = se.points[se.points.length - 1];
      svg.append(s("circle", { cx: X(end.x), cy: Y(end.y), r: 4.5, fill: se.color, class: "ring" }));
    }

    // ---------- hover / touch: crosshair snaps to the nearest x, tooltip lists every series ----------
    const hair = s("line", { y1: m.t, y2: H - m.b, class: "hair", visibility: "hidden" });
    const dots = series.map((se) => s("circle", { r: 4.5, fill: se.color, class: "ring", visibility: "hidden" }));
    svg.append(hair, ...dots);
    const tip = h("div", { class: "chart-tip", hidden: true });

    // A series' value at x: that exact point, or (by date) their latest rating on or before that day.
    function valueAt(se, x) {
      let found = null;
      for (const p of se.points) {
        if (p.x === x) return p;
        if (mode === "date" && p.x < x) found = p;
      }
      return found;
    }

    function showAt(clientX) {
      const px = clientX - svg.getBoundingClientRect().left;
      let x = xs[0];
      for (const v of xs) if (Math.abs(X(v) - px) < Math.abs(X(x) - px)) x = v;
      hair.setAttribute("x1", X(x)); hair.setAttribute("x2", X(x));
      hair.setAttribute("visibility", "visible");
      const rows = [];
      series.forEach((se, i) => {
        const p = valueAt(se, x);
        dots[i].setAttribute("visibility", p ? "visible" : "hidden");
        if (!p) return;
        dots[i].setAttribute("cx", X(x)); dots[i].setAttribute("cy", Y(p.y));
        const note = p.x === x ? p.note : "no game that day"; // carried over from an earlier day
        rows.push(tipRow(se.color, Math.round(p.y), se.name + (note ? ` · ${note}` : "")));
      });
      const title = mode === "game" ? (x === 0 ? "Start" : `Game ${x}`) : fmtDate(isoOfDay(x));
      tip.replaceChildren(h("div", { class: "tip-title" }, title), ...rows);
      placeTip(tip, X(x), W);
    }
    function hide() {
      hair.setAttribute("visibility", "hidden");
      dots.forEach((d) => d.setAttribute("visibility", "hidden"));
      tip.hidden = true;
    }

    svg.addEventListener("pointerdown", (e) => showAt(e.clientX));
    svg.addEventListener("pointermove", (e) => showAt(e.clientX));
    svg.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") hide(); });

    box.replaceChildren(svg, tip);
  });
}

// ---------- bar chart: rating change per session ----------
// bars: [{ date, value, games, wins }]. Up = green, down = red, from a zero line.
export function sessionBars({ bars }) {
  return responsive("bar-chart", (box, W) => {
    const H = 150;
    const m = { l: 34, r: 8, t: 10, b: 22 };
    const vals = bars.map((b) => b.value);
    let y0 = Math.min(0, ...vals), y1 = Math.max(0, ...vals);
    if (y0 === y1) y1 = 1;
    const step = niceStep(y1 - y0, 3);
    y0 = Math.floor(y0 / step) * step;
    y1 = Math.ceil(y1 / step) * step;
    const Y = (v) => m.t + ((y1 - v) / (y1 - y0)) * (H - m.t - m.b);
    const band = (W - m.l - m.r) / bars.length;
    const bw = Math.min(28, band * 0.62);

    const svg = s("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, class: "chart-svg", role: "img", "aria-label": "Rating change per session" });
    for (let v = y0; v <= y1 + 1e-9; v += step) {
      svg.append(s("line", { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: v === 0 ? "zero" : "grid" }),
                 label(m.l - 6, Y(v) + 4, v > 0 ? `+${Math.round(v)}` : Math.round(v), "end"));
    }

    const tip = h("div", { class: "chart-tip", hidden: true });
    bars.forEach((b, i) => {
      const cx = m.l + band * (i + 0.5);
      const top = Y(Math.max(0, b.value)), bottom = Y(Math.min(0, b.value));
      const hgt = Math.max(1.5, bottom - top);
      const r = Math.min(4, hgt, bw / 2);
      const x = cx - bw / 2;
      // rounded only at the data end (top for gains, bottom for losses), square on the zero line
      const d = b.value >= 0
        ? `M${x} ${top + hgt}V${top + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${top + hgt}z`
        : `M${x} ${top}V${top + hgt - r}q0 ${r} ${r} ${r}h${bw - 2 * r}q${r} 0 ${r} ${-r}V${top}z`;
      svg.append(s("path", { d, class: b.value >= 0 ? "bar up" : "bar down" }));

      // an invisible full-height target, bigger than the bar, for hover / tap
      const hit = s("rect", { x: cx - band / 2, y: m.t, width: band, height: H - m.t - m.b, class: "hit" });
      const show = () => {
        tip.replaceChildren(
          h("div", { class: "tip-title" }, fmtDate(b.date)),
          h("div", {}, h("strong", {}, fmtDelta(b.value)), " ",
            h("span", { class: "muted" }, `· ${b.wins}–${b.games - b.wins} in ${b.games} game${b.games === 1 ? "" : "s"}`)));
        placeTip(tip, cx, W);
      };
      hit.addEventListener("pointerenter", show);
      hit.addEventListener("pointerdown", show);
      hit.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") tip.hidden = true; });
      svg.append(hit);
    });

    // first and last dates under the bars
    const short = (iso) => fmtDate(iso).replace(/^\w+ /, "");
    if (bars.length === 1) svg.append(label(m.l + band / 2, H - 6, short(bars[0].date)));
    else svg.append(label(m.l, H - 6, short(bars[0].date), "start"),
                    label(W - m.r, H - 6, short(bars[bars.length - 1].date), "end"));

    box.replaceChildren(svg, tip);
  });
}
