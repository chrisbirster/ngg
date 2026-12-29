import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { games } from "../arcade/catalog.ts";
import { gameIds } from "../shared/games.ts";
import {
  fits,
  freeTile,
  grade,
  dealTiles,
  letters,
  seq,
  shuffle,
  sudokuBoard,
  sudokuOrder,
  validOrder,
  words
} from "../arcade/puzzles/logic.ts";

test("arcade, artwork and save allowlist stay in sync", () => {
  assert.equal(new Set(games.map((g) => g.id)).size, 37);
  assert.deepEqual([...gameIds].sort(), games.map((g) => g.id).sort());
  for (const { id } of games) assert.ok(existsSync("arcade/public/" + id + ".webp"), id);
  for (const id of [1, 2, 3]) {
    const movie = readFileSync("arcade/public/shorts/" + id + ".mp4");
    assert.equal(movie.toString("ascii", 4, 8), "ftyp");
    assert.ok(existsSync("arcade/public/shorts/" + id + ".webp"));
  }
});
test("all anagram racks have enough solutions and word feedback accounts for duplicates", () => {
  assert.deepEqual(grade("AAAAA", "ARCAD"), ["hit", "miss", "miss", "hit", "miss"]);
  assert.deepEqual(grade("PUPPY", "APPLE"), ["near", "miss", "hit", "miss", "miss"]);
  assert.equal(fits("SASS", "STARS"), false);
  const bank = readFileSync(".build/ngg-words.txt", "utf8").split(" ");
  for (const rack of letters) assert.ok(bank.filter((w) => fits(w, rack)).length >= 8, rack);
  for (const word of words) assert.equal(word.length, 5);
});
test("Shores deals preserve sudoku constraints and all clue values", () => {
  const sorted = seq(9).map((i) => i + 1);
  for (let n = 0; n < 100; n++) {
    const order = sudokuOrder();
    assert.ok(validOrder(order));
    const { clues, solution } = sudokuBoard(order, sudokuOrder(), shuffle(seq(9)));
    clues.forEach((v, i) => {
      if (v) assert.equal(v, solution[i]);
    });
    for (const row of seq(9)) {
      for (const index of [
        (j: number) => 9 * row + j,
        (j: number) => row + 9 * j,
        (j: number) => Math.floor(row / 3) * 27 + (row % 3) * 3 + Math.floor(j / 3) * 9 + (j % 3)
      ]) {
        assert.deepEqual(
          seq(9)
            .map((i) => solution[index(i)])
            .sort(),
          sorted
        );
      }
    }
  }
  assert.equal(validOrder([0, 3, 2, 1, 4, 5, 6, 7, 8]), false);
});
test("every Moonlit Tiles board has a legal removal path without shuffling", () => {
  for (let n = 0; n < 120; n++) {
    const { board, pairs } = dealTiles();
    assert.equal(pairs.length, 56);
    for (let i = 0; i < 56; i += 2) {
      const a = pairs[i],
        b = pairs[i + 1];
      assert.equal(board[a], board[b]);
      assert.ok(freeTile(a, board) && freeTile(b, board));
      board[a] = board[b] = -1;
    }
    assert.ok(board.every((v) => v === -1));
  }
});
