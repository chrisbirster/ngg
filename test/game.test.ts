import { strict as assert } from "node:assert";
import { test } from "node:test";
import { apply, createRoom, seat, view, type Room } from "../worker/game.ts";

const host = "private-seat-one";
const guest = "private-seat-two";

function duel() {
  const room = createRoom("test-room", host, "duel");
  apply(room, guest, "join", {});
  return room;
}

function play(room: Room, cells: number[]) {
  for (const cell of cells) {
    const { turn, version } = room.match;
    apply(room, turn === "X" ? host : guest, "move", { version, cell });
  }
}

function rejected(room: Room, status: number, action: () => void) {
  const before = structuredClone(room);
  assert.throws(action, { name: "Error", status });
  assert.deepEqual(room, before);
}

test("a private duel starts once, reconnects idempotently and does not share identifiers", () => {
  assert.throws(() => createRoom("room", host, "other"), { status: 400 });
  const room = createRoom("test-room", host, "duel");
  assert.equal(room.match.status, "waiting");
  assert.equal(room.match.turn, null);
  rejected(room, 409, () => apply(room, host, "move", { version: 1, cell: 0 }));
  apply(room, host, "join", {});
  assert.equal(room.match.version, 1);
  apply(room, guest, "join", {});
  apply(room, guest, "join", {});
  assert.equal(room.match.version, 2);
  assert.equal(room.match.turn, "X");
  rejected(room, 409, () => apply(room, "intruder", "join", {}));
  rejected(room, 403, () => apply(room, "intruder", "move", { version: 2, cell: 0 }));
  assert.equal(view(room, seat(room, guest)).you, "O");
  assert.doesNotMatch(JSON.stringify(view(room, seat(room, host))), /private-seat/);
});

test("only the active player can submit one legal move for a version", () => {
  const room = duel();
  for (const cell of [true, -1, 9, "1", null, 1.1, {}, [1], undefined]) {
    rejected(room, 400, () => apply(room, host, "move", { version: 2, cell }));
  }
  rejected(room, 409, () => apply(room, guest, "move", { version: 2, cell: 0 }));
  rejected(room, 409, () => apply(room, host, "rematch", { version: 2 }));
  apply(room, host, "move", { version: 2, cell: 4, mark: "O" });
  assert.equal(room.match.board[4], "X");
  rejected(room, 409, () => apply(room, guest, "move", { version: 2, cell: 0 }));
  rejected(room, 409, () => apply(room, guest, "move", { version: 3, cell: 4 }));
});

test("all eight lines win, lock the board and score once", () => {
  for (const line of [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6]
  ]) {
    const room = duel();
    const rest = room.match.board.map((_, i) => i).filter((i) => !line.includes(i));
    play(room, [line[0], rest[0], line[1], rest[1], line[2]]);
    assert.equal(room.match.status, "finished");
    assert.equal(room.match.result, "X");
    assert.deepEqual(room.match.line, line);
    assert.deepEqual(room.match.score, { X: 1, O: 0, draws: 0 });
    rejected(room, 409, () => apply(room, guest, "move", { version: 7, cell: rest[2] }));
  }
});

test("draw and mutual rematch keep scores, alternate the opener and reject stale votes", () => {
  const room = duel();
  play(room, [0, 1, 2, 4, 3, 5, 7, 6, 8]);
  assert.equal(room.match.result, "draw");
  assert.equal(room.match.turn, null);
  assert.deepEqual(room.match.line, []);
  apply(room, guest, "rematch", { version: 11 });
  apply(room, guest, "rematch", { version: 12 });
  assert.deepEqual(room.match.rematch, ["O"]);
  rejected(room, 409, () => apply(room, host, "rematch", { version: 11 }));
  apply(room, host, "rematch", { version: 12 });
  assert.equal(room.match.turn, "O");
  assert.equal(room.match.round, 2);
  assert.deepEqual(room.match.board, Array(9).fill(null));
  assert.deepEqual(room.match.rematch, []);
  assert.equal(room.match.result, null);
  play(room, [0, 3, 1, 4, 2]);
  assert.deepEqual(room.match.score, { X: 0, O: 1, draws: 1 });
});

test("solo replies in the same revision, takes a win, starts a rematch and can lose to a fork", () => {
  const room = createRoom("test-room", host, "solo");
  rejected(room, 409, () => apply(room, guest, "join", {}));
  play(room, [0, 1, 3]);
  assert.equal(room.match.version, 4);
  assert.equal(room.match.result, "O");
  apply(room, host, "rematch", { version: 4 });
  assert.equal(room.match.version, 5);
  assert.equal(room.match.turn, "X");
  assert.equal(room.match.board[4], "O");
  const fork = createRoom("test-room", host, "solo");
  play(fork, [0, 8, 6, 3]);
  assert.equal(fork.match.result, "X");
});
