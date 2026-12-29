import { chess } from "./chess";
import { draw } from "./draw";
import { sudoku, mahjong, jigsaw } from "./boards";
import { pop, word, typing } from "./words";
import type { Save } from "./ui";
import "./puzzles.css";
const modes = { chess, draw, sudoku, mahjong, jigsaw, pop, word, typing };
export function mount(host: HTMLElement, id: string, saved: unknown, save: Save): () => void {
  if (!Object.hasOwn(modes, id)) throw new Error("Unknown puzzle");
  return modes[id as keyof typeof modes](host, saved, save) ?? (() => host.replaceChildren());
}
