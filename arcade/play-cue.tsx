import { For, Show, createSignal, onCleanup, onSettled } from "solid-js";
import { geometry, cueIndex, targetLabel, shoot, step, type Round } from "./action/cue";
import type { Panel } from "../shared/play";

function fill(r: Round, n: number) {
  if (r.mode === "carrom") return n === 0 ? "#45fdff" : n === 9 ? "#ff4f8f" : n % 2 ? "#fff5d8" : "#171133";
  if (r.mode === "snooker")
    return ["#fff", "", "#ffd83b", "#45d07c", "#a16d45", "#6baeff", "#ff9dc5", "#1d1124"][n] || "#fa3044";
  if (r.mode === "golf") return n ? "#fd66bb" : "#68fefe";
  return ["#fffdf8", "#ffdf58", "#4075f3", "#ff3149", "#b461f9", "#ff8622", "#18c484", "#930e22", "#12082a"][
    n > 8 ? n - 8 : n
  ];
}
export function CueTable(props: { panel: Panel; available: boolean; send: (move: string) => void }) {
  const current = props.panel.table!,
    layout = geometry(current),
    cue = current.balls[cueIndex(current)];
  const [angle, turn] = createSignal(current.mode === "carrom" ? (current.turn ? 900 : 2700) : 0),
    [power, change] = createSignal(75);
  const [paused, animating] = createSignal(false);
  const [balls, show] = createSignal(current.balls);
  const radians = () => (angle() * Math.PI) / 1800;
  const numbering = ["eight", "nine", "ten"].includes(current.mode);
  let timer = 0;
  // Replay the same shot locally for all seats. Only the DO's settled position becomes playable.
  onSettled(() => {
    const replay = props.panel.replay;
    if (
      !replay ||
      matchMedia("(prefers-reduced-motion: reduce)").matches ||
      replay.rack.hole !== current.hole
    )
      return;
    const r = structuredClone(replay.rack),
      shot = shoot(r, replay);
    animating(true);
    function tick() {
      for (let i = 0; i < 4; i++) {
        if (step(r, shot, layout)) {
          animating(false);
          show(current.balls);
          return;
        }
      }
      show(r.balls.map((b) => ({ ...b })));
      timer = requestAnimationFrame(tick);
    }
    tick();
  });
  onCleanup(() => cancelAnimationFrame(timer));
  function aim(e: PointerEvent) {
    if (paused() || !props.available) return;
    const box = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    const x = ((e.clientX - box.left) * layout.w) / box.width,
      y = ((e.clientY - box.top) * layout.h) / box.height;
    turn((Math.round((Math.atan2(y - cue.y, x - cue.x) * 1800) / Math.PI) + 3600) % 3600);
  }
  return (
    <div class="duo-cue">
      <div class="duo-prompt">
        Aqua {current.points[0]} · Pink {current.points[1]} ·{" "}
        {current.result ? "Final" : targetLabel(current)}
      </div>
      <svg
        viewBox={"0 0 " + layout.w + " " + layout.h}
        aria-label="Match table"
        onPointerDown={aim}
        onPointerMove={(e) => {
          if (e.buttons) aim(e);
        }}
      >
        <For each={layout.walls}>
          {(wall) => (
            <rect
              {...wall}
              width={wall.w}
              height={wall.h}
              rx={6}
              fill="#654780"
              stroke="#281842"
              stroke-width="6"
            />
          )}
        </For>
        <For each={layout.pockets}>
          {(hole) => (
            <circle
              cx={hole.x}
              cy={hole.y}
              r={layout.radius}
              fill="#0d0a21"
              stroke="#7fd9ab"
              stroke-width="2"
            />
          )}
        </For>
        <For each={balls().filter((b) => !b.out)}>
          {(b) => (
            <g transform={"translate(" + b.x + " " + b.y + ")"}>
              <circle
                r={layout.r}
                fill={fill(current, b.id)}
                stroke={b.id > 8 && numbering ? "white" : "#190d3333"}
                stroke-width={b.id > 8 && numbering ? 5 : 2}
              />
              <Show when={numbering && b.id > 0}>
                <circle r={layout.r * 0.64} fill="#fffdfa" />
                <text x={0} y={4} fill="#191033" text-anchor="middle" font-size="12" font-weight="900">
                  {b.id}
                </text>
              </Show>
              <circle cx={-5} cy={-5} r="3" fill="#ffffff6e" />
            </g>
          )}
        </For>
        <Show when={!paused() && props.available}>
          <line
            x1={cue.x}
            y1={cue.y}
            x2={cue.x + 700 * Math.cos(radians())}
            y2={cue.y + 700 * Math.sin(radians())}
            stroke="#fffac6"
            stroke-width="2.5"
            stroke-dasharray="7 5"
          />
          <circle cx={cue.x} cy={cue.y} r={layout.r + 4} fill="none" stroke="#fff84b" stroke-width="2" />
        </Show>
      </svg>
      <Show when={props.available && !paused()}>
        <div class="duo-prompt">Tap the table to aim. Use the sliders to fine-tune.</div>
        <label>
          Aim{" "}
          <input
            type="range"
            min={0}
            max={3599}
            value={angle()}
            onInput={(e) => turn(+e.currentTarget.value)}
          />
          {(angle() / 10).toFixed(1)}°
        </label>
        <label>
          Power{" "}
          <input
            type="range"
            min={1}
            max={100}
            value={power()}
            onInput={(e) => change(+e.currentTarget.value)}
          />
          {power()}%
        </label>
        <button class="duo-hot" onClick={() => props.send("shot-" + angle() + "-" + power())}>
          {current.mode === "golf" ? "Putt" : "Shoot"}
        </button>
      </Show>
    </div>
  );
}
