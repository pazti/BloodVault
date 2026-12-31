#!/usr/bin/env node
// BloodVault terminal. Blood Client reads the chain, one sealed .rizz
// file remembers. Read only: public addresses, no keys, no signing.
import fs from "node:fs";
import crypto from "node:crypto";
import { Vault } from "./vault.js";
import { RPC_URL, getSlot, getBalance, getSignatures, getTransaction, getHolders } from "./rpc.js";
import { LAMPORTS_PER_SOL, isAddress, classify, evaluateRules, eventId } from "./engine.js";

const RED = "\x1b[31m", TEAL = "\x1b[36m", DIM = "\x1b[2m", BOLD = "\x1b[1m", OFF = "\x1b[0m";
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const file = opt("--file", process.env.BLOODVAULT_FILE || "bloodvault.rizz");
const passphrase = opt("--passphrase", process.env.BLOODVAULT_PASSPHRASE);
const positional = args.filter((a, i) => !a.startsWith("--") && !["--file", "--passphrase", "--label", "--type", "--threshold", "--cooldown", "--limit"].includes(args[i - 1]));

function needPass() {
  if (!passphrase) { console.error("Set BLOODVAULT_PASSPHRASE or pass --passphrase"); process.exit(2); }
}
function openVault() { needPass(); return Vault.open(file, passphrase); }
const short = (a) => `${a.slice(0, 6)}..${a.slice(-4)}`;
const sol = (n) => (n == null ? "unknown" : `${n >= 0 ? "+" : ""}${n.toFixed(6)} SOL`);

async function sync(vault, limit) {
  const wallets = vault.list("wallets").map((w) => w.data);
  const rules = vault.list("rules").map((r) => r.data);
  let newEvents = 0, newAlerts = 0, lastSlot = null;
  console.log(`${DIM}Blood Client RPC ${RPC_URL} (read only)${OFF}`);
  for (const wallet of wallets) {
    let balanceSol = null;
    try {
      const bal = await getBalance(wallet.address);
      balanceSol = bal.value / LAMPORTS_PER_SOL;
      lastSlot = bal.context.slot;
      vault.put("snapshots", `${wallet.address}:${bal.context.slot}`, {
        wallet: wallet.address, slot: bal.context.slot, balanceSol, at: new Date().toISOString(),
      });
      console.log(`${TEAL}${wallet.label || short(wallet.address)}${OFF} balance ${balanceSol.toFixed(6)} SOL ${DIM}exact at slot ${bal.context.slot}${OFF}`);
    } catch (e) {
      console.log(`${RED}${wallet.label || short(wallet.address)}${OFF} balance stale or unknown (${e.message})`);
    }
    let sigs = [];
    try { sigs = await getSignatures(wallet.address, limit); }
    catch (e) { console.log(`${RED}signatures unavailable:${OFF} ${e.message}`); continue; }
    for (const sig of sigs.reverse()) {
      const id = eventId(wallet.address, sig.signature);
      if (vault.get("events", id)) continue;
      let tx = null;
      try { tx = await getTransaction(sig.signature); } catch { /* labelled unknown below */ }
      const c = classify(tx, wallet.address);
      const event = {
        wallet: wallet.address, signature: sig.signature, slot: sig.slot,
        blockTime: sig.blockTime, kind: c.kind, solDelta: c.solDelta,
        counterparties: c.counterparties || [], note: c.note || null,
        indexedAt: new Date().toISOString(),
      };
      vault.put("events", id, event);
      newEvents++;
      console.log(`  slot ${sig.slot} ${c.kind.padEnd(8)} ${sol(c.solDelta)} ${DIM}${sig.signature.slice(0, 16)}..${OFF}`);
      for (const rule of evaluateRules(rules, event, balanceSol)) {
        const alertId = crypto.randomBytes(8).toString("hex");
        vault.put("alerts", alertId, {
          ruleId: rule.id, wallet: wallet.address, signature: sig.signature,
          slot: sig.slot, kind: c.kind, solDelta: c.solDelta, firedAt: new Date().toISOString(),
        });
        rule.lastFiredAt = Date.now();
        vault.put("rules", rule.id, rule);
        newAlerts++;
        console.log(`  ${RED}${BOLD}ALERT${OFF} rule ${rule.type} ${rule.thresholdSol} SOL fired at slot ${sig.slot}, receipt sealed`);
      }
    }
  }
  vault.save();
  console.log(`${BOLD}Sync done.${OFF} ${newEvents} new events, ${newAlerts} alerts, last slot ${lastSlot ?? "unknown"}, vault sealed to ${file}`);
  return { newEvents, newAlerts, lastSlot };
}

