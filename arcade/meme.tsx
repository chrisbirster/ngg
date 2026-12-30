import { createEffect, createSignal, onCleanup, onSettled, Show } from "solid-js";
import { finishWrites, player } from "./account";
import "./meme.css";

const presets = [
  ["Mom, hang up!", "I’m online!"],
  ["You took me out", "of your Top 8?"],
  ["I paused my game", "for this?"],
  ["New high score", "Get the disposable camera"],
  ["Logged on to do homework", "Made a website for my cat"],
  ["Nine lives", "One dial-up connection"],
  ["Be kind", "Rewind my last move"],
  ["Born to play", "Forced to update"]
];

const size = 1080;
const mid = size / 2;
const typeface = '"Outfit Variable", sans-serif';

// Cache the artwork so editing a caption only redraws the text over a single bitmap.
function poster(image: HTMLImageElement) {
  const base = document.createElement("canvas");
  base.width = base.height = size;
  const ctx = base.getContext("2d")!;
  ctx.fillStyle = "#ff5988";
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "#ffbe27";
  const step = Math.PI / 9;
  for (let i = 0; i < 18; i++) {
    ctx.beginPath();
    ctx.moveTo(mid, mid);
    ctx.arc(mid, mid, size, i * step, (i + 0.5) * step);
    ctx.fill();
  }
  ctx.fillStyle = "#66145040";
  ctx.beginPath();
  for (let y = 0; y <= size; y += 18) {
    for (let x = y % 36 ? 9 : 0; x <= size; x += 18) {
      const radius = Math.hypot(x - mid, y - mid) / 100;
      ctx.moveTo(x + radius, y);
      ctx.arc(x, y, radius, 0, Math.PI * 2);
    }
  }
  ctx.fill();
  const scale = Math.min(1040 / image.naturalWidth, 870 / image.naturalHeight);
  const w = image.naturalWidth * scale;
  const h = image.naturalHeight * scale;
  ctx.drawImage(image, mid - w / 2, mid - h / 2, w, h);
  return base;
}

function caption(ctx: CanvasRenderingContext2D, text: string, y: number) {
  const value = text.trim().replace(/\s+/g, " ").toUpperCase();
  if (!value) return;
  ctx.font = "900 100px " + typeface;
  const width = (s: string) => ctx.measureText(s).width;
  let lines = [value];
  // Balance long captions across two lines, keeping whole words where possible.
  if (width(value) > 1230) {
    const parts = value.includes(" ") ? value.split(" ") : Array.from(value);
    const join = value.includes(" ") ? " " : "";
    let best = Infinity;
    for (let i = 1; i < parts.length; i++) {
      const next = [parts.slice(0, i).join(join), parts.slice(i).join(join)];
      const longest = Math.max(...next.map(width));
      if (longest < best) {
        lines = next;
        best = longest;
      }
    }
  }
  const px = Math.min(lines.length === 1 ? 134 : 78, 98400 / Math.max(...lines.map(width)));
  ctx.font = "900 " + px + "px " + typeface;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = px * 0.19;
  ctx.strokeStyle = "#160c26";
  ctx.fillStyle = "#fff";
  lines.forEach((line, i) => {
    const center = y + (i - (lines.length - 1) / 2) * px;
    ctx.strokeText(line, mid, center + px * 0.06);
    ctx.strokeText(line, mid, center);
    ctx.fillText(line, mid, center);
  });
}

export function MemeLab() {
  const [top, setTop] = createSignal(presets[0][0]);
  const [bottom, setBottom] = createSignal(presets[0][1]);
  const [base, setBase] = createSignal<HTMLCanvasElement | null>(null);
  const [failed, setFailed] = createSignal(false);
  let canvas!: HTMLCanvasElement;
  let current = 0;

  onSettled(() => {
    let active = true;
    const image = new Image();
    image.src = "/bongo.webp";
    Promise.all([image.decode(), document.fonts.load("900 100px " + typeface).catch(() => {})])
      .then(() => {
        if (active) setBase(poster(image));
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    onCleanup(() => {
      active = false;
    });
  });

  createEffect(
    () => ({ art: base(), upper: top(), lower: bottom() }),
    ({ art, upper, lower }) => {
      if (!art) return;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(art, 0, 0);
      caption(ctx, upper, 99);
      caption(ctx, lower, size - 99);
    }
  );

  function shuffle() {
    current = (current + 1 + Math.floor(Math.random() * (presets.length - 1))) % presets.length;
    setTop(presets[current][0]);
    setBottom(presets[current][1]);
  }

  const [transferError, setTransferError] = createSignal("");
  async function openStudio() {
    setTransferError("");
    try {
      if (!player) throw new Error();
      await finishWrites();
      // Keep the handoff local to this tab until the creator explicitly saves a draft.
      sessionStorage.setItem(
        "ngg.studioMeme",
        JSON.stringify({
          player: player.playerId,
          made: Date.now(),
          png: canvas.toDataURL("image/png"),
          title: [top(), bottom()].filter(Boolean).join(" • ").slice(0, 80)
        })
      );
      location.assign("/studio?tab=upload&kind=meme&from=lab");
    } catch {
      setTransferError("Couldn’t carry this meme into Studio. Save the PNG and upload it later.");
    }
  }

  function download() {
    const link = document.createElement("a");
    link.href = canvas.toDataURL("image/png");
    link.download = "Bongo-Meme.png";
    link.click();
  }

  return (
    <div class="meme-lab">
      <Show
        when={!failed()}
        fallback={<div role="alert">Bongo couldn’t load. Reopen Meme Lab to try again.</div>}
      >
        <canvas
          ref={canvas}
          width={size}
          height={size}
          role="img"
          aria-label={`Bongo meme. ${top()} ${bottom()}`}
        />
      </Show>
      <label>
        Top text
        <input
          maxlength={48}
          autocomplete="off"
          value={top()}
          onInput={(e) => setTop(e.currentTarget.value)}
        />
      </label>
      <label>
        Bottom text
        <input
          maxlength={48}
          autocomplete="off"
          value={bottom()}
          onInput={(e) => setBottom(e.currentTarget.value)}
        />
      </label>
      <div class="meme-actions">
        <button type="button" onClick={shuffle}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3q2 0 4-3m4-6q2-3 4-3h3m-3-3 3 3-3 3" />
          </svg>
          Shuffle
        </button>
        <button type="button" disabled={!base()} onClick={download}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />
          </svg>
          Save PNG
        </button>
        <button type="button" disabled={!base()} style={{ "grid-column": "1 / -1" }} onClick={openStudio}>
          Open in Studio →
        </button>
      </div>
      <Show when={transferError()}>
        <p role="alert">{transferError()}</p>
      </Show>
    </div>
  );
}
