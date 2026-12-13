"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { Game, cardKind } = require("../lib/game");
const { cards, artwork } = require("../public/cards");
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
    const hands = game.players.flatMap(player => player.hand.map(cardKind));
    const deck = game.deck.map(cardKind);
    assert.ok(game.players.every(player => player.hand.length === 8 && cardKind(player.hand[0]) === "defuse"));
    assert.equal(hands.includes("bomb"), false);
    assert.equal(deck.filter(kind => kind === "bomb").length, count - 1);
    const all = hands.concat(deck);
    assert.equal(all.filter(kind => kind === "defuse").length, 6);
    assert.equal(all.length, 49 + count - 1);
    for (const kind of ["moon", "comet", "planet", "star"]) {
      assert.equal(all.filter(card => card === kind).length, 4);
    }
  }
});

test("any seat can start and turns advance clockwise from the selected seat", () => {
  for (let count = 2; count <= 5; count++) {
    const names = Array.from({ length: count }, (_, seat) => `Giocatore ${seat}`);
    for (let first = 0; first < count; first++) {
      const game = new Game(names, limit => first % limit);
      game.deck = Array(count).fill("skip");

      for (let offset = 0; offset < count; offset++) {
        const seat = (first + offset) % count;
        assert.equal(game.seat, seat);
        apply(game, seat, "draw");
      }
      assert.equal(game.seat, first);
    }
  }
});

test("the full deck has 37 distinct illustrations outside the pair types", () => {
  const game = new Game(["Ada", "Luca", "Mia", "Elia", "Nico"]);
  const deck = game.players.flatMap(player => player.hand).concat(game.deck);
  const illustrated = deck.filter(instance => !cards[cardKind(instance)].special);
  assert.equal(illustrated.length, 37);
  assert.equal(new Set(illustrated).size, 37);
  const tiles = illustrated.map(instance => {
    const [kind, index] = instance.split(":");
    const { file, x, y } = artwork(kind, Number(index));
    return `${file}:${x}:${y}`;
  });
  assert.equal(new Set(tiles).size, 37);
});

test("each pair type has two copies of each half of a single scene", () => {
  const game = new Game(["Ada", "Luca", "Mia", "Elia", "Nico"]);
  const deck = game.players.flatMap(player => player.hand).concat(game.deck);
  for (const kind of ["moon", "comet", "planet", "star"]) {
    const pairCards = deck.filter(instance => cardKind(instance) === kind);
    const panels = pairCards.map(instance => artwork(kind, Number(instance.split(":")[1])));
    assert.equal(new Set(pairCards).size, 4);
    assert.equal(new Set(panels.map(panel => panel.file)).size, 1);
    assert.deepEqual(panels.map(panel => panel.x).sort((a, b) => a - b), [0, 0, 100, 100]);
    assert.ok(panels.every(panel => panel.size === "200% 100%"));
  }
});

test("a pair prefers the complementary half but can still play two copies of the same half", () => {
  const game = fixture();
  game.players[0].hand = ["moon:0", "moon:2", "moon:3", "comet:1"];
  apply(game, 0, "play", { index: 1, target: 1 });
  assert.deepEqual(game.discard, ["moon:2", "moon:3"]);
  assert.equal(game.view(1).pending.kind, "moon");
  assert.deepEqual(game.players[0].hand, ["moon:0", "comet:1"]);

  const matching = fixture();
  matching.players[0].hand = ["moon:0", "moon:2"];
  apply(matching, 0, "play", { index: 0, target: 1 });
  assert.deepEqual(matching.discard, ["moon:0", "moon:2"]);
  matching.resolve();
  assert.equal(matching.phase, "steal");
});