async function main() {
  const [cmd, sub, a1, a2] = positional;
  if (cmd === "init") {
    needPass();
    Vault.create(file, passphrase);
    console.log(`${RED}${BOLD}BloodVault${OFF} created ${file}. One sealed file. Your keys.`);
  } else if (cmd === "watch" && sub === "add") {
    if (!isAddress(a1)) { console.error("Not a Solana public address"); process.exit(2); }
    const vault = openVault();
    vault.put("wallets", a1, { address: a1, label: opt("--label", ""), addedAt: new Date().toISOString() });
    vault.save();
    console.log(`Watching ${a1}${opt("--label") ? ` (${opt("--label")})` : ""}. Public address only, nothing to sign.`);
  } else if (cmd === "watch" && sub === "list") {
    for (const w of openVault().list("wallets")) console.log(`${w.data.address}  ${w.data.label || ""}`);
  } else if (cmd === "rule" && sub === "add") {
    if (!isAddress(a1)) { console.error("Not a Solana public address"); process.exit(2); }
    const vault = openVault();
    const id = crypto.randomBytes(6).toString("hex");
    vault.put("rules", id, {
      id, wallet: a1, type: opt("--type", "any_move"),
      thresholdSol: Number(opt("--threshold", "5")), cooldownSec: Number(opt("--cooldown", "0")),
      lastFiredAt: null,
    });
    vault.save();
    console.log(`Rule ${id}: ${opt("--type", "any_move")} ${opt("--threshold", "5")} SOL on ${short(a1)}`);
  } else if (cmd === "rule" && sub === "list") {
    for (const r of openVault().list("rules"))
      console.log(`${r.data.id}  ${r.data.type} ${r.data.thresholdSol} SOL  ${short(r.data.wallet)}  cooldown ${r.data.cooldownSec}s`);
  } else if (cmd === "sync") {
    await sync(openVault(), Number(opt("--limit", "10")));
  } else if (cmd === "feed") {
    const events = openVault().list("events").map((e) => e.data).sort((x, y) => y.slot - x.slot);
    for (const e of events.slice(0, Number(opt("--limit", "20"))))
      console.log(`slot ${e.slot}  ${short(e.wallet)}  ${e.kind.padEnd(8)} ${sol(e.solDelta)}  ${DIM}${e.signature.slice(0, 16)}..${OFF}`);
    if (!events.length) console.log("No events indexed yet. Run sync.");
  } else if (cmd === "alerts") {
    const alerts = openVault().list("alerts").map((a) => a.data);
    for (const a of alerts) console.log(`${a.firedAt}  slot ${a.slot}  ${short(a.wallet)}  ${a.kind} ${sol(a.solDelta)}`);
    if (!alerts.length) console.log("No alerts fired yet.");
  } else if (cmd === "holders") {
    if (!isAddress(sub)) { console.error("Not a mint address"); process.exit(2); }
    const h = await getHolders(sub);
    const supply = Number(h.supply) / 10 ** h.decimals;
    const pct = (v) => `${(100 * Number(v) / Number(h.supply)).toFixed(2)}%`;
    console.log(`Mint ${short(sub)} slot ${h.slot} complete=${h.complete} holders=${h.holderCount} supply=${supply.toLocaleString()}`);
    console.log(`Pools ${pct(h.pools)}  Locked ${pct(h.locked)}  Burned ${pct(h.burned)}`);
    for (const holder of (h.holders || []).slice(0, 5))
      console.log(`  #${holder.rank} ${short(holder.owner)} ${(Number(holder.amount) / 10 ** h.decimals).toLocaleString()} ${DIM}${holder.kind}${OFF}`);
  } else if (cmd === "status") {
    const vault = openVault();
    const counts = vault.counts();
    const events = vault.list("events").map((e) => e.data);
    const lastSlot = events.length ? Math.max(...events.map((e) => e.slot)) : null;
    console.log(`${RED}${BOLD}BloodVault${OFF} ${file} ${fs.statSync(file).size} bytes, sealed`);
    console.log(`wallets ${counts.wallets || 0}  rules ${counts.rules || 0}  events ${counts.events || 0}  alerts ${counts.alerts || 0}  snapshots ${counts.snapshots || 0}`);
    console.log(`last indexed slot ${lastSlot ?? "none"}  live slot ${await getSlot().catch(() => "unreachable")}`);
  } else if (cmd === "verify") {
    needPass();
    const vault = openVault();
    console.log(`Right passphrase: vault opens, counts ${JSON.stringify(vault.counts())}`);
    try { Vault.open(file, passphrase + "-wrong"); console.log("Wrong passphrase: OPENED (BUG)"); process.exit(1); }
    catch { console.log("Wrong passphrase: authentication failed, as it must"); }
    const tampered = file + ".tampered.rizz";
    const text = fs.readFileSync(file, "utf8");
    const mid = Math.floor(text.length / 2);
    fs.writeFileSync(tampered, text.slice(0, mid) + (text[mid] === "r" ? "s" : "r") + text.slice(mid + 1));
    try { Vault.open(tampered, passphrase); console.log("Tampered copy: OPENED (BUG)"); process.exit(1); }
    catch { console.log("Tampered copy: authentication failed, the file protects itself"); }
    fs.unlinkSync(tampered);
    const copy = file + ".copy.rizz";
    fs.copyFileSync(file, copy);
    const reopened = Vault.open(copy, passphrase);
    console.log(`Offline copy reopen: counts ${JSON.stringify(reopened.counts())}, history intact, no network used`);
    fs.unlinkSync(copy);
  } else {
    console.log(`BloodVault: Solana tracker, alerts and mini indexer in one sealed .rizz file.

  init                          create vault
  watch add <address> [--label] watch a public wallet
  watch list
  rule add <address> --type any_move|sol_in_above|sol_out_above|balance_below|balance_above --threshold <SOL> [--cooldown <sec>]
  rule list
  sync [--limit N]              index live Blood Client data, fire rules, seal receipts
  feed [--limit N]              indexed events from the vault, offline
  alerts                        alert receipts from the vault, offline
  holders <mint>                Blood Client holders split: pools, locked, burned
  status                        vault counts, size, last slot
  verify                        wrong passphrase, tamper and offline copy proof

Passphrase: BLOODVAULT_PASSPHRASE env or --passphrase. File: --file or BLOODVAULT_FILE.`);
  }
}
main().catch((e) => { console.error(e.message); process.exit(1); });
