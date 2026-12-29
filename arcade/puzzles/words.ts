import bank from "../../.build/ngg-words.txt?raw";
import { fits, grade, letters, seq, shuffle, validIndex, words } from "./logic";
import { button, el, entry, frame, integer, object, type Save } from "./ui";
const dictionary = new Set([...bank.split(" "), ...words, ...letters]);

export function word(host: HTMLElement, saved: unknown, save: Save) {
  const s = object(saved);
  const answer = typeof s.answer === "string" && words.includes(s.answer) ? s.answer : shuffle(words)[0];
  const attempts: string[] = Array.isArray(s.attempts)
    ? s.attempts.filter((s) => typeof s === "string" && s.length === 5 && dictionary.has(s)).slice(0, 6)
    : [];
  const { body, info } = frame(
    host,
    "Guess the five-letter word. Teal is in place, gold is in the wrong spot, purple is absent.",
    () => word(host, null, save)
  );
  const grid = el("div", "", "q-word"),
    used = el("div", "", "q-keys");
  body.append(grid, used);
  const input = entry(body, "Five-letter word", 5, (guess) => {
    if (attempts.length === 6 || attempts.includes(answer)) return;
    if (guess.length !== 5 || !dictionary.has(guess)) {
      info.textContent = "Enter a real five-letter word";
      return;
    }
    if (attempts.includes(guess)) {
      info.textContent = "Already tried that one";
      return;
    }
    attempts.push(guess);
    paint();
  });
  function paint() {
    const done = attempts.includes(answer) || attempts.length === 6;
    info.textContent = attempts.includes(answer)
      ? "Solved in " + attempts.length + "!"
      : done
        ? "It was " + answer
        : "Guess " + (attempts.length + 1) + " / 6";
    grid.replaceChildren();
    used.replaceChildren();
    const keys: Record<string, string> = {};
    for (const i of seq(6)) {
      const guess = attempts[i] || "     ";
      const result = grade(guess, answer);
      [...guess].forEach((letter, k) => {
        const grade = result[k];
        const tile = el("span", letter, letter === " " ? "" : grade);
        if (letter !== " ") {
          tile.setAttribute(
            "aria-label",
            letter + " " + { near: "wrong position", hit: "correct", miss: "missing" }[grade]
          );
          if (!keys[letter] || keys[letter] === "miss" || grade === "hit") keys[letter] = grade;
        }
        grid.append(tile);
      });
    }
    for (const key of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") used.append(el("span", key, keys[key] || ""));
    input.form!.hidden = done;
    save({ answer, attempts });
  }
  paint();
}

export function pop(host: HTMLElement, saved: unknown, save: Save) {
  const s = object(saved);
  const rack = typeof s.rack === "string" && letters.includes(s.rack) ? s.rack : shuffle(letters)[0];
  let order = shuffle([...rack]);
  const possible = (word: string) =>
    typeof word === "string" && word.length >= 3 && dictionary.has(word) && fits(word, rack);
  const found = new Set<string>(Array.isArray(s.found) ? s.found.filter(possible).slice(0, 200) : []);
  const { body, info } = frame(
    host,
    "Make 8 different words from the bubbles. Use each bubble once per word. Longer words earn more points.",
    () => pop(host, null, save)
  );
  const bubbles = el("div", "", "q-bubbles");
  body.append(bubbles);
  const input = entry(body, "3 to 7 letters", 7, (word) => {
    if (!possible(word)) {
      info.textContent = "Try another word";
      return;
    }
    if (found.has(word)) {
      info.textContent = "You got that one already";
      return;
    }
    found.add(word);
    paint();
  });
  const tools = el("div", "", "q-row"),
    answers = el("div", "", "q-answers");
  tools.append(
    button("Mix", () => {
      order = shuffle(order);
      paint();
    }),
    button("Clear", () => {
      input.value = "";
      sync();
    }),
    button("Hint", () => {
      const next = [...dictionary].find((w) => w.length >= 4 && possible(w) && !found.has(w));
      if (next) info.textContent = next.slice(0, 2) + " · " + "_ ".repeat(next.length - 2);
    })
  );
  body.append(tools, answers);
  function sync() {
    let current = input.value.toUpperCase();
    for (let i = 0; i < 7; i++) {
      const b = bubbles.children[i] as HTMLButtonElement;
      b.disabled = found.size >= 8 || current.includes(order[i]);
      current = current.replace(order[i], "");
    }
  }
  function paint() {
    const score = [...found].reduce((n, w) => n + w.length * w.length, 0);
    info.textContent = (found.size >= 8 ? "You win!" : found.size + " / 8") + " · " + score + " pts";
    bubbles.replaceChildren(
      ...order.map((ch) =>
        button(ch, () => {
          input.value += ch;
          sync();
        })
      )
    );
    answers.replaceChildren(...[...found].map((w) => el("span", w)));
    input.form!.hidden = tools.hidden = found.size >= 8;
    sync();
    save({ rack, found: [...found] });
  }
  input.oninput = sync;
  input.form!.addEventListener("submit", sync);
  paint();
}

const passages = [
  "the last train to neon beach is full of cats in tiny hats",
  "at midnight the lights turn green and the whole arcade comes alive",
  "the internet is fun again and my high score is still on the fridge",
  "no one wins a drag race against a tabby chasing a red laser",
  "my top eight friends are seven raccoons and a pirate with a scooter",
  "please hang up the phone so i can get back to the game",
  "one more round before the sun comes up over the palm trees"
];
export function typing(host: HTMLElement, saved: unknown, save: Save) {
  const s = object(saved);
  let level = integer(s.level, 2),
    index = validIndex(s.index, passages.length) ? s.index : Math.floor(Math.random() * passages.length);
  let progress = integer(s.progress, passages[index].length),
    elapsed = integer(s.elapsed, 180000);
  let best = integer(s.best),
    running = false,
    then = 0,
    last = 0;
  const { body, info } = frame(
    host,
    "Race Nova to the end of the line. Type the highlighted text, including spaces. Fix any typos to continue.",
    () => restart(level)
  );
  const phrase = el("div", "", "q-copy"),
    input = el("textarea"),
    racer = el("div"),
    nova = el("div"),
    tools = el("div", "", "q-row");
  const tracks = [racer, nova].map((car, i) => {
    const lane = el("div", "", "q-track");
    car.textContent = i ? "🛸" : "🏎️";
    lane.append(car);
    return lane;
  });
  input.setAttribute("aria-label", "Type here");
  input.autocapitalize = "off";
  input.spellcheck = false;
  input.autocomplete = "off";
  input.setAttribute("autocorrect", "off");
  const message = el("strong"),
    toggle = button("Pause", () => {
      if (running) pause();
      else start();
    });
  const speeds = [20, 38, 62];
  tools.append(...speeds.map((speed, i) => button(speed + " wpm", () => restart(i))), toggle);
  body.append(...tracks, phrase, input, message, tools);
  const text = () => passages[index],
    goal = () => (text().length * 12000) / speeds[level];
  const finished = () => elapsed >= goal() || progress === text().length;
  function persist() {
    save({ index, level, elapsed: Math.round(elapsed), best, progress });
  }
  function pause() {
    running = false;
    paint();
    persist();
  }
  function start() {
    if (!finished()) {
      then = performance.now();
      running = true;
      input.focus();
      paint();
    }
  }
  function restart(i: number) {
    running = false;
    progress = 0;
    elapsed = 0;
    index = (index + 1) % passages.length;
    level = i;
    input.value = "";
    paint();
    persist();
  }
  function advance() {
    if (!running) return;
    const now = performance.now();
    elapsed += now - then;
    then = now;
    if (elapsed >= goal()) {
      elapsed = Math.ceil(goal());
      running = false;
      persist();
    }
  }
  function paint() {
    const end = finished();
    info.textContent = end
      ? elapsed >= goal()
        ? "Nova wins"
        : "You win!"
      : "Nova · " + speeds[level] + " wpm";
    message.textContent =
      input.value.length > progress && !end
        ? "Fix the highlighted typo"
        : Math.round((progress * 12000) / Math.max(1, elapsed)) + " wpm · Best " + best + " wpm";
    input.disabled = toggle.disabled = end;
    toggle.textContent = running ? "Pause" : elapsed ? "Resume" : "Start";
    input.placeholder = "Type to start…";
    racer.style.left = (progress / text().length) * 100 + "%";
    nova.style.left = Math.min(100, (elapsed / goal()) * 100) + "%";
    phrase.replaceChildren(
      el("span", text().slice(0, progress), "typed"),
      el("mark", text()[progress] || "", input.value.length > progress ? "wrong" : ""),
      el("span", text().slice(progress + 1))
    );
    speeds.forEach((_, i) => tools.children[i].classList.toggle("selected", level === i));
  }
  input.value = text().slice(0, progress);
  input.onpaste = (e) => e.preventDefault();
  input.ondrop = (e) => e.preventDefault();
  input.oninput = () => {
    if (finished()) return;
    if (!running) start();
    advance();
    progress = 0;
    while (progress < text().length && text()[progress] === input.value[progress]?.toLowerCase()) progress++;
    if (finished()) {
      if (elapsed < goal()) best = Math.max(best, Math.round((progress * 12000) / Math.max(1, elapsed)));
      running = false;
    }
    paint();
    persist();
  };
  const clock = setInterval(() => {
    if (running) {
      advance();
      paint();
      if (elapsed - last >= 1000) {
        persist();
        last = elapsed;
      }
    }
  }, 90);
  const hide = () => {
    if (document.hidden) pause();
  };
  document.addEventListener("visibilitychange", hide);
  paint();
  persist();
  return () => {
    clearInterval(clock);
    document.removeEventListener("visibilitychange", hide);
    pause();
  };
}
