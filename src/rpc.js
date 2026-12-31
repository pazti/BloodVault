// Blood Client hosted endpoints, read only. No keys, no signing, no sending.
export const RPC_URL = process.env.BLOODVAULT_RPC || "https://node.bloodclient.app/state/rpc";
export const WS_URL = process.env.BLOODVAULT_WS || "wss://node.bloodclient.app/state/ws";
export const HOLDERS_URL = process.env.BLOODVAULT_HOLDERS || "https://node.bloodclient.app/state/holders";

let nextId = 1;
export async function rpc(method, params = [], fetchImpl = fetch) {
  const res = await fetchImpl(RPC_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
  });
  if (!res.ok) throw new Error(`Blood Client RPC HTTP ${res.status}`);
  const body = await res.json();
  if (body.error) {
    const err = new Error(`Blood Client RPC ${body.error.code}: ${body.error.message}`);
    err.code = body.error.code; // -32016 means stale or unknown, never guessed
    throw err;
  }
  return body.result;
}

export const getSlot = () => rpc("getSlot");
export const getBalance = (address) => rpc("getBalance", [address]);
export const getSignatures = (address, limit = 10) =>
  rpc("getSignaturesForAddress", [address, { limit }]);
export const getTransaction = (signature) =>
  rpc("getTransaction", [signature, { maxSupportedTransactionVersion: 0, encoding: "jsonParsed" }]);

export async function getHolders(mint, fetchImpl = fetch) {
  const res = await fetchImpl(`${HOLDERS_URL}/${mint}`);
  if (!res.ok) throw new Error(`Blood Client holders HTTP ${res.status}`);
  return res.json();
}
