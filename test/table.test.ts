import test from "node:test";
import assert from "node:assert/strict";
import { starts } from "../arcade/table/list.ts";
import { actions, begin, range, restore, total } from "../arcade/table/engine.ts";
import { effective, jack } from "../arcade/table/tricks.ts";
import { melds } from "../arcade/table/hand.ts";
import { diceScores } from "../arcade/table/dice.ts";
import { legalRoutes } from "../arcade/table/draughts.ts";
import { winning, sow } from "../arcade/table/board.ts";
import { area, stone } from "../arcade/table/go.ts";

test("every table finishes and restores the exact position on both sides of its last move", () => {
  for (const [id, start] of Object.entries(starts)) {
    for (const seed of range(10)) {
      const save = begin(id, seed);
      const game = start(seed);
      let random = seed + 1;
      const checkpoint = () => {
        const json = JSON.stringify(save);
        assert.ok(json.length < 32000);
        const copy = restore(start, id, JSON.parse(json), seed + 1).game;
        assert.deepEqual(copy.round, game.round, id);
        assert.equal(JSON.stringify(copy.frame()), JSON.stringify(game.frame()), id);
      };
      while (!game.round.outcome) {
        const moves = actions(game.frame());
        let candidates = moves.filter(
          (m) =>
            !m.label.startsWith("Switch to") &&
            !["American", "Russian", "Brazilian", "Intl.", "Canadian"].includes(m.label)
        );
        if (id === "checkers") {
          if (!save.moves.length && seed % 5) candidates = [moves[moves.length - 5 + (seed % 5)]];
          else if (moves.some((m) => m.style?.includes("target")))
            candidates = moves.filter((m) => m.style?.includes("target"));
        }
        if (!save.moves.length && id === "ludo" && seed % 2) candidates = [moves[moves.length - 1]];
        if (save.moves.length === 4) checkpoint();
        assert.ok(candidates.length && save.moves.length < 1200, id + " seed " + seed);
        random = (random * 16807) % 2147483647;
        const item = candidates[random % candidates.length];
        save.moves.push(moves.indexOf(item));
        item.run!();
      }
      checkpoint();
    }
  }
});

test("saves accept a bounded legal move tape only and reconstruct scores", () => {
  const data = begin("four", 17);
  const load = (raw: unknown) => restore(starts.four, "four", raw, 123).save;
  for (const raw of [
    null,
    [],
    { ...data, id: "hearts" },
    { ...data, moves: [-1] },
    { ...data, moves: [42] },
    { ...data, moves: [{}] },
    { ...data, moves: Array(1201).fill(0) },
    { ...data, wins: 1 }
  ]) {
    assert.deepEqual(load(raw), begin("four", 123));
  }
  assert.deepEqual(load({ ...data, score: 999, extra: "<b>unknown</b>" }), data);
});

test("left bower follows trump and a rummy card cannot serve two melds", () => {
  for (const suit of range(4)) {
    assert.equal(effective(jack(3 - suit), suit), suit);
    assert.equal(effective(jack((suit + 2) % 4), suit), (suit + 2) % 4);
  }
  // A-2-3 clubs and three threes share 3 clubs. Taking the threes leaves three pips.
  const score = melds([12, 0, 1, 14, 27, 10]);
  assert.equal(score().points, 13);
  assert.equal(score(10).points, 3);
  assert.equal(melds([12, 0, 1, 14, 27, 40])().points, 0);
});

test("Yacht scoring distinguishes houses, four of a kind, runs and five of a kind", () => {
  assert.equal(diceScores([3, 3, 4, 4, 4])[8], 18);
  assert.equal(diceScores([3, 3, 3, 3, 4])[7], 16);
  assert.equal(diceScores([6, 5, 4, 3, 2])[10], 30);
  assert.equal(diceScores([1, 2, 3, 4, 5])[9], 30);
  assert.equal(diceScores([6, 6, 6, 6, 6])[11], 50);
});

test("four checks diagonals without wrapping edges and sowing conserves gems", () => {
  const board = range(42).map((i) => Number([5, 6, 7, 8].includes(i)));
  assert.equal(winning(board), undefined);
  for (const i of [1, 9, 17, 25]) board[i] = 1;
  assert.deepEqual(winning(board), [1, 9, 17, 25]);
  const fields = [1, 0, 3, 1, 2, 1, 0, 1, 1, 1, 1, 5, 1, 0];
  const capture = sow(fields, 0, 0);
  assert.equal(capture.capture, 6);
  assert.equal(capture.next[6], 6);
  assert.equal(total(capture.next), total(fields));
  assert.equal(sow(fields, 5, 0).again, true);
});

test("Go removes surrounded groups, forbids suicide and immediate ko, and scores territory", () => {
  const board = range(49).map(() => 0);
  for (const i of [1, 7, 15]) board[i] = 1;
  for (const i of [8, 2, 10, 16]) board[i] = 2;
  const move = stone(board, 9, 1)!;
  assert.equal(move.captured, 1);
  assert.equal(stone(move.next, 8, 2, board.join("")), undefined);
  assert.equal(stone(move.next, 8, 2)?.captured, 1);
  board[8] = 0;
  board[9] = 1;
  board[2] = board[10] = board[16] = 0;
  assert.equal(stone(board, 8, 2), undefined);
  assert.deepEqual(area(board), [0, 49, 0.5]);
});

test("draughts enforces captures, long jumps and Russian mid-chain crowning", () => {
  const board = range(64).map(() => 0);
  board[17] = 1;
  board[10] = board[21] = -1;
  assert.deepEqual(
    legalRoutes(board, 1, 0).map((m) => m.path),
    [[3]]
  );
  assert.deepEqual(
    legalRoutes(board, 1, 1).map((m) => m.path),
    [
      [3, 30],
      [3, 39]
    ]
  );
  assert.deepEqual(
    legalRoutes(board, 1, 2).map((m) => m.path),
    [[3]]
  );
  board.fill(0);
  board[53] = 1;
  board[46] = board[44] = board[26] = -1;
  assert.ok(legalRoutes(board, 1, 2).every((m) => m.takes.length === 2));
});