test("a chosen illustration follows its card through transfers, discards and defusing", () => {
  const game = fixture();
  game.players[0].hand = ["favor:3", "defuse:5"];
  game.players[1].hand = ["skip:1", "skip:3"];

  apply(game, 0, "play", { index: 0, target: 1 });
  assert.equal(game.view(1).topDiscardArt, 3);
  assert.equal(game.phase, "favor");
  apply(game, 1, "give", { index: 1 });
  assert.deepEqual(game.view(0).handArt, [5, 3]);
  assert.deepEqual(game.view(1).handArt, [1]);

  game.deck.unshift("bomb:2");
  apply(game, 0, "draw");
  assert.equal(game.view(1).drawnBombArt, 2);
  apply(game, 0, "defuse");
  assert.equal(game.deck[0], "bomb:2");
  assert.equal(game.view(1).topDiscardArt, 5);
});

test("table events synchronize a draw and transfer without exposing the private cards", () => {
  const game = fixture();
  game.deck = ["future:4", "bomb"];
  apply(game, 0, "draw");
  assert.deepEqual(game.view(1).tableEvents, [{ sequence: 1, type: "draw", seat: 0 }]);
  assert.ok(game.view(0).hand.includes("future"));
  assert.equal(game.view(0).handArt.at(-1), 4);
  assert.equal(game.view(1).players[0].hand, undefined);

  game.players[1].hand = ["favor:3"];
  apply(game, 1, "play", { index: 0, target: 2 });
  apply(game, 0, "pass");
  apply(game, 2, "give", { index: 0 });
  assert.deepEqual(game.view(0).tableEvents.slice(1), [
    { sequence: 2, type: "play", seat: 1, kind: "favor", art: [3] },
    { sequence: 3, type: "favor", from: 1, to: 2 },
    { sequence: 4, type: "transfer", from: 2, to: 1, reason: "favor" },
  ]);
});

test("the public animation history survives serialized rooms and stays bounded", () => {
  const original = JSON.parse(JSON.stringify(fixture()));
  delete original.tableEvents;
  const restored = Game.restore(original);
  assert.deepEqual(restored.view(0).tableEvents, []);

  for (let index = 0; index < 21; index++) restored.recordTableEvent("draw", { seat: index % 3 });
  const replayed = Game.restore(JSON.parse(JSON.stringify(restored)));
  replayed.recordTableEvent("bomb", { seat: 0, art: 2 });
  const events = replayed.view(2).tableEvents;
  assert.equal(events.length, 16);
  assert.equal(events[0].sequence, 7);
  assert.deepEqual(events.at(-1), { sequence: 22, type: "bomb", seat: 0, art: 2 });
});

test("No! cancels an attack and can itself be cancelled by another No!", () => {
  const cancelled = fixture();
  apply(cancelled, 0, "play", { index: 0 });
  apply(cancelled, 1, "counter");
  assert.equal(cancelled.pending.counters, 1);
  assert.equal(cancelled.view(1).pending.canReact, false);
  apply(cancelled, 0, "pass");
  assert.equal(cancelled.phase, "turn");
  assert.equal(cancelled.seat, 0);
  assert.equal(cancelled.turns, 1);

  const game = fixture();
  game.players[1].hand.push("no:1");
  game.players[2].hand.push("no:2");
  apply(game, 0, "play", { index: 0 });
  apply(game, 2, "pass");
  apply(game, 1, "counter");
  assert.equal(game.view(1).pending.canReact, false);
  assert.equal(game.apply(1, { move: "counter" }, Date.now()), false);

  const saved = JSON.parse(JSON.stringify(game));
  delete saved.pending.counterSeat;
  const restored = Game.restore(saved);
  assert.equal(restored.view(1).pending.canReact, false);
  assert.equal(restored.view(0).pending.canReact, true);
  assert.equal(restored.view(2).pending.canReact, true);
  apply(restored, 0, "counter");
  assert.equal(restored.view(1).pending.canReact, true);
  apply(restored, 1, "pass");
  apply(restored, 2, "pass");
  assert.equal(restored.seat, 1);
  assert.equal(restored.turns, 2);
  apply(restored, 1, "play", { index: 0 });
  apply(restored, 2, "pass");
  assert.equal(restored.seat, 1);
  assert.equal(restored.turns, 1);
});

