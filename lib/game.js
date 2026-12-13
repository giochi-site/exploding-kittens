"use strict";

const { randomInt } = require("node:crypto");
const { cards, artwork } = require("../public/cards");
const REACTION_MS = 15000;
const TABLE_EVENT_LIMIT = 16;

function cardKind(instance) {
  return instance?.split(":")[0];
}

function cardArt(instance) {
  const variant = instance?.split(":")[1];
  return variant === undefined ? null : Number(variant);
}

function copies(kind) {
  return Array.from({ length: cards[kind].count }, (_, index) => `${kind}:${index}`);
}

function shuffle(items, random) {
  for (let index = items.length - 1; index > 0; index--) {
    const other = random(index + 1);
    [items[index], items[other]] = [items[other], items[index]];
  }
  return items;
}

class Game {
  constructor(names, random = randomInt) {
    this.random = random;
    this.discard = [];
    this.tableEvents = [];
    this.pending = null;
    this.choice = null;
    this.seat = random(names.length);
    this.turns = 1;
    this.round = 1;
    this.step = 1;
    this.phase = "turn";

    const defuses = shuffle(copies("defuse"), random);
    const startingDefuses = defuses.splice(0, names.length);
    const deck = Object.keys(cards)
      .filter(kind => kind !== "bomb" && kind !== "defuse")
      .flatMap(copies)
      .concat(defuses);
    shuffle(deck, random);
    this.players = names.map((name, seat) => ({
      name, alive: true, hand: [startingDefuses[seat], ...deck.splice(0, 7)],
    }));
    const bombs = shuffle(copies("bomb"), random).slice(0, names.length - 1);
    this.deck = shuffle(deck.concat(bombs), random);
    this.message = `Il sorteggio ha scelto ${this.player.name} per il primo turno.`;
  }

  static restore(state) {
    const game = Object.assign(Object.create(Game.prototype), state, { random: randomInt });
    if (game.pending?.counters && game.pending.counterSeat === undefined) {
      const lastEvent = game.tableEvents?.at(-1);
      if (lastEvent?.type === "counter") {
        game.pending = { ...game.pending, counterSeat: lastEvent.seat };
      }
    }
    return game;
  }

  get player() { return this.players[this.seat]; }
  get activeCount() { return this.players.filter(player => player.alive).length; }
  get targets() {
    return this.players.flatMap((player, index) =>
      index !== this.seat && player.alive && player.hand.length ? [index] : []);
  }

  canReact(seat) {
    if (this.phase !== "reaction") return false;
    const player = this.players[seat];
    const { counters, counterSeat, passed } = this.pending;
    const playedBy = counters ? counterSeat : this.seat;
    return seat !== playedBy && player.alive &&
      !passed.includes(seat) && player.hand.some(instance => cardKind(instance) === "no");
  }

  get hasReactions() {
    return this.players.some((_, seat) => this.canReact(seat));
  }

  setPhase(phase) {
    this.phase = phase;
    this.step++;
  }

  recordTableEvent(type, fields) {
    const events = this.tableEvents ??= [];
    events.push({ sequence: (events.at(-1)?.sequence ?? 0) + 1, type, ...fields });
    if (events.length > TABLE_EVENT_LIMIT) events.shift();
  }

  finishTurn(nextTurns = 0) {
    if (!nextTurns && this.player.alive && this.turns > 1) {
      this.turns--;
    } else {
      do {
        this.seat = (this.seat + 1) % this.players.length;
      } while (!this.player.alive);
      this.turns = nextTurns || 1;
    }
    this.round++;
    this.setPhase("turn");
  }

  discardAt(seat, index) {
    const hand = this.players[seat].hand;
    const [instance] = hand.splice(index, 1);
    this.discard.push(instance);
    return instance;
  }

