"use strict";

const { randomInt, randomBytes, createHash } = require("node:crypto");
const { Game } = require("./game");

const CODE_CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const CODE_PATTERN = /^[2-9A-HJ-NP-Z]{7}$/;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const MAX_RETRIES = 6;

class RoomError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function fail(status, message) {
  throw new RoomError(status, message);
}

function hash(token) {
  return createHash("sha256").update(token).digest("hex");
}

function playerName(value) {
  const name = typeof value === "string" ? value.trim().replace(/\s+/gu, " ") : "";
  if (name.length < 1 || name.length > 24 || /\p{Cc}/u.test(name)) {
    fail(400, "Inserisci un nome di massimo 24 caratteri.");
  }
  return name;
}

function newMember(name) {
  const token = randomBytes(32).toString("base64url");
  return { token, member: { name, key: hash(token) } };
}

function view(room, seat) {
  return {
    code: room.code, version: room.version, self: seat, host: seat === 0,
    members: room.members.map(({ name }) => name), now: Date.now(),
    game: room.game ? Game.restore(room.game).view(seat) : null,
  };
}

async function create(store, input) {
  const { token, member } = newMember(playerName(input.name));
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const code = Array.from({ length: 7 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
    const room = { code, version: 1, members: [member], game: null };
    if (await store.create(code, JSON.stringify(room))) return { token, room: view(room, 0) };
  }
  fail(503, "Non riesco a creare una stanza. Riprova tra poco.");
}

async function roomRequest(store, input, auth = "") {
  if (!input || typeof input !== "object" || Array.isArray(input)) fail(400, "Richiesta non valida.");
  const action = input.action;
  if (action === "create") return create(store, input);
  const code = typeof input.code === "string" ? input.code.trim().toUpperCase() : "";
  if (!CODE_PATTERN.test(code)) fail(400, "Inserisci un codice stanza di 7 caratteri.");

  const isJoin = action === "join";
  const join = isJoin ? newMember(playerName(input.name)) : null;
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!isJoin && !TOKEN_PATTERN.test(token)) fail(401, "Sessione scaduta. Rientra nella stanza.");
  const playerKey = isJoin ? null : hash(token);

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const original = await store.read(code);
    if (!original) fail(404, "Stanza non trovata o scaduta.");
    const room = JSON.parse(original);
    if (!room.members.length) fail(404, "Questa stanza è chiusa.");
    let seat = room.members.findIndex(member => member.key === playerKey);
    if (!isJoin && seat < 0) fail(401, "La sessione non appartiene a questa stanza.");
    let game = room.game ? Game.restore(room.game) : null;
    const now = Date.now();
    if (game?.phase === "reaction" && (!game.hasReactions || game.pending.expires <= now)) {
      game.resolve();
      room.game = game;
      room.version++;
      if (!await store.write(code, original, JSON.stringify(room))) continue;
      if (action === "sync") return { room: view(room, seat) };
      continue;
    }

    switch (action) {
      case "sync":
        return { room: view(room, seat) };
      case "join":
        if (game) fail(409, "La partita è già iniziata.");
        if (room.members.length >= 5) fail(409, "La stanza è al completo.");
        if (room.members.some(member => member.name.toLocaleLowerCase("it") === join.member.name.toLocaleLowerCase("it"))) {
          fail(409, "Quel nome è già in uso nella stanza.");
        }
        seat = room.members.push(join.member) - 1;
        break;
      case "leave":
        if (game && game.phase !== "won") fail(409, "La partita è in corso.");
        if (game?.phase === "won") game = null;
        room.members.splice(seat, 1);
        break;
      case "start":
        if (seat !== 0 || game || room.members.length < 2) fail(409, "Servono l’host e almeno due giocatori per iniziare.");
        game = new Game(room.members.map(member => member.name));
        game.match = room.version + 1;
        break;
      case "rematch":
        if (seat !== 0 || game?.phase !== "won") fail(409, "Solo l’host può riaprire la sala dopo la partita.");
        game = null;
        break;
      case "move":
        if (!game || input.match !== game.match || input.step !== game.step) fail(409, "Il tavolo è cambiato. Controlla la mossa e riprova.");
        if (!game.apply(seat, input, now)) fail(409, "Questa mossa non è disponibile.");
        break;
      default:
        fail(400, "Azione sconosciuta.");
    }

    room.game = game;
    room.version++;
    if (!await store.write(code, original, JSON.stringify(room))) continue;
    if (action === "leave") return { left: true };
    return isJoin ? { token: join.token, room: view(room, seat) } : { room: view(room, seat) };
  }
  fail(409, "Il tavolo si sta aggiornando. Riprova.");
}

module.exports = { roomRequest, RoomError };
