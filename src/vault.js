// Rizzbase V1 vault, byte compatible with the Rizzbase Blood SDK
// (github.com/Rizzbase/blood): Brainrot text encoding, AES 256 GCM,
// PBKDF2 HMAC SHA256 at 600000 iterations, 36 byte header as AAD.
// The same .rizz file opens in the Blood SDK, the Go engine and other SDKs.
import crypto from "node:crypto";
import fs from "node:fs";

const WORDS = ["rizz","skibidi","gyatt","sigma","ohio","aura","delulu","bussin","yeet","sus","based","slay","drip","mewing","goated","bet"];
const ITERATIONS = 600000;
const MAX_FILE_SIZE = 67108864;

export function encodeBrainrot(data) {
  const parts = [];
  for (const b of data) parts.push(WORDS[b >> 4], WORDS[b & 15]);
  return parts.join(" ") + "\n";
}

export function decodeBrainrot(text) {
  const tokens = text.split(/\s+/).filter(Boolean);
  if (tokens.length % 2 !== 0) throw new Error("InvalidFormat: expected pairs of words");
  const out = Buffer.alloc(tokens.length / 2);
  for (let i = 0; i < out.length; i++) {
    const hi = WORDS.indexOf(tokens[i * 2]);
    const lo = WORDS.indexOf(tokens[i * 2 + 1]);
    if (hi < 0 || lo < 0) throw new Error("InvalidFormat: invalid word");
    out[i] = (hi << 4) | lo;
  }
  return out;
}

function derive(passphrase, salt) {
  return crypto.pbkdf2Sync(passphrase, salt, ITERATIONS, 32, "sha256");
}

export function seal(plaintext, passphrase, salt = crypto.randomBytes(16), nonce = crypto.randomBytes(12)) {
  const header = Buffer.concat([Buffer.from([82, 73, 90, 90, 1, 1, 0, 0]), salt, nonce]);
  const cipher = crypto.createCipheriv("aes-256-gcm", derive(passphrase, salt), nonce);
  cipher.setAAD(header);
  const body = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
  return Buffer.concat([header, body]);
}

export function unseal(envelope, passphrase) {
  if (envelope.length < 52) throw new Error("InvalidFormat: file is truncated");
  if (envelope.subarray(0, 4).toString("latin1") !== "RIZZ") throw new Error("InvalidFormat: missing RIZZ header");
  if (envelope[4] !== 1 || envelope[5] !== 1 || envelope[6] !== 0 || envelope[7] !== 0)
    throw new Error("InvalidFormat: unsupported envelope");
  const header = envelope.subarray(0, 36);
  const decipher = crypto.createDecipheriv("aes-256-gcm", derive(passphrase, envelope.subarray(8, 24)), envelope.subarray(24, 36));
  decipher.setAAD(header);
  decipher.setAuthTag(envelope.subarray(envelope.length - 16));
  try {
    return Buffer.concat([decipher.update(envelope.subarray(36, envelope.length - 16)), decipher.final()]);
  } catch {
    throw new Error("AuthenticationFailed: wrong passphrase or tampered file");
  }
}

export class Vault {
  constructor(path, passphrase, project) {
    this.path = path;
    this.passphrase = passphrase;
    this.project = project;
  }
  static create(path, passphrase, name = "BloodVault") {
    if (!path.endsWith(".rizz")) throw new Error("project path must end in .rizz");
    if (!passphrase) throw new Error("passphrase must not be empty");
    if (fs.existsSync(path)) throw new Error(`AlreadyExists: ${path}`);
    const vault = new Vault(path, passphrase, {
      version: 1, name, createdAt: new Date().toISOString(), lobbies: {},
    });
    for (const c of ["wallets", "rules", "events", "alerts", "snapshots"]) vault.createCollection(c);
    vault.save();
    return vault;
  }
  static open(path, passphrase) {
    if (!passphrase) throw new Error("passphrase must not be empty");
    const text = fs.readFileSync(path, "utf8");
    if (text.length > MAX_FILE_SIZE) throw new Error("InvalidFormat: file exceeds 64 MiB limit");
    const project = JSON.parse(unseal(decodeBrainrot(text), passphrase).toString("utf8"));
    if (project.version !== 1 || typeof project.lobbies !== "object")
      throw new Error("InvalidFormat: unsupported project");
    return new Vault(path, passphrase, project);
  }
  save() {
    const text = encodeBrainrot(seal(Buffer.from(JSON.stringify(this.project), "utf8"), this.passphrase));
    if (text.length > MAX_FILE_SIZE) throw new Error("InvalidFormat: file exceeds 64 MiB limit");
    fs.writeFileSync(this.path, text);
  }
  lobbyId(name) {
    for (const [id, lobby] of Object.entries(this.project.lobbies))
      if (lobby.name === name) return id;
    return null;
  }
  createCollection(name) {
    if (this.lobbyId(name)) return this.lobbyId(name);
    const id = crypto.randomBytes(8).toString("hex");
    this.project.lobbies[id] = { id, name, createdAt: new Date().toISOString(), yaps: {} };
    return id;
  }
  put(collection, id, data) {
    const lid = this.createCollection(collection);
    this.project.lobbies[lid].yaps[id] = data;
  }
  get(collection, id) {
    const lid = this.lobbyId(collection);
    return lid ? this.project.lobbies[lid].yaps[id] ?? null : null;
  }
  list(collection) {
    const lid = this.lobbyId(collection);
    if (!lid) return [];
    return Object.entries(this.project.lobbies[lid].yaps)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, data]) => ({ id, data }));
  }
  counts() {
    const out = {};
    for (const lobby of Object.values(this.project.lobbies))
      out[lobby.name] = Object.keys(lobby.yaps).length;
    return out;
  }
}
