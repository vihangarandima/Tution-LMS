// Draws the road, the gates and the tuk-tuk. No game rules here.
export type Item = { d: number; lane: number; kind: "ballot" | "hole" };
export type Scene = { x: number; lane: number; gate: number; items: Item[]; scroll: number; bump: number; progress: number };

export const LANE_COLORS = ["#0b5552", "#6b2fa0", "#b3471d"];
export const GATE_START = 300;
const NEAR = 12;

type C = CanvasRenderingContext2D;
const poly = (c: C, fill: string, ...p: number[]) => {
  c.fillStyle = fill; c.beginPath(); c.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.closePath(); c.fill();
};
const box = (c: C, fill: string, x: number, y: number, w: number, h: number, r = 0) => { c.fillStyle = fill; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
const disc = (c: C, fill: string, x: number, y: number, rx: number, ry = rx) => { c.fillStyle = fill; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill(); };

export function draw(c: C, w: number, h: number, s: Scene) {
  const horizon = h * 0.36, base = h * 0.88, half = Math.min(w * 0.46, h * 0.95), cx = w / 2;
  /** Where something d metres ahead appears, and how big. */
  const at = (d: number) => { const k = NEAR / (NEAR + d); return { k, y: horizon + (base - horizon) * k }; };
  const laneX = (lane: number, k: number) => cx + (lane - 1) * half * 0.66 * k;
  const unit = half / 330; // sizes below are for a road half 330 wide

  const sky = c.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, "#5fb4c4"); sky.addColorStop(1, "#ffe3a1");
  c.fillStyle = sky; c.fillRect(0, 0, w, horizon + 1);
  disc(c, "#fff3cf", w * 0.8, horizon * 0.42, 20 * unit + 10);
  // Hills
  for (const [x, r, f] of [[0.08, 0.2, "#6fa79a"], [0.93, 0.24, "#6fa79a"], [0.26, 0.13, "#558f82"], [0.76, 0.12, "#558f82"]] as const) disc(c, f, w * x, horizon + 4, w * r, horizon * 0.34);
  parliament(c, cx, horizon, (0.42 + 0.58 * s.progress) * Math.min(1.1, w / 620));

  c.fillStyle = "#4f9a62"; c.fillRect(0, horizon, w, h - horizon);
  const far = at(4000), low = { k: (h - horizon) / (base - horizon), y: h };
  poly(c, "#d9b98a", cx - half * 1.14 * far.k, far.y, cx + half * 1.14 * far.k, far.y, cx + half * 1.14 * low.k, low.y, cx - half * 1.14 * low.k, low.y);
  poly(c, "#474f54", cx - half * far.k, far.y, cx + half * far.k, far.y, cx + half * low.k, low.y, cx - half * low.k, low.y);
  for (let d = 200 - (s.scroll % 10); d > -4; d -= 10) for (const side of [-1, 1]) {
    const a = at(d + 4), b = at(Math.max(d, -4)), x = side * half * 0.33;
    poly(c, "#f4f1e6", cx + x * a.k - 4 * unit * a.k, a.y, cx + x * a.k + 4 * unit * a.k, a.y, cx + x * b.k + 4 * unit * b.k, b.y, cx + x * b.k - 4 * unit * b.k, b.y);
  }

  // Far things first, so near ones cover them
  const things: [number, () => void][] = [];
  for (let d = 190 - (s.scroll % 24); d > -3; d -= 24) things.push([d, () => { const p = at(d); for (const side of [-1, 1]) palm(c, cx + side * half * 1.38 * p.k, p.y, p.k * unit, side); }]);
  for (const i of s.items) things.push([i.d, () => { const p = at(i.d); (i.kind === "ballot" ? ballot : hole)(c, laneX(i.lane, p.k), p.y, p.k * unit); }]);
  if (s.gate > -4) things.push([s.gate, () => { const p = at(s.gate); for (const lane of [0, 1, 2]) gate(c, laneX(lane, p.k), p.y, p.k * unit, lane, s.lane === lane); }]);
  things.sort((a, b) => b[0] - a[0]).forEach(([, f]) => f());

  tuktuk(c, laneX(s.x, 1) + Math.sin(s.bump * 40) * s.bump * 14, base + 6, unit, (s.lane - s.x) * 0.12, s.scroll);
}

