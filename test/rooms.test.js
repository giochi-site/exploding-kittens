"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { Game } = require("../lib/game");
const { roomRequest } = require("../lib/room");
const { memoryStore } = require("../lib/store");

function fixture() {
  const game = new Game(["Ada", "Luca", "Mia"], () => 0);
  game.players[0].hand = ["attack", "skip", "favor", "moon", "moon", "future", "no", "shuffle"];
  game.players[1].hand = ["no", "skip", "defuse"];
  game.players[2].hand = ["defuse"];
  game.deck = ["bomb", "star", "favor", "bomb"];
  return game;
}

function apply(game, seat, move, fields = {}) {
  assert.equal(game.apply(seat, { move, ...fields }, Date.now()), true);
}

test("the starting hands and deck conserve the expected cards for 2–5 players", () => {
  for (let count = 2; count <= 5; count++) {
    const game = new Game(Array.from({ length: count }, (_, seat) => `Giocatore ${seat}`));
    const hands = game.players.flatMap(player => player.hand);
    assert.ok(game.players.every(player => player.hand.length === 8 && player.hand[0] === "defuse"));
    assert.equal(hands.includes("bomb"), false);
    assert.equal(game.deck.filter(kind => kind === "bomb").length, count - 1);
    const all = hands.concat(game.deck);
    assert.equal(all.filter(kind => kind === "defuse").length, 6);
    assert.equal(all.length, 49 + count - 1);
    for (const kind of ["moon", "comet", "planet", "star"]) {
      assert.equal(all.filter(card => card === kind).length, 4);
    }
  }
});

test("No! cancels an attack and can itself be cancelled by another No!", () => {
  const cancelled = fixture();
  apply(cancelled, 0, "play", { index: 0 });
  apply(cancelled, 1, "counter");
  assert.equal(cancelled.pending.counters, 1);
  apply(cancelled, 0, "pass");
  apply(cancelled, 1, "pass");
  apply(cancelled, 2, "pass");
  assert.equal(cancelled.phase, "turn");
  assert.equal(cancelled.seat, 0);
  assert.equal(cancelled.turns, 1);

  const restored = fixture();
  apply(restored, 0, "play", { index: 0 });
  apply(restored, 1, "counter");
  apply(restored, 0, "counter");
  restored.resolve();
  assert.equal(restored.seat, 1);
  assert.equal(restored.turns, 2);
  apply(restored, 1, "play", { index: 0 });
  restored.resolve();
  assert.equal(restored.seat, 1);
  assert.equal(restored.turns, 1);
});

test("forecast is private and ordered, favour transfers the chosen card and pairs transfer a hidden position", () => {
  const game = fixture();
  apply(game, 0, "play", { index: 5 });
  game.resolve();
  assert.deepEqual(game.view(0).forecast, ["bomb", "star", "favor"]);
  assert.equal(game.view(1).forecast, undefined);
  assert.equal(game.view(0).deck, undefined);
  apply(game, 0, "hide-future");
  assert.deepEqual(game.deck, ["bomb", "star", "favor", "bomb"]);

  apply(game, 0, "play", { index: 2, target: 1 });
  game.resolve();
  assert.equal(game.apply(0, { move: "give", index: 0 }, Date.now()), false);
  apply(game, 1, "give", { index: 1 });
  assert.equal(game.players[0].hand.at(-1), "skip");
  assert.deepEqual(game.players[1].hand, ["no", "defuse"]);

  apply(game, 0, "play", { index: 2, target: 1 });
  game.resolve();
  assert.equal(game.phase, "steal");
  assert.equal(game.view(0).players[1].hand, undefined);
  apply(game, 0, "steal", { index: 0 });
  assert.equal(game.players[0].hand.at(-1), "defuse");
  assert.deepEqual(game.players[1].hand, ["no"]);
});

test("shuffle changes order, defusing saves the player and the last survivor wins", () => {
  const game = fixture();
  apply(game, 0, "play", { index: 7 });
  game.resolve();
  assert.deepEqual(game.deck, ["star", "favor", "bomb", "bomb"]);
  game.deck = ["bomb", "bomb", "star", "favor"];
  game.players[0].hand.push("defuse");
  apply(game, 0, "draw");
  apply(game, 0, "defuse");
  assert.equal(game.deck.filter(kind => kind === "bomb").length, 2);
  assert.equal(game.players[0].hand.includes("defuse"), false);
  assert.equal(game.players[0].alive, true);
  game.players[1].hand = [];
  apply(game, 1, "draw");
  assert.equal(game.players[1].alive, false);
  apply(game, 2, "draw");
  apply(game, 2, "eliminate");
  assert.equal(game.winner, 0);
  assert.equal(game.phase, "won");
});

test("room authorization, separate hands and concurrent draws", async () => {
  const store = memoryStore();
  const ada = await roomRequest(store, { action: "create", name: "Ada" });
  const { code } = ada.room;
  const luca = await roomRequest(store, { action: "join", name: "Luca", code });
  const authA = `Bearer ${ada.token}`;
  const authB = `Bearer ${luca.token}`;
  await assert.rejects(roomRequest(store, { action: "start", code }, authB), { status: 409 });
  const { room: started } = await roomRequest(store, { action: "start", code }, authA);
  const { room: remote } = await roomRequest(store, { action: "sync", code }, authB);
  assert.equal(started.game.hand.length, 8);
  assert.equal(remote.game.hand.length, 8);
  assert.equal(started.game.players[1].hand, undefined);
  assert.equal(remote.game.players[0].hand, undefined);
  assert.equal("token" in remote, false);
  assert.equal(remote.game.deckCount, 34);
  await assert.rejects(roomRequest(store, { action: "sync", code }), { status: 401 });
  const active = started.game.seat === 0 ? authA : authB;
  const observer = started.game.seat === 0 ? authB : authA;
  const draw = { action: "move", code, move: "draw", step: started.game.step, match: started.game.match };
  await assert.rejects(roomRequest(store, draw, observer), { status: 409 });
  const attempts = await Promise.allSettled([roomRequest(store, draw, active), roomRequest(store, draw, active)]);
  assert.equal(attempts.filter(result => result.status === "fulfilled").length, 1);
  const after = await roomRequest(store, { action: "sync", code }, observer);
  assert.equal(after.room.game.deckCount, 33);
  assert.equal(after.room.game.step, started.game.step + 1);
});

test("an expired reaction resolves once, even with simultaneous sync requests", async () => {
  const store = memoryStore();
  const ada = await roomRequest(store, { action: "create", name: "Ada" });
  const { code } = ada.room;
  const luca = await roomRequest(store, { action: "join", name: "Luca", code });
  const authA = `Bearer ${ada.token}`;
  const authB = `Bearer ${luca.token}`;
  const original = await store.read(code);
  const room = JSON.parse(original);
  const game = new Game(["Ada", "Luca"], () => 0);
  game.player.hand = ["attack"];
  game.match = room.version + 1;
  game.play(0, null, Date.now() - 30000);
  room.game = game;
  assert.equal(await store.write(code, original, JSON.stringify(room)), true);

  const [first, second] = await Promise.all([authA, authB].map(token =>
    roomRequest(store, { action: "sync", code }, token)));
  assert.equal(first.room.game.seat, 1);
  assert.equal(first.room.game.turns, 2);
  assert.equal(first.room.game.step, second.room.game.step);
  assert.equal(first.room.version, second.room.version);
});