  play(index, target, now) {
    const hand = this.player.hand;
    const chosen = hand[index];
    const kind = cardKind(chosen);
    if (!kind || ["bomb", "defuse", "no"].includes(kind)) return false;
    if (cards[kind].special && hand.filter(instance => cardKind(instance) === kind).length < 2) return false;
    const targetsPlayer = kind === "favor" || cards[kind].special;
    if (targetsPlayer && !this.targets.includes(target)) return false;
    this.discardAt(this.seat, index);
    const playedArt = [cardArt(chosen)];
    if (cards[kind].special) {
      const half = artwork(kind, cardArt(chosen)).x;
      const otherHalf = hand.findIndex(instance =>
        cardKind(instance) === kind && artwork(kind, cardArt(instance)).x !== half);
      const partner = this.discardAt(this.seat, otherHalf >= 0 ? otherHalf : hand.findIndex(instance => cardKind(instance) === kind));
      playedArt.push(cardArt(partner));
    }
    this.recordTableEvent("play", { seat: this.seat, kind, art: playedArt });
    this.pending = {
      kind, target: targetsPlayer ? target : null, counters: 0,
      passed: [], expires: now + REACTION_MS,
    };
    this.message = `${this.player.name} gioca ${cards[kind].special ? "una coppia di " : ""}${cards[kind].name}.`;
    this.setPhase("reaction");
    if (!this.hasReactions) this.resolve();
    return true;
  }

  respond(seat, useCard, now) {
    if (!this.canReact(seat)) return false;
    const player = this.players[seat];
    if (useCard) {
      const index = player.hand.findIndex(instance => cardKind(instance) === "no");
      const counter = this.discardAt(seat, index);
      this.recordTableEvent("counter", { seat, art: cardArt(counter) });
      this.pending.counters++;
      this.pending.counterSeat = seat;
      this.pending.passed = [];
      this.pending.expires = now + REACTION_MS;
      this.message = `${player.name} ha giocato No!`;
      this.step++;
    } else {
      this.pending.passed.push(seat);
    }
    if (!this.hasReactions) this.resolve();
    return true;
  }

  resolve() {
    const { kind, target, counters } = this.pending;
    this.pending = null;
    if (counters % 2) {
      this.message = `No! annulla ${cards[kind].name}.`;
      this.setPhase("turn");
      return;
    }
    const from = this.seat;
    switch (kind) {
      case "attack":
        this.finishTurn(2);
        this.recordTableEvent("attack", { from, to: this.seat });
        this.message = `${this.player.name} deve giocare due turni di fila.`;
        break;
      case "skip":
        this.message = `${this.player.name} salta un turno.`;
        this.finishTurn();
        this.recordTableEvent("skip", { from, to: this.seat });
        break;
      case "shuffle":
        shuffle(this.deck, this.random);
        this.recordTableEvent("shuffle", { seat: from });
        this.message = `${this.player.name} ha mescolato il mazzo.`;
        this.setPhase("turn");
        break;
      case "future":
        this.recordTableEvent("future", { seat: from });
        this.setPhase("future");
        break;
      default: {
        const victim = this.players[target];
        if (!victim.hand.length) {
          this.message = `${victim.name} ha la mano vuota.`;
          this.setPhase("turn");
          break;
        }
        this.choice = target;
        if (kind === "favor") {
          this.recordTableEvent("favor", { from, to: target });
          this.setPhase("favor");
        } else {
          shuffle(victim.hand, this.random);
          this.setPhase("steal");
        }
      }
    }
  }

  transfer(index) {
    const victim = this.players[this.choice];
    if (index < 0 || index >= victim.hand.length) return false;
    const [instance] = victim.hand.splice(index, 1);
    this.player.hand.push(instance);
    const transfer = { from: this.choice, to: this.seat, reason: this.phase };
    if (this.phase === "steal") transfer.instance = instance;
    this.recordTableEvent("transfer", transfer);
    this.message = `${this.player.name} ha ricevuto una carta da ${victim.name}.`;
    this.choice = null;
    this.setPhase("turn");
    return true;
  }