/** The Parliament at Kotte: stacked copper roofs over a white colonnade. */
function parliament(c: C, x: number, y: number, k: number) {
  c.save(); c.translate(x, y); c.scale(k, k);
  for (const [dx, m] of [[-92, 0.62], [92, 0.62], [0, 1]]) {
    c.save(); c.translate(dx, 0); c.scale(m, m);
    box(c, "#f7f1e2", -58, -30, 116, 32);
    c.fillStyle = "#9a8f79"; for (let i = -50; i <= 44; i += 13) c.fillRect(i, -25, 5, 27);
    poly(c, "#8a4b2a", -74, -28, -46, -48, 46, -48, 74, -28);
    box(c, "#f7f1e2", -36, -56, 72, 9);
    poly(c, "#a35a33", -52, -55, -22, -78, 22, -78, 52, -55);
    poly(c, "#ffbf2e", -3, -78, 3, -78, 0, -92);
    c.restore();
  }
  c.restore();
}

function palm(c: C, x: number, y: number, k: number, side: number) {
  c.save(); c.translate(x, y); c.scale(k * side, k);
  c.strokeStyle = "#7a5a3a"; c.lineWidth = 17; c.lineCap = "round";
  c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(12, -130, -22, -250); c.stroke();
  c.strokeStyle = "#1f6b43"; c.lineWidth = 15;
  for (const [a, b, e, f] of [[-70, -300, -130, -215], [-60, -330, -112, -300], [0, -345, 62, -312], [30, -320, 92, -225], [-30, -290, -62, -185], [10, -290, 34, -188]]) { c.beginPath(); c.moveTo(-22, -250); c.quadraticCurveTo(a, b, e, f); c.stroke(); }
  disc(c, "#c98a2b", -30, -240, 11); disc(c, "#c98a2b", -10, -236, 11);
  c.restore();
}

function gate(c: C, x: number, y: number, k: number, lane: number, on: boolean) {
  c.save(); c.translate(x, y); c.scale(k, k);
  if (on) { c.globalAlpha = 0.45; box(c, "#ffbf2e", -96, -200, 192, 206, 16); c.globalAlpha = 1; }
  box(c, "#f7f1e2", -96, -210, 16, 212, 4); box(c, "#f7f1e2", 80, -210, 16, 212, 4);
  box(c, LANE_COLORS[lane], -104, -270, 208, 98, 14);
  c.strokeStyle = on ? "#ffbf2e" : "#fff"; c.lineWidth = 7; c.stroke();
  c.fillStyle = "#fff"; c.font = "800 80px system-ui,sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("ABC"[lane], 0, -218);
  c.restore();
}

function ballot(c: C, x: number, y: number, k: number) {
  c.save(); c.translate(x, y); c.scale(k, k);
  c.globalAlpha = 0.25; disc(c, "#000", 0, 0, 38, 9); c.globalAlpha = 1;
  c.translate(0, -58); c.rotate(-0.12);
  box(c, "#fff", -30, -40, 60, 78, 6); c.strokeStyle = "#ffbf2e"; c.lineWidth = 6; c.stroke();
  c.strokeStyle = "#6b2fa0"; c.lineWidth = 8; c.lineCap = "round"; c.beginPath(); c.moveTo(-13, -14); c.lineTo(13, 14); c.moveTo(13, -14); c.lineTo(-13, 14); c.stroke(); // a vote is marked with a cross
  c.restore();
}

function hole(c: C, x: number, y: number, k: number) {
  disc(c, "#2a2f32", x, y, 66 * k, 19 * k); disc(c, "#15181a", x, y + 3 * k, 50 * k, 12 * k);
}

function tuktuk(c: C, x: number, y: number, k: number, lean: number, scroll: number) {
  c.save(); c.translate(x, y + Math.sin(scroll * 0.9) * 1.2); c.scale(k * 0.82, k * 0.82);
  c.globalAlpha = 0.3; disc(c, "#000", 0, 2, 88, 15); c.globalAlpha = 1;
  c.rotate(lean);
  box(c, "#1c1f21", -76, -36, 24, 38, 7); box(c, "#1c1f21", 52, -36, 24, 38, 7);
  box(c, "#c4231c", -74, -98, 148, 74, 16);
  box(c, "#2b3033", -67, -178, 134, 92, 22);
  box(c, "#bfe3e6", -46, -160, 92, 46, 10);
  disc(c, "#5b3a26", 0, -132, 14); box(c, "#0b5552", -21, -122, 42, 9, 4); // the driver
  box(c, "#ffbf2e", -50, -76, 100, 30, 5);
  c.fillStyle = "#12302f"; c.font = "800 21px system-ui,sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("SMART", 0, -60);
  disc(c, "#ffd9a0", -61, -61, 7); disc(c, "#ffd9a0", 61, -61, 7);
  c.restore();
}
