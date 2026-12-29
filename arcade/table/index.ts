import { begin, restore } from "./engine.ts";
import { starts } from "./list.ts";
import "./table.css";

function el(tag: string, cls: string, label = "") {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = label;
  return node;
}
const seed = () => crypto.getRandomValues(new Uint32Array(1))[0];

export function mount(
  host: HTMLElement,
  id: string,
  saved: unknown,
  save: (state: unknown) => void
): () => void {
  if (!Object.hasOwn(starts, id)) throw new Error("Unknown table");
  const start = starts[id];
  let { game, save: data } = restore(start, id, saved, seed());
  const table = el("div", "ng-table");
  host.replaceChildren(table);
  const header = el("div", "tb-top");
  const summary = el("b", "");
  const help = document.createElement("details");
  help.append(el("summary", "", "How to play"), el("div", "tb-rules", game.tips));
  const reset = el("button", "tb-reset", "Restart");
  const panel = el("div", "tb-panel");
  header.append(summary, reset);
  table.append(header, help, panel);
  function restart() {
    data = begin(id, seed(), data.played, data.wins);
    game = start(data.seed);
    persist();
    render();
  }
  function persist() {
    save({ ...data, moves: data.moves.slice() });
  }
  reset.onclick = restart;
  function render() {
    const { rows, status, meters } = game.frame();
    const { outcome, note } = game.round;
    const expired = data.moves.length >= 1200;
    const finished = !!outcome || expired;
    summary.textContent = data.wins + " wins · " + data.played + " finished";
    reset.textContent = finished ? "Play again" : "Restart";
    const score = el("div", "tb-score");
    for (const m of meters) score.append(el("span", "", m));
    const label =
      outcome === "win"
        ? "You win!"
        : outcome === "draw"
          ? "Draw"
          : outcome === "loss"
            ? "Bot victory"
            : expired
              ? "Move limit reached"
              : status;
    const head = el("div", "tb-turn", label);
    head.setAttribute("role", "status");
    panel.replaceChildren(score, head);
    if (note) panel.append(el("div", "tb-note", note));
    let action = 0;
    for (const group of rows) {
      if (group.title) panel.append(el("div", "tb-label", group.title));
      const grid = el("div", "tb-row " + (group.style ?? ""));
      if (group.columns) grid.style.gridTemplateColumns = "repeat(" + group.columns + ",minmax(0,1fr))";
      for (const t of group.tiles) {
        const run = t.run;
        const node = el(run && !finished ? "button" : "span", "tb-item " + (t.style ?? ""), t.label);
        if (t.aria) node.setAttribute("aria-label", t.aria);
        if (run && !finished) {
          const index = action++;
          node.onclick = () => {
            if (!panel.contains(node)) return;
            data.moves.push(index);
            run();
            if (game.round.outcome) {
              data.played++;
              if (game.round.outcome === "win") data.wins++;
            }
            data.score = game.round.score;
            persist();
            render();
            if (game.round.outcome) reset.focus();
          };
        }
        grid.append(node);
      }
      panel.append(grid);
    }
  }
  render();
  return () => table.remove();
}