test("only other players holding No! can respond, and the last eligible pass settles the card", () => {
  const game = fixture();
  apply(game, 0, "play", { index: 0 });

  const author = game.view(0).pending;
  assert.equal(author.canReact, false);
  assert.equal(author.expires, undefined);
  assert.equal(game.apply(0, { move: "pass" }, Date.now()), false);
  assert.equal(game.apply(0, { move: "counter" }, Date.now()), false);

  const guest = game.view(2).pending;
  assert.equal(guest.canReact, false);
  assert.equal(guest.expires, undefined);
  assert.equal("remaining" in guest, false);
  assert.equal(game.apply(2, { move: "pass" }, Date.now()), false);
  assert.equal(game.apply(2, { move: "counter" }, Date.now()), false);

  const eligible = game.view(1).pending;
  assert.equal(eligible.canReact, true);
  assert.ok(Number.isFinite(eligible.expires));
  apply(game, 1, "pass");
  assert.equal(game.pending, null);
  assert.equal(game.phase, "turn");
  assert.equal(game.seat, 1);
  assert.equal(game.turns, 2);
});

test("if only the author holds No!, the action resolves immediately", () => {
  const game = fixture();
  game.players[0].hand = ["skip", "no"];
  game.players[1].hand = ["defuse"];
  apply(game, 0, "play", { index: 0 });
  assert.equal(game.pending, null);
  assert.equal(game.phase, "turn");
  assert.equal(game.seat, 1);
  assert.deepEqual(game.view(0).hand, ["no"]);
  assert.deepEqual(game.tableEvents.map(event => event.type), ["play", "skip"]);
});

test("forecast is private and ordered, favour transfers the chosen card and pairs transfer a hidden position", () => {
  const game = fixture();
  apply(game, 0, "play", { index: 5 });
  game.resolve();
  assert.deepEqual(game.view(0).forecast, ["bomb", "star", "favor"]);
  assert.equal(game.view(1).forecast, undefined);
  assert.equal(game.view(1).forecastArt, undefined);
  assert.equal(game.view(0).deck, undefined);
  apply(game, 0, "hide-future");
  assert.deepEqual(game.deck, ["bomb", "star", "favor", "bomb"]);

  apply(game, 0, "play", { index: 2, target: 1 });
  game.resolve();
  assert.equal(game.apply(0, { move: "give", index: 0 }, Date.now()), false);
  apply(game, 1, "give", { index: 1 });
  assert.equal(game.players[0].hand.at(-1), "skip");
  assert.deepEqual(game.players[1].hand, ["no", "defuse"]);

  game.players[1].hand[1] = "defuse:4";
  apply(game, 0, "play", { index: 2, target: 1 });
  game.resolve();
  assert.equal(game.phase, "steal");
  assert.equal(game.view(0).players[1].hand, undefined);
  assert.equal(game.view(0).tableEvents.at(-1).card, undefined);
  apply(game, 0, "steal", { index: 0 });
  assert.equal(game.players[0].hand.at(-1), "defuse:4");
  assert.deepEqual(game.players[1].hand, ["no"]);

  const saved = Game.restore(JSON.parse(JSON.stringify(game)));
  const transfer = { sequence: 7, type: "transfer", from: 1, to: 0, reason: "steal" };
  assert.deepEqual(saved.view(2).tableEvents.at(-1), transfer);
  for (const seat of [0, 1]) {
    assert.deepEqual(saved.view(seat).tableEvents.at(-1), { ...transfer, card: { kind: "defuse", art: 4 } });
  }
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
  game.players[1].hand = ["no"];
  game.match = room.version + 1;
  game.play(0, null, Date.now() - 30000);
  assert.equal(game.phase, "reaction");
  room.game = game;
  assert.equal(await store.write(code, original, JSON.stringify(room)), true);

  const [first, second] = await Promise.all([authA, authB].map(token =>
    roomRequest(store, { action: "sync", code }, token)));
  assert.equal(first.room.game.seat, 1);
  assert.equal(first.room.game.turns, 2);
  assert.equal(first.room.game.step, second.room.game.step);
  assert.equal(first.room.version, second.room.version);
});
