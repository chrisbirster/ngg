import "./draw.css";

// Hand-authored paths use a common view box. Each new subpath starts a stroke.
const sketches = [
  [
    "cat|kitty|kitten|tabby|bongo",
    "A fuzzy roommate",
    "M110 95 L108 33 163 63 Q200 52 237 63 L292 33 290 95 C335 215 65 215 110 95Z M144 103 Q154 88 164 103 M236 103 Q246 88 256 103 M190 120 L210 120 200 132Z M200 132 Q187 151 174 133 M200 132 Q213 151 226 133 M134 122 L60 110 M134 135 L60 145 M266 122 L340 110 M266 135 L340 145"
  ],
  [
    "pizza|pizza slice|slice of pizza",
    "Order it by the slice",
    "M95 65 Q200 5 305 65 L200 212 Z M104 84 Q200 34 296 84 M175 96 a14 14 0 1 1 -1 0 M226 81 a14 14 0 1 1 -1 0 M202 133 a12 12 0 1 1 -1 0 M123 81 V114 Q131 130 139 114 V96"
  ],
  [
    "rocket|rocket ship|spaceship|space ship",
    "A one-way trip to orbit",
    "M159 160 Q128 75 200 17 Q272 75 241 160 Z M200 74 a20 20 0 1 1 -1 0 M154 115 L112 154 112 193 160 158 M246 115 L288 154 288 193 240 158 M174 173 L183 205 198 186 212 219 229 173 M77 63 l18 0 m-9 -9 v18 M322 103 h20 m-10 -10 v20"
  ],
  [
    "fish|goldfish",
    "Never leaves the water",
    "M76 121 Q171 13 276 121 Q171 229 76 121Z M276 121 L329 67 329 175Z M120 92 Q154 121 120 150 M106 110 h2 M154 73 L188 36 231 80 M201 116 Q190 125 201 134 M226 116 Q215 125 226 134 M66 73 a8 8 0 1 1 -1 0 M90 33 a11 11 0 1 1 -1 0"
  ],
  [
    "ice cream|ice cream cone|gelato",
    "Summer on a cone",
    "M145 107 L200 220 255 107Z M163 137 L213 107 M181 172 L242 121 M245 129 L201 106 M222 174 L154 120 M138 109 Q115 103 138 84 C111 5 289 5 262 84 Q285 103 262 109 H138 M180 60 L172 70 M211 75 L225 70 M216 45 L208 38"
  ],
  [
    "cactus|cacti",
    "A prickly desert resident",
    "M178 200 V143 H129 Q102 143 102 111 V78 Q122 54 139 78 V105 H178 V48 Q200 14 222 48 V125 H257 V100 Q275 72 292 100 V135 Q292 161 267 161 H222 V200 M126 200 H277 M172 76 l14 9 M216 62 l13 -8 M115 104 l-21 -4 M273 137 l25 6 M190 172 l-16 6"
  ],
  [
    "sun|sunshine",
    "The original light source",
    "M200 59 a60 60 0 1 1 -1 0 M200 18 V40 M200 200 V222 M100 120 H122 M278 120 H300 M129 49 L145 65 M271 49 L255 65 M129 191 L145 175 M271 191 L255 175 M165 102 H187 L183 117 H169Z M213 102 H235 L231 117 H217Z M187 106 H213 M182 137 Q200 157 218 137"
  ],
  [
    "sailboat|ship|boat|sail boat",
    "Powered by wind",
    "M76 150 H324 L279 197 H121Z M183 150 V18 L274 126 H183 M163 55 L87 129 H163 Z M50 209 Q72 186 100 209 T150 209 T200 209 T250 209 T300 209 T350 209 M292 40 q12 -12 24 0 q12 -12 24 0"
  ],
  [
    "house|home",
    "Where the heart is",
    "M113 95 V200 H287 V95 M82 103 L200 17 318 103 Z M241 44 V25 H269 V64 M179 200 V138 H221 V200 M198 172 h2 M127 129 h32 v32 h-32Z M241 129 h32 v32 h-32Z"
  ],
  [
    "gamepad|controller|game controller|joystick",
    "A console accessory",
    "M106 59 Q69 74 59 179 Q64 218 98 199 L150 159 H250 L302 199 Q336 218 341 179 Q331 74 294 59Z M125 83 V98 H109 V114 H125 V129 H140 V114 H156 V98 H140 V83Z M267 95 a10 10 0 1 0 1 0 M298 119 a10 10 0 1 0 1 0 M181 135 H189 M211 135 H219"
  ],
  [
    "cherry|cherries",
    "A pair on one stem",
    "M144 130 a42 42 0 1 1 -1 0 M254 130 a42 42 0 1 1 -1 0 M144 135 Q210 108 215 33 Q270 77 254 136 M215 33 Q146 4 125 63 Q171 81 215 33 M113 162 l14 -14 M226 162 l14 -14"
  ],
  [
    "lightning|lightning bolt|bolt|thunderbolt",
    "Causes thunder",
    "M185 27 H265 L203 89 H260 L129 219 168 128 H120Z M98 37 L122 56 M280 139 L311 161 M86 86 H60 M306 96 H338"
  ],
  [
    "ghost|spirit",
    "A spooky visitor",
    "M112 199 V102 C112 2 288 2 288 102 V199 L258 174 229 199 200 174 171 199 142 174Z M157 87 a11 19 0 1 0 1 0 M243 87 a11 19 0 1 0 1 0 M200 121 a10 16 0 1 1 -1 0"
  ],
  [
    "mushroom|toadstool",
    "A little fungi",
    "M167 136 Q118 143 97 121 Q119 33 200 33 Q281 33 303 121 Q282 143 233 136 Q281 216 200 211 Q119 216 167 136Z M167 136 Q200 129 233 136 M207 52 a23 23 0 1 1 -1 0 M148 87 a14 14 0 1 1 -1 0 M259 87 a14 14 0 1 1 -1 0"
  ],
  [
    "beach umbrella|umbrella|parasol",
    "Shade at the beach",
    "M60 130 Q200 -46 340 130 Q305 98 270 130 Q235 98 200 130 Q165 98 130 130 Q95 98 60 130 M200 130 V199 Q228 229 248 193 M200 42 Q147 52 130 130 M200 42 Q253 52 270 130 M200 42 V23"
  ],
  [
    "watermelon|melon",
    "Summer fruit",
    "M83 63 H317 C316 251 84 251 83 63Z M100 65 C108 230 292 230 300 65 M139 94 l7 12 M174 114 l4 14 M200 84 v13 M232 102 l-6 15 M259 92 l-6 12 M200 145 v9"
  ],
  [
    "butterfly",
    "A great transformation",
    "M200 80 Q170 126 200 186 Q230 126 200 80 M187 113 C83 -29 49 122 130 130 C53 191 167 249 193 155 M213 113 C317 -29 351 122 270 130 C347 191 233 249 207 155 M200 80 Q195 47 166 41 M200 80 Q205 47 234 41"
  ],
  [
    "trophy|cup",
    "A prize for first place",
    "M125 39 H275 Q276 142 200 155 Q124 142 125 39 M125 57 H73 Q73 120 150 128 M275 57 H327 Q327 120 250 128 M200 155 V184 M163 184 H237 L258 208 H142Z M190 80 L202 69 V115 M187 115 H216"
  ],
  [
    "camera|photo camera",
    "Before phones took pictures",
    "M73 74 H146 L156 48 H244 L254 74 H327 V190 H73Z M200 88 a43 43 0 1 1 -1 0 M200 105 a26 26 0 1 1 -1 0 M91 91 H126 V111 H91Z M298 95 h4"
  ],
  [
    "skateboard|skate board",
    "Four little wheels",
    "M46 104 Q69 128 100 128 H300 Q331 128 354 104 L360 118 Q329 148 295 148 H105 Q71 148 40 118Z M117 150 a18 18 0 1 1 -1 0 M283 150 a18 18 0 1 1 -1 0 M96 63 L116 87 M290 52 L266 87 M192 31 V64"
  ]
];
const palette = ["#362050", "#f02d7f", "#076ed2", "#008c80", "#f38e1e"];
const names = ["Indigo", "Pink", "Blue", "Teal", "Orange"];
type Stroke = { ink: number; xy: number[] };
type Phase = "guess" | "ready" | "sketch" | "handoff" | "won" | "skip";
type Round = {
  v: 1;
  id: "draw";
  card: number;
  local: boolean;
  phase: Phase;
  elapsed: number;
  guesses: number;
  hint: boolean;
  strokes: Stroke[];
  score: number;
  played: number;
  wins: number;
};
const maxPoints = 3400;
const points = (s: Round) => s.strokes.reduce((n, line) => n + line.xy.length, 0);
const seconds = 14;
function start(local = false, previous?: Round): Round {
  const n = sketches.length;
  const card = previous
    ? (previous.card + 1 + Math.floor(Math.random() * (n - 1))) % n
    : Math.floor(Math.random() * n);
  return {
    v: 1,
    id: "draw",
    card,
    local,
    phase: local ? "ready" : "guess",
    elapsed: 0,
    guesses: 0,
    hint: false,
    strokes: [],
    score: previous?.score ?? 0,
    played: previous?.played ?? 0,
    wins: previous?.wins ?? 0
  };
}
function load(saved: unknown) {
  const s = saved as Round;
  const bounded = (v: number, max: number) => Number.isInteger(v) && v >= 0 && v <= max;
  if (
    s?.v !== 1 ||
    s.id !== "draw" ||
    !bounded(s.card, sketches.length - 1) ||
    !bounded(s.elapsed, seconds) ||
    !bounded(s.guesses, 3) ||
    !bounded(s.score, 1e9) ||
    !bounded(s.played, 1e7) ||
    !bounded(s.wins, s.played) ||
    typeof s.local !== "boolean" ||
    typeof s.hint !== "boolean" ||
    !["guess", "ready", "sketch", "handoff", "won", "skip"].includes(s.phase) ||
    !Array.isArray(s.strokes) ||
    s.strokes.length > 90 ||
    !s.strokes.every(
      (l) =>
        l &&
        bounded(l.ink, 4) &&
        Array.isArray(l.xy) &&
        l.xy.length <= maxPoints &&
        l.xy.every((p) => bounded(p, 96640))
    ) ||
    points(s) > maxPoints
  )
    return start();
  const { card, local, phase, elapsed, guesses, hint, strokes, score, played, wins } = s;
  // A restored private prompt is always covered before the device changes hands.
  return {
    v: 1,
    id: "draw",
    card,
    local,
    phase: phase === "sketch" ? "ready" : phase,
    elapsed,
    guesses,
    hint,
    strokes: strokes.map(({ ink, xy }) => ({ ink, xy: xy.slice() })),
    score,
    played,
    wins
  } satisfies Round;
}