  draw() {
    if (!this.deck.length) return false;
    const instance = this.deck.shift();
    if (cardKind(instance) === "bomb") {
      this.drawnBomb = instance;
      this.recordTableEvent("bomb", { seat: this.seat, art: cardArt(instance) });
      if (!this.player.hand.some(card => cardKind(card) === "defuse")) return this.eliminate();
      this.message = `${this.player.name} ha pescato una Bomba!`;
      this.setPhase("bomb");
    } else {
      this.player.hand.push(instance);
      this.recordTableEvent("draw", { seat: this.seat });
      this.message = `${this.player.name} ha pescato una carta.`;
      this.finishTurn();
    }
    return true;
  }

  defuse() {
    const index = this.player.hand.findIndex(instance => cardKind(instance) === "defuse");
    if (index < 0) return false;
    const defense = this.discardAt(this.seat, index);
    this.recordTableEvent("defuse", { seat: this.seat, art: cardArt(defense) });
    this.deck.splice(this.random(this.deck.length + 1), 0, this.drawnBomb ?? "bomb");
    this.drawnBomb = null;
    this.message = `${this.player.name} ha disinnescato la bomba.`;
    this.finishTurn();
    return true;
  }

  eliminate() {
    this.recordTableEvent("eliminate", { seat: this.seat });
    this.discard.push(this.drawnBomb ?? "bomb");
    this.drawnBomb = null;
    this.player.alive = false;
    this.player.hand = [];
    this.message = `${this.player.name} ha pescato una Bomba ed è fuori dalla partita.`;
    if (this.activeCount === 1) {
      this.winner = this.players.findIndex(player => player.alive);
      this.setPhase("won");
    } else {
      this.finishTurn();
    }
    return true;
  }

  apply(seat, { move, index, target }, now) {
    if (this.phase === "reaction") {
      return ["counter", "pass"].includes(move) && this.respond(seat, move === "counter", now);
    }
    if (this.phase === "favor") {
      return move === "give" && seat === this.choice && Number.isInteger(index) && this.transfer(index);
    }
    if (seat !== this.seat) return false;
    switch (this.phase) {
      case "turn":
        if (move === "draw") return this.draw();
        return move === "play" && Number.isInteger(index) && this.play(index, target, now);
      case "bomb":
        if (move === "defuse") return this.defuse();
        return move === "eliminate" && this.eliminate();
      case "steal":
        return move === "steal" && Number.isInteger(index) && this.transfer(index);
      case "future":
        if (move !== "hide-future") return false;
        this.message = `${this.player.name} ha guardato le prossime carte.`;
        this.setPhase("turn");
        return true;
      default:
        return false;
    }
  }

  view(seat) {
    const canReact = this.canReact(seat);
    const pending = this.pending && {
      kind: this.pending.kind, target: this.pending.target, counters: this.pending.counters,
      canReact, expires: canReact ? this.pending.expires : undefined,
    };
    const hand = this.players[seat].hand;
    const forecast = this.phase === "future" && this.seat === seat ? this.deck.slice(0, 3) : undefined;
    const topDiscard = this.discard.at(-1);
    const tableEvents = (this.tableEvents ?? []).map(event => {
      if (event.type !== "transfer") return event;
      const { instance, ...visible } = event;
      if (instance && (seat === event.from || seat === event.to)) {
        visible.card = { kind: cardKind(instance), art: cardArt(instance) };
      }
      return visible;
    });
    return {
      phase: this.phase, seat: this.seat, turn: this.round, turns: this.turns, step: this.step, match: this.match,
      players: this.players.map(player => ({ name: player.name, alive: player.alive, count: player.hand.length })),
      hand: hand.map(cardKind), handArt: hand.map(cardArt),
      deckCount: this.deck.length, topDiscard: cardKind(topDiscard), topDiscardArt: cardArt(topDiscard),
      drawnBombArt: cardArt(this.drawnBomb), message: this.message,
      pending, choice: this.choice, winner: this.winner,
      tableEvents,
      forecast: forecast?.map(cardKind), forecastArt: forecast?.map(cardArt),
    };
  }
}

module.exports = { Game, REACTION_MS, cardKind };
