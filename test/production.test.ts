import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("production uses separate storage, an HTTPS origin and a single allowed sender", () => {
  const local = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
  const live = JSON.parse(readFileSync("wrangler.production.jsonc", "utf8"));
  assert.equal(local.d1_databases[0].database_id, "local-only");
  assert.match(live.d1_databases[0].database_id, /^[0-9a-f-]{36}$/);
  assert.notEqual(local.r2_buckets[0].bucket_name, live.r2_buckets[0].bucket_name);
  assert.equal(live.vars.AUTH_ORIGIN, "https://ngg.gg");
  assert.equal(live.vars.AUTH_FROM, "login@mail.ngg.gg");
  assert.equal("LOCAL_MAIL" in live.vars, false);
  assert.deepEqual(live.send_email, [{ name: "EMAIL", allowed_sender_addresses: [live.vars.AUTH_FROM] }]);
  for (const field of ["main", "assets", "durable_objects", "migrations", "triggers"]) {
    assert.deepEqual(live[field], local[field]);
  }
});