function el<T extends keyof HTMLElementTagNameMap>(tag: T, cls: string, label = "") {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = label;
  return node;
}
function button(label: string, action: () => void, cls = "") {
  const b = el("button", cls, label);
  b.type = "button";
  b.onclick = action;
  return b;
}
function point(v: number) {
  return (v % 401) + " " + Math.floor(v / 401);
}

export function draw(host: HTMLElement, saved: unknown, save: (state: unknown) => void): () => void {
  let state: Round = load(saved);
  let raf = 0,
    ink = 0;
  const root = el("div", "ng-draw");
  host.replaceChildren(root);
  const persist = () => save(structuredClone(state));
  function setPhase(phase: Phase) {
    state.phase = phase;
    persist();
    render();
  }
  function next(local: boolean) {
    state = start(local, state);
    persist();
    render();
  }
  function finish(correct: boolean) {
    state.played++;
    if (correct) {
      state.wins++;
      state.score += Math.max(
        1,
        10 - state.guesses * 2 - Number(state.hint) * 2 - Math.floor(state.elapsed / 4)
      );
    }
    setPhase(correct ? "won" : "skip");
  }
  function render() {
    cancelAnimationFrame(raf);
    const { local, phase, card } = state;
    const reveal = phase === "won" || phase === "skip";
    const [words, clue, paths] = sketches[card];
    const answer = words.split("|")[0];
    const meta = el("div", "dr-meta");
    meta.append(
      el("span", "", state.score + " pts · " + state.wins + "/" + state.played + " solved"),
      button(local ? "Bot artist" : "Pass & play", () => next(!local), "dr-swap")
    );
    const title = el("div", "dr-title");
    title.setAttribute("role", "status");
    root.replaceChildren(meta, title);
    if (phase === "ready" || phase === "handoff") {
      const artist = phase === "ready";
      title.textContent = artist ? "Artist, take the device" : "Pass it to the guesser";
      root.append(
        el(
          "div",
          "dr-mask",
          artist
            ? "Keep the next prompt secret. Draw the word, then let your friend guess it."
            : "Your friend has finished drawing. You have three guesses."
        ),
        button(artist ? "Reveal my word" : "Start guessing", () => setPhase(artist ? "sketch" : "guess"))
      );
      return;
    }
    title.textContent = reveal
      ? (phase === "won" ? "Nailed it! " : "It was… ") + answer
      : phase === "sketch"
        ? "Draw a " + answer
        : local
          ? "Guess your friend’s sketch"
          : "What’s Nova drawing?";
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 400 240");
    svg.setAttribute("aria-label", phase === "sketch" ? "Drawing surface" : "Mystery sketch");
    root.append(svg);
    function line(d: string, color: number) {
      const path = document.createElementNS(svg.namespaceURI, "path") as SVGPathElement;
      path.setAttribute("d", d);
      path.setAttribute("stroke", palette[color]);
      svg.append(path);
      return path;
    }
    for (const stroke of state.strokes) {
      if (!stroke.xy.length) continue;
      line("M" + stroke.xy.map(point).join(" L") + " l0.1 0", stroke.ink);
    }
    if (!local) {
      const lines = paths.split(" M").map((d, i) => line((i ? "M" : "") + d, i < 2 ? 0 : 1 + (i % 4)));
      if (
        !reveal &&
        state.elapsed < seconds &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        const from = performance.now() - state.elapsed * 1000;
        for (const path of lines) {
          path.setAttribute("pathLength", "1");
          path.style.strokeDasharray = "1";
        }
        const tick = (now: number) => {
          const t = Math.min(seconds, (now - from) / 1000);
          lines.forEach(
            (path, i) =>
              (path.style.strokeDashoffset = String(
                Math.min(1, Math.max(0, 1 + i - (t * lines.length) / seconds))
              ))
          );
          if (Math.floor(t) !== state.elapsed) {
            state.elapsed = Math.floor(t);
            if (state.elapsed % 4 === 0 || state.elapsed === seconds) persist();
          }
          if (t < seconds) raf = requestAnimationFrame(tick);
        };
        tick(performance.now());
      }
    }
    if (reveal) {
      root.append(button(local ? "Swap roles" : "Next sketch", () => next(local)));
      return;
    }
    const tools = el("div", "dr-tools");
    const feedback = el("div", "dr-feedback");
    feedback.setAttribute("role", "status");
    if (phase === "sketch") {
      svg.classList.add("dr-active");
      const done = button("Done · Pass it", () => setPhase("handoff"));
      const undo = button(
        "Undo",
        () => {
          state.strokes.pop();
          persist();
          render();
        },
        "dr-soft"
      );
      const clear = button(
        "Clear",
        () => {
          state.strokes = [];
          persist();
          render();
        },
        "dr-soft"
      );
      const refresh = () => {
        done.disabled = undo.disabled = clear.disabled = !state.strokes.length;
        feedback.textContent =
          points(state) >= maxPoints || state.strokes.length >= 90
            ? "Canvas full. Undo a stroke or pass the device."
            : "Draw with a finger or mouse. No letters!";
      };
      let stroke: Stroke | undefined,
        path: SVGPathElement | undefined,
        pointer = -1;
      let d = "";
      function paint(event: PointerEvent) {
        if (!stroke || !path || pointer !== event.pointerId || points(state) >= maxPoints) return;
        const box = svg.getBoundingClientRect();
        const x = Math.max(0, Math.min(400, Math.round(((event.clientX - box.left) * 400) / box.width)));
        const y = Math.max(0, Math.min(240, Math.round(((event.clientY - box.top) * 240) / box.height)));
        const xy = x + y * 401;
        if (stroke.xy[stroke.xy.length - 1] === xy) return;
        stroke.xy.push(xy);
        d += (d ? "L" : "M") + point(xy);
        path.setAttribute("d", d + "l0.1 0");
      }
      svg.onpointerdown = (event) => {
        if (event.button !== 0 || stroke || points(state) >= maxPoints || state.strokes.length >= 90) return;
        pointer = event.pointerId;
        svg.setPointerCapture(pointer);
        stroke = { ink, xy: [] };
        state.strokes.push(stroke);
        path = line("", ink);
        d = "";
        paint(event);
      };
      svg.onpointermove = paint;
      svg.onlostpointercapture = (event) => {
        if (event.pointerId !== pointer || !stroke) return;
        stroke = undefined;
        path = undefined;
        refresh();
        persist();
      };
      palette.forEach((color, i) => {
        const swatch = button(
          "",
          () => {
            ink = i;
            for (const item of tools.querySelectorAll("button"))
              item.setAttribute("aria-pressed", String(item === swatch));
          },
          "dr-swatch"
        );
        swatch.style.background = color;
        swatch.setAttribute("aria-label", names[i]);
        swatch.setAttribute("aria-pressed", String(i === ink));
        tools.append(swatch);
      });
      const edit = el("div", "dr-tools");
      edit.append(undo, clear, done);
      refresh();
      root.append(tools, edit, feedback);
      return;
    }
    const form = el("form", "dr-tools");
    const input = el("input", "");
    input.placeholder = "Your guess";
    input.maxLength = 40;
    input.autocomplete = "off";
    input.setAttribute("aria-label", "Your guess");
    const submit = el("button", "", "Guess");
    submit.type = "submit";
    const hint = button(
      "Hint · −2",
      () => {
        state.hint = true;
        persist();
        refreshHint();
      },
      "dr-soft"
    );
    const refreshHint = () => {
      hint.disabled = state.hint;
      feedback.textContent =
        (state.guesses ? "Try again · " : "") +
        (3 - state.guesses) +
        " guesses left" +
        (state.hint ? " · " + clue : "");
    };
    const normalize = (text: string) =>
      text
        .toLowerCase()
        .trim()
        .replace(/^(a|an|the) +/, "")
        .replace(/[^a-z]/g, "");
    form.onsubmit = (e) => {
      e.preventDefault();
      const guess = normalize(input.value);
      if (!guess) return;
      if (words.split("|").some((w) => normalize(w) === guess)) {
        finish(true);
        return;
      }
      state.guesses++;
      if (state.guesses >= 3) {
        finish(false);
        return;
      }
      persist();
      refreshHint();
      input.value = "";
      input.focus();
    };
    refreshHint();
    form.append(input, submit);
    tools.append(
      hint,
      button("Give up", () => finish(false), "dr-soft")
    );
    root.append(form, feedback, tools);
  }
  render();
  return () => {
    cancelAnimationFrame(raf);
    root.remove();
  };
}
