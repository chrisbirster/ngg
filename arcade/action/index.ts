import { mountBlocks } from "./blocks";
import { mountArena } from "./arenaUI";
import { mountShooter, mountFleet } from "./puzzleUI";
import { tables, type Table } from "./cue";
import { mountTable } from "./cueUI";
import "./action.css";

export function mount(
  host: HTMLElement,
  id: string,
  saved: unknown,
  save: (state: unknown) => void
): () => void {
  if (tables.includes(id as Table)) return mountTable(host, id as Table, saved, save);
  if (id === "blobs") return mountFleet(host, saved, save);
  if (id === "shooter") return mountShooter(host, saved, save);
  if (id === "blast" || id === "brawl") return mountArena(host, id, saved, save);
  if (id === "blocks") return mountBlocks(host, saved, save);
  throw new Error("Unknown game");
}
