// Index and alert engine. Pure functions where possible so tests run offline.
export const LAMPORTS_PER_SOL = 1_000_000_000;
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const isAddress = (a) => typeof a === "string" && BASE58.test(a);

// Classify one transaction for a watched wallet from pre/post balances.
// Unknown outcomes stay unknown: meta null or missing balances never
// become a fake success.
export function classify(tx, address) {
  if (!tx || !tx.meta) return { kind: "unknown", solDelta: null, note: "outcome not confirmed yet" };
  const keys = (tx.transaction?.message?.accountKeys || []).map((k) => (typeof k === "string" ? k : k.pubkey));
  const i = keys.indexOf(address);
  if (i < 0 || tx.meta.preBalances?.[i] == null || tx.meta.postBalances?.[i] == null)
    return { kind: "unknown", solDelta: null, note: "balances unavailable" };
  const solDelta = (tx.meta.postBalances[i] - tx.meta.preBalances[i]) / LAMPORTS_PER_SOL;
  const failed = tx.meta.err != null;
  const kind = failed ? "failed" : solDelta > 0 ? "sol_in" : solDelta < 0 ? "sol_out" : "touch";
  const counterparties = keys.filter((k) => k !== address).slice(0, 4);
  return { kind, solDelta, counterparties, feeLamports: tx.meta.fee ?? null };
}

// Rules are data: { id, wallet, type, thresholdSol, cooldownSec, lastFiredAt }
// Types: any_move, sol_in_above, sol_out_above, balance_below, balance_above
export function evaluateRules(rules, event, balanceSol, now = Date.now()) {
  const fired = [];
  for (const rule of rules) {
    if (rule.wallet !== event.wallet) continue;
    if (rule.lastFiredAt && now - rule.lastFiredAt < (rule.cooldownSec || 0) * 1000) continue;
    const d = event.solDelta;
    let hit = false;
    if (rule.type === "any_move") hit = d != null && Math.abs(d) >= (rule.thresholdSol || 0);
    if (rule.type === "sol_in_above") hit = d != null && d >= rule.thresholdSol;
    if (rule.type === "sol_out_above") hit = d != null && d <= -rule.thresholdSol;
    if (rule.type === "balance_below") hit = balanceSol != null && balanceSol < rule.thresholdSol;
    if (rule.type === "balance_above") hit = balanceSol != null && balanceSol > rule.thresholdSol;
    if (hit) fired.push(rule);
  }
  return fired;
}

export function eventId(wallet, signature) {
  return `${wallet.slice(0, 8)}:${signature.slice(0, 32)}`;
}
