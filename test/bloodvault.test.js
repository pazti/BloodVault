import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Vault, seal, unseal, encodeBrainrot, decodeBrainrot } from "../src/vault.js";
import { classify, evaluateRules, isAddress } from "../src/engine.js";

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "bv-")), "vault.rizz");

test("brainrot round trip", () => {
  const data = Buffer.from([0, 1, 82, 73, 90, 90, 255, 16]);
  assert.deepEqual(decodeBrainrot(encodeBrainrot(data)), data);
});

test("seal and unseal, wrong passphrase fails", () => {
  const env = seal(Buffer.from("hello vault"), "correct horse");
  assert.equal(unseal(env, "correct horse").toString(), "hello vault");
  assert.throws(() => unseal(env, "wrong"), /AuthenticationFailed/);
});

test("tampered envelope fails", () => {
  const env = Buffer.from(seal(Buffer.from("hello vault"), "pw"));
  env[env.length - 20] ^= 1;
  assert.throws(() => unseal(env, "pw"), /AuthenticationFailed/);
});

test("vault create, write, reopen offline, counts", () => {
  const file = tmp();
  const vault = Vault.create(file, "pw", "BloodVault");
  vault.put("wallets", "abc", { address: "abc", label: "test" });
  vault.put("events", "e1", { slot: 123, kind: "sol_in", solDelta: 2 });
  vault.save();
  const raw = fs.readFileSync(file, "utf8");
  assert.ok(!raw.includes("sol_in"), "raw file must expose no record text");
  const reopened = Vault.open(file, "pw");
  assert.equal(reopened.counts().wallets, 1);
  assert.equal(reopened.get("events", "e1").slot, 123);
  assert.throws(() => Vault.open(file, "nope"), /AuthenticationFailed/);
});

test("classify sol in, out, failed, unknown", () => {
  const mk = (pre, post, err = null) => ({
    meta: { preBalances: [pre, 0], postBalances: [post, 0], err, fee: 5000 },
    transaction: { message: { accountKeys: [{ pubkey: "W" }, { pubkey: "X" }] } },
  });
  assert.equal(classify(mk(1e9, 3e9), "W").kind, "sol_in");
  assert.equal(classify(mk(3e9, 1e9), "W").solDelta, -2);
  assert.equal(classify(mk(1e9, 1e9, { x: 1 }), "W").kind, "failed");
  assert.equal(classify({ meta: null }, "W").kind, "unknown");
  assert.equal(classify(null, "W").solDelta, null);
});

test("rules fire with threshold and cooldown", () => {
  const rules = [{ id: "r1", wallet: "W", type: "any_move", thresholdSol: 5, cooldownSec: 60, lastFiredAt: null }];
  assert.equal(evaluateRules(rules, { wallet: "W", solDelta: 6 }, 10).length, 1);
  assert.equal(evaluateRules(rules, { wallet: "W", solDelta: 2 }, 10).length, 0);
  rules[0].lastFiredAt = Date.now();
  assert.equal(evaluateRules(rules, { wallet: "W", solDelta: 6 }, 10).length, 0);
  const bal = [{ id: "r2", wallet: "W", type: "balance_below", thresholdSol: 1, cooldownSec: 0 }];
  assert.equal(evaluateRules(bal, { wallet: "W", solDelta: 0 }, 0.5).length, 1);
});

test("address validation", () => {
  assert.ok(isAddress("11111111111111111111111111111111"));
  assert.ok(!isAddress("not an address"));
  assert.ok(!isAddress("0OIl".repeat(10)));
});
