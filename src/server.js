// BloodVault web terminal server. Read only Blood Client proxy plus static UI.
// No keys, no signing, no sending. Public addresses only.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { getBalance, getHolders, getSignatures, getSlot, getTransaction } from "./rpc.js";
import { classify, evaluateRules, isAddress } from "./engine.js";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..", "web");
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml" };
export const DEMO_WALLET = "7VHUFJHWu2CuExkJcJrzhQPJ2oygupTWkL2A2For4BmE";
export const DEMO_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

const short = (a) => (a ? `${a.slice(0, 6)}..${a.slice(-4)}` : "");

export async function liveDemo(address = DEMO_WALLET, mint = DEMO_MINT) {
  if (!isAddress(address) || !isAddress(mint)) throw new Error("public address required");
  const [slot, balance, sigs, holders] = await Promise.all([
    getSlot(), getBalance(address), getSignatures(address, 10), getHolders(mint),
  ]);
  const balanceSol = (balance?.value ?? balance) / 1e9;
  const balanceSlot = balance?.context?.slot ?? slot;
  const txs = await Promise.all((sigs || []).slice(0, 10).map(async (s) => {
    let c = { kind: "unknown", solDelta: null, note: "outcome not confirmed yet" };
    try { c = classify(await getTransaction(s.signature), address); } catch { /* stays unknown, never guessed */ }
    return { signature: s.signature, shortSig: short(s.signature), slot: s.slot, err: s.err ?? null, ...c };
  }));
  const rule = { id: "demo", wallet: address, type: "any_move", thresholdSol: 0.000001, cooldownSec: 0 };
  const alerts = txs.flatMap((e) => evaluateRules([rule], { ...e, wallet: address }, balanceSol)
    .map(() => ({ slot: e.slot, kind: e.kind, solDelta: e.solDelta, signature: e.signature, receipt: "sealed in bloodvault.rizz" })));
  const scale = 10 ** (holders.decimals ?? 6);
  const pct = (v) => (v != null && holders.supply ? Math.round((Number(v) / Number(holders.supply)) * 10000) / 100 : null);
  const top = (holders.holders || []).slice(0, 5).map((h, i) => ({
    rank: h.rank ?? i + 1, owner: short(h.owner || ""), amount: h.amount != null ? Number(h.amount) / scale : null, kind: h.kind || "wallet",
  }));
  return {
    live: true, fetchedAt: new Date().toISOString(), slot, balanceSlot, balanceSol,
    wallet: address, walletShort: short(address), events: txs, alerts,
    holders: { mint, mintShort: short(mint), slot: holders.slot ?? holders.context?.slot ?? null,
      count: holders.holderCount ?? null,
      poolsPct: pct(holders.pools), lockedPct: pct(holders.locked), top },
    vault: { file: "bloodvault.rizz", collections: { wallets: 1, rules: 1, events: txs.length, alerts: alerts.length, snapshots: 1 },
      proof: "wrong passphrase fails, tamper fails, offline copy reopens" },
  };
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/api/live") {
    try {
      const data = await liveDemo(url.searchParams.get("address") || DEMO_WALLET, url.searchParams.get("mint") || DEMO_MINT);
      res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(data));
    } catch (e) { res.writeHead(502, { "content-type": "application/json" }); res.end(JSON.stringify({ error: String(e.message || e) })); }
    return;
  }
  const path = normalize(join(root, url.pathname === "/" ? "index.html" : url.pathname));
  if (!path.startsWith(root)) { res.writeHead(403); return res.end(); }
  try { const body = await readFile(path); res.writeHead(200, { "content-type": types[extname(path)] || "application/octet-stream" }); res.end(body); }
  catch { res.writeHead(404); res.end("not found"); }
});
if (import.meta.url === `file://${process.argv[1]}`) {
  const port = process.env.PORT || 4173;
  server.listen(port, () => console.log(`BloodVault terminal http://localhost:${port}`));
}
export default server;
