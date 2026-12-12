"use strict";

const { randomInt } = require("node:crypto");
const { cards } = require("../public/cards");
const REACTION_MS = 15000;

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
    this.pending = null;
    this.choice = null;
    this.seat = random(names.length);
    this.turns = 1;
    this.round = 1;
    this.step = 1;
    this.phase = "turn";

    const deck = Object.entries(cards).flatMap(([kind, card]) => {
      const count = kind === "bomb" ? 0 : card.count - (kind === "defuse" ? names.length : 0);
      return Array(count).fill(kind);
    });
    shuffle(deck, random);
    this.players = names.map(name => ({
      name, alive: true, hand: ["defuse", ...deck.splice(0, 7)],
    }));
    this.deck = shuffle(deck.concat(Array(names.length - 1).fill("bomb")), random);
    this.message = `${this.player.name} apre la partita.`;
  }

  static restore(state) {
    return Object.assign(Object.create(Game.prototype), state, { random: randomInt });
  }

  get player() { return this.players[this.seat]; }
  get activeCount() { return this.players.filter(player => player.alive).length; }
  get targets() {
    return this.players.flatMap((player, index) =>
      index !== this.seat && player.alive && player.hand.length ? [index] : []);
  }

  setPhase(phase) {
    this.phase = phase;
    this.step++;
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

  discardFrom(seat, kind) {
    const hand = this.players[seat].hand;
    hand.splice(hand.indexOf(kind), 1);
    this.discard.push(kind);
  }

  play(index, target, now) {
    const kind = this.player.hand[index];
    if (!kind || ["bomb", "defuse", "no"].includes(kind)) return false;
    if (cards[kind].special && this.player.hand.filter(card => card === kind).length < 2) return false;
    const targetsPlayer = kind === "favor" || cards[kind].special;
    if (targetsPlayer && !this.targets.includes(target)) return false;
    this.discardFrom(this.seat, kind);
    if (cards[kind].special) this.discardFrom(this.seat, kind);
    this.pending = {
      kind, target: targetsPlayer ? target : null, counters: 0,
      passed: [], expires: now + REACTION_MS,
    };
    this.message = `${this.player.name} gioca ${cards[kind].special ? "una coppia di " : ""}${cards[kind].name}.`;
    this.setPhase("reaction");
    return true;
  }

  respond(seat, useCard, now) {
    const player = this.players[seat];
    if (!player.alive || this.pending.passed.includes(seat)) return false;
    if (useCard) {
      if (!player.hand.includes("no")) return false;
      this.discardFrom(seat, "no");
      this.pending.counters++;
      this.pending.passed = [];
      this.pending.expires = now + REACTION_MS;
      this.message = `${player.name} ha giocato No!`;
      this.step++;
    } else {
      this.pending.passed.push(seat);
      if (this.pending.passed.length === this.activeCount) this.resolve();
    }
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
    switch (kind) {
      case "attack":
        this.finishTurn(2);
        this.message = `${this.player.name} deve giocare due turni di fila.`;
        break;
      case "skip":
        this.message = `${this.player.name} salta un turno.`;
        this.finishTurn();
        break;
      case "shuffle":
        shuffle(this.deck, this.random);
        this.message = `${this.player.name} ha mescolato il mazzo.`;
        this.setPhase("turn");
        break;
      case "future":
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
    const [kind] = victim.hand.splice(index, 1);
    this.player.hand.push(kind);
    this.message = `${this.player.name} ha ricevuto una carta da ${victim.name}.`;
    this.choice = null;
    this.setPhase("turn");
    return true;
  }

  draw() {
    if (!this.deck.length) return false;
    const kind = this.deck.shift();
    if (kind === "bomb") {
      if (!this.player.hand.includes("defuse")) return this.eliminate();
      this.message = `${this.player.name} ha pescato una Bomba!`;
      this.setPhase("bomb");
    } else {
      this.player.hand.push(kind);
      this.message = `${this.player.name} ha pescato una carta.`;
      this.finishTurn();
    }
    return true;
  }

  defuse() {
    if (!this.player.hand.includes("defuse")) return false;
    this.discardFrom(this.seat, "defuse");
    this.deck.splice(this.random(this.deck.length + 1), 0, "bomb");
    this.message = `${this.player.name} ha disinnescato la bomba.`;
    this.finishTurn();
    return true;
  }

  eliminate() {
    this.discard.push("bomb");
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
    const pending = this.pending && {
      kind: this.pending.kind, target: this.pending.target, counters: this.pending.counters,
      expires: this.pending.expires, passed: this.pending.passed.includes(seat),
      remaining: this.activeCount - this.pending.passed.length,
    };
    return {
      phase: this.phase, seat: this.seat, turn: this.round, turns: this.turns, step: this.step, match: this.match,
      players: this.players.map(player => ({ name: player.name, alive: player.alive, count: player.hand.length })),
      hand: this.players[seat].hand,
      deckCount: this.deck.length, topDiscard: this.discard.at(-1), message: this.message,
      pending, choice: this.choice, winner: this.winner,
      forecast: this.phase === "future" && this.seat === seat ? this.deck.slice(0, 3) : undefined,
    };
  }
}

module.exports = { Game, REACTION_MS };
