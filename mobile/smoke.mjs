// Test the compiled Solid client against the Sting bridge contract without a device.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const bundle = readFileSync(
  new URL("../.build/sting-ngg/examples/ngg/dist/sting-app.js", import.meta.url),
  "utf8"
);
const tick = () => new Promise((resolve) => setImmediate(resolve));
for (const platform of ["android", "ios"]) {
  const calls = [],
    buttons = [],
    labels = new Map();
  const id = "a".repeat(32);
  const room = {
    id,
    mode: "solo",
    round: 1,
    version: 1,
    you: "X",
    turn: "X",
    status: "playing",
    board: Array(9).fill(null),
    result: null,
    rematch: [],
    score: { X: 0, O: 0, draws: 0 }
  };
  const host = {
    console,
    queueMicrotask,
    setTimeout,
    clearTimeout,
    __stingNativeBridge: {
      getRuntimeInfo: () =>
        JSON.stringify({ protocolVersion: 1, platform, modules: { Arcade: "1.0.0", Clipboard: "0.1.0" } }),
      createElement() {},
      createTextNode() {},
      replaceText() {},
      insertNode() {},
      removeNode() {},
      setProperty(i, k, v) {
        if (k === "accessibilityLabel") labels.set(i, JSON.parse(v));
      },
      setEventEnabled(i, k, v) {
        if (k === "press" && v) buttons.push(i);
      },
      callModuleSync() {
        return '{"ok":true}';
      },
      setModuleEventEnabled() {
        return '{"ok":true}';
      },
      callModuleAsync(module, method, args, req) {
        const [path, body] = JSON.parse(args);
        calls.push({ module, method, path, body: body && JSON.parse(body) });
        let value = null;
        if (method === "request") {
          if (path.endsWith("/move")) {
            room.board[JSON.parse(body).cell] = "X";
            room.board[4] = "O";
            room.version++;
          }
          value = JSON.stringify(
            path.endsWith("/guest")
              ? { name: "Guest" }
              : path.endsWith("/verify")
                ? { name: "Member", email: "test@example.invalid", rooms: [{ id, mode: "solo" }] }
                : room
          );
        }
        queueMicrotask(() => host.__stingResolveModuleCall(req, JSON.stringify({ ok: true, value })));
      }
    }
  };
  vm.runInNewContext(bundle, host, { timeout: 5000 });
  await tick();
  host.__stingDispatchEvent(buttons[0], "press", "null");
  await tick();
  const base = "/api/arcade/rooms";
  assert.deepEqual(
    calls.map((c) => c.path),
    ["/api/arcade/guest", base, base + "/" + id + "/socket"]
  );
  assert.equal(calls[1].body.mode, "solo");
  const square = [...labels].find(([, l]) => l === "Square 1, empty");
  assert.ok(square, "expected the native board after creating a room");
  host.__stingDispatchEvent(square[0], "press", "null");
  await tick();
  assert.deepEqual(calls.at(-1), {
    module: "Arcade",
    method: "request",
    path: base + "/" + id + "/move",
    body: { cell: 0, version: 1 }
  });
  assert.ok([...labels.values()].includes("Square 1, X"));
  assert.ok([...labels.values()].includes("Square 5, O"));
  const frame = {
    path: base + "/" + id + "/socket",
    body: JSON.stringify({ ...room, version: 3, board: ["X", "X", null, null, "O", "O", null, null, null] })
  };
  assert.equal(
    host.__stingDispatchModuleEvent("Arcade", "frame", JSON.stringify(JSON.stringify(frame))),
    true
  );
  await tick();
  assert.ok([...labels.values()].includes("Square 6, O"));
  async function dispatch(label, value) {
    const node = [...labels].reverse().find(([, name]) => name === label);
    assert.ok(node, label);
    host.__stingDispatchEvent(
      node[0],
      value === undefined ? "press" : "changeText",
      JSON.stringify(value ?? null)
    );
    await tick();
  }
  await dispatch("Back to games");
  await dispatch("Email address", "test@example.invalid");
  await dispatch("Request link");
  assert.equal(calls.at(-1).body.email, "test@example.invalid");
  await dispatch("Sign-in link", "https://wrong.invalid/#login=" + "f".repeat(64));
  await dispatch("Confirm link");
  assert.equal(calls.at(-1).path, "/api/arcade/auth/request");
  const origin = process.env.NGG_NATIVE_ORIGIN || "https://ngg-arcade.vortexlabs.workers.dev";
  await dispatch("Sign-in link", origin + "/#login=" + "e".repeat(64));
  await dispatch("Confirm link");
  assert.equal(calls.at(-1).body.token, "e".repeat(64));
  await dispatch("Sign out");
  assert.equal(calls.at(-1).path, "/api/arcade/auth/logout");
  console.log(platform, "Sting JS bridge smoke passed");
}
