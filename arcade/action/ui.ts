export type Pen = CanvasRenderingContext2D;
export type Progress = { v: 1; mode: string; best: number; wins: number; played: number };
export function previous(id: string, saved: unknown): Progress {
  const state = saved as Partial<Progress> | null;
  const count = (n?: number) => (n !== undefined && Number.isInteger(n) && n >= 0 && n < 1e8 ? n : 0);
  if (state?.mode === id && state.v === 1)
    return { v: 1, mode: id, best: count(state.best), wins: count(state.wins), played: count(state.played) };
  return { v: 1, mode: id, best: 0, wins: 0, played: 0 };
}

export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  parent: HTMLElement,
  cls = "",
  text = ""
) {
  const node = document.createElement(tag);
  if (cls) node.className = "ngga-" + cls;
  if (text) node.textContent = text;
  parent.append(node);
  return node;
}
export function button(parent: HTMLElement, text: string, run: () => void, accent = false) {
  const node = element("button", parent, accent ? "bright" : "key", text);
  node.type = "button";
  node.onclick = run;
  return node;
}
export function frame(host: HTMLElement, w: number, h: number, label: string) {
  const root = element("div", host, "panel");
  const events = new AbortController();
  const opts = { signal: events.signal };
  const head = element("div", root, "head");
  const user = element("span", head),
    info = element("span", head),
    rival = element("span", head);
  const board = element("canvas", root, "field");
  board.width = w * 2;
  board.height = h * 2;
  board.setAttribute("aria-label", label);
  board.style.maxWidth = "min(" + w * 1.24 + "px, " + Math.floor((w / h) * 51) + "svh)";
  const pen = board.getContext("2d")!;
  pen.scale(2, 2);
  const status = element("div", root, "state");
  status.setAttribute("role", "status");
  const pad = element("div", root, "pad");
  const help = element("div", root, "hint");
  function point(e: PointerEvent) {
    const box = board.getBoundingClientRect();
    return { x: ((e.clientX - box.left) * w) / box.width, y: ((e.clientY - box.top) * h) / box.height };
  }
  let frame = 0,
    disposed = false;
  function loop(tick: (t: number) => void) {
    function next(now: number) {
      if (disposed) return;
      tick(now);
      frame = requestAnimationFrame(next);
    }
    frame = requestAnimationFrame(next);
  }
  function cleanup() {
    disposed = true;
    cancelAnimationFrame(frame);
    events.abort();
    root.remove();
  }
  return { root, user, rival, info, board, pen, status, pad, help, point, opts, loop, cleanup };
}

export function circle(p: Pen, x: number, y: number, r: number, fill: string) {
  p.fillStyle = fill;
  p.beginPath();
  p.arc(x, y, r, 0, Math.PI * 2);
  p.fill();
}
export function rect(p: Pen, x: number, y: number, w: number, h: number, r: number, fill: string) {
  p.beginPath();
  p.roundRect(x, y, w, h, r);
  p.fillStyle = fill;
  p.fill();
}
export function line(p: Pen, x1: number, y1: number, x2: number, y2: number, color: string, width = 2) {
  p.beginPath();
  p.moveTo(x1, y1);
  p.lineTo(x2, y2);
  p.lineWidth = width;
  p.strokeStyle = color;
  p.stroke();
}
export function text(p: Pen, t: string, x: number, y: number, size: number, fill = "#fff") {
  p.fillStyle = fill;
  p.font = "850 " + size + 'px "Outfit Variable",sans-serif';
  p.textAlign = "center";
  p.textBaseline = "middle";
  p.fillText(t, x, y);
}
export function banner(p: Pen, w: number, h: number, title: string, extra: string, color = "#fff16c") {
  rect(p, 0, 0, w, h, 0, "#110530bb");
  p.textAlign = "center";
  p.textBaseline = "middle";
  p.font = "400 " + Math.round(Math.min(w * 0.104, h * 0.18)) + "px Bangers,sans-serif";
  p.fillStyle = "#fc4e96";
  p.fillText(title, w / 2, h * 0.428);
  p.fillStyle = color;
  p.fillText(title, w / 2, h * 0.415);
  text(p, extra, w / 2, h * 0.62, Math.min(w * 0.046, h * 0.07));
}
