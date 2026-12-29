import assert from "node:assert/strict";
import test from "node:test";
import {
  tables,
  rack,
  shoot,
  step,
  finish,
  chooseShot,
  resumeRound,
  targets,
  type Round
} from "../arcade/action/cue.ts";
import {
  newHunt,
  huntBot,
  hits,
  hull,
  resumeHunt,
  newBubbles,
  bubblePath,
  placeBubble,
  resumeBubbles,
  cols
} from "../arcade/action/puzzles.ts";
import { blastArena, tickBlast, brawlArena, tickBrawl, across } from "../arcade/action/arena.ts";

test("all seven sports complete a simulated match with restorable settled shots", () => {
  let n = 1;
  const rand = () => (n = (n * 48271) % 2147483647) / 2147483647;
  for (const mode of tables) {
    let s = rack(mode);
    while (!s.result && s.shots < 120) {
      const legal = targets(s),
        shot = shoot(s, chooseShot(s, rand));
      while (!step(s, shot)) {}
      finish(s, shot, legal);
      const serialized = JSON.stringify(s);
      assert.ok(serialized.length < 32000);
      if (!s.result) {
        const resume = resumeRound(mode, JSON.parse(serialized));
        assert.deepEqual(resume, s, mode);
        s = resume;
      }
    }
    assert.ok(s.result, mode + " failed to finish");
    assert.deepEqual(resumeRound(mode, s), rack(mode));
    assert.deepEqual(resumeRound(mode, { ...rack(mode), balls: [null] }), rack(mode));
  }
});

function pot(s: Round, touched: number[], potted: number[]) {
  const legal = targets(s);
  for (const b of s.balls) if (potted.includes(b.id)) b.out = true;
  return finish(s, { touched, potted, steps: 1, cue: 0 }, legal);
}
test("pool variants enforce their own finishing rules", () => {
  const early = rack("eight");
  pot(early, [1], [8]);
  assert.equal(early.result, "loss");
  const clean = rack("eight");
  pot(clean, [1], [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(targets(clean), [8]);
  pot(clean, [8], [8]);
  assert.equal(clean.result, "win");
  const combo = rack("nine");
  pot(combo, [1], [9]);
  assert.equal(combo.result, "win");
  const foul = rack("nine");
  pot(foul, [2], [9]);
  assert.equal(foul.result, null);
  assert.equal(foul.turn, 1);
  assert.equal(foul.balls.find((b) => b.id === 9)?.out, false);
  const ten = rack("ten");
  pot(ten, [1], [10]);
  assert.equal(ten.result, null);
  assert.equal(ten.balls.find((b) => b.id === 10)?.out, false);
});
test("red and color rotation, carom contacts, coin scratch, and golf stroke cap", () => {
  const reds = rack("snooker");
  pot(reds, [8], [8]);
  assert.equal(reds.color, true);
  pot(reds, [7], [7]);
  assert.equal(reds.points[0], 8);
  assert.equal(reds.balls.find((b) => b.id === 7)?.out, false);
  pot(reds, [4], []);
  assert.equal(reds.turn, 1);
  assert.equal(reds.points[1], 4);
  const carom = rack("carom");
  pot(carom, [2, 1], []);
  assert.equal(carom.points[0], 1);
  assert.equal(carom.turn, 0);
  pot(carom, [1], []);
  assert.equal(carom.turn, 1);
  const carrom = rack("carrom");
  pot(carrom, [1], [1]);
  pot(carrom, [3], [0]);
  assert.deepEqual(carrom.points, [0, 0]);
  const golf = rack("golf");
  for (let k = 0; k < 36; k++) pot(golf, [], []);
  assert.equal(golf.result, "draw");
  assert.deepEqual(golf.points, [18, 18]);
});
test("fleet positions and bot targets do not overlap or repeat", () => {
  const s = newHunt();
  assert.equal(new Set(s.mine.flat()).size, hull);
  for (let i = 0; i < 49; i++) {
    const cell = huntBot(s);
    assert.ok(!s.incoming.includes(cell));
    s.incoming.push(cell);
    s.outgoing.push(i);
    if (hits(s.mine, s.incoming) === hull) break;
    if (hits(s.theirs, s.outgoing) < hull) assert.deepEqual(resumeHunt(s), s);
  }
  assert.equal(hits(s.mine, s.incoming), hull);
});
test("bubble bank shots snap to the lattice, clusters release detached bubbles and tides rise", () => {
  const s = newBubbles();
  for (const angle of [-1.2, 0, 1.2]) {
    const { index, path } = bubblePath(s, angle);
    assert.ok(index >= 0 && s.grid[index] === 0);
    assert.ok(path.every((p) => p.x >= 20 && p.x <= 380));
  }
  assert.deepEqual(resumeBubbles(s), s);
  s.grid.fill(0);
  s.current = 2;
  s.grid[0] = 2;
  s.grid[1] = 2;
  s.grid[2 * cols] = 5;
  assert.deepEqual(placeBubble(s, cols), { popped: 4, result: "win" });
  assert.equal(s.score, 50);
  const wave = newBubbles();
  wave.grid.fill(0);
  wave.grid[0] = 1;
  wave.current = 3;
  wave.misses = 4;
  assert.equal(placeBubble(wave, 1).result, null);
  assert.equal(wave.misses, 0);
  assert.equal(wave.offset, 1);
  assert.equal(wave.grid[cols + 1], 3);
  assert.deepEqual(resumeBubbles(wave), wave);
});
test("bombs stop at crates, chain on contact, and end the match on a hit", () => {
  const s = blastArena(() => 1);
  s.stepAt = [3, 3];
  s.bombs = [
    { square: across + 3, fuse: 0.01, owner: 0 },
    { square: across + 5, fuse: 1, owner: 1 }
  ];
  s.map[across + 7] = 1;
  tickBlast(s, new Set(), 0.02);
  assert.equal(s.result, "loss");
  assert.equal(s.bombs.length, 0);
  assert.equal(s.scores[1], 1);
  assert.equal(s.flare[across + 8], 0);
});
test("fighters can double jump, drop through a pier, and win on a knockout", () => {
  const s = brawlArena(),
    p = s.players[0];
  tickBrawl(s, new Set(["Up"]), 0.01);
  tickBrawl(s, new Set(), 0.01);
  tickBrawl(s, new Set(["Up"]), 0.01);
  assert.equal(p.jumps, 2);
  p.floor = true;
  p.y = 225;
  p.vy = 0;
  tickBrawl(s, new Set(["Down"]), 0.01);
  assert.ok(p.y > 225);
  Object.assign(s.players[1], { x: p.x + 24, y: p.y, life: 1 });
  tickBrawl(s, new Set(["Action"]), 0.01);
  assert.equal(s.result, "win");
});
