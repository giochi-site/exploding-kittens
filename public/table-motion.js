(function () {
  "use strict";

  const { cards, artwork } = window.Miccia;
  const tones = { coral: "#ff8173", gold: "#ffd28c", jade: "#9ce0be", blue: "#a7c7ff", pink: "#f5a9c7", violet: "#d3baff" };
  const centered = "translate(-50%, -50%)";

  function create(board, markup) {
    const layer = document.createElement("div");
    layer.className = "table-motion-layer";
    layer.setAttribute("aria-hidden", "true");
    document.body.append(layer);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const queue = [];
    const animations = new Set();
    let controller = new AbortController();
    let working = false;

    function clear() {
      controller.abort();
      controller = new AbortController();
      queue.length = 0;
      animations.forEach(animation => animation.cancel());
      layer.replaceChildren();
    }

    function usable(signal) {
      return !signal.aborted && !reduced.matches && !document.hidden;
    }

    function point(node, angle = 0) {
      if (!node) return null;
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height) return null;
      return { x: box.left + box.width / 2, y: box.top + box.height / 2, angle, width: box.width };
    }

    function anchor(name) {
      const node = board.querySelector(`[data-table-anchor="${name}"]`);
      return point(node, name === "deck" ? -6 : name === "discard" ? 7 : 0);
    }

    function seatPoint(seat, badge = false) {
      const wrapper = board.querySelector(`[data-table-seat="${Number(seat)}"]`);
      return point(wrapper?.querySelector(badge ? "[data-seat-badge]" : "[data-seat-anchor]"), Number(wrapper?.dataset.angle) || 0);
    }

    function effectAt(className, position, color, signal) {
      if (!position || !usable(signal)) return null;
      const item = document.createElement("div");
      item.className = `table-motion-piece ${className}`;
      item.style.left = `${position.x}px`;
      item.style.top = `${position.y}px`;
      if (color) item.style.setProperty("--motion-color", color);
      layer.append(item);
      return item;
    }

    async function animate(node, frames, options, signal) {
      if (!node?.animate || !usable(signal)) return;
      const animation = node.animate(frames, options);
      animations.add(animation);
      try { await animation.finished; }
      catch {
        // A scroll, resize or room change can interrupt presentation.
      } finally { animations.delete(animation); }
    }

    async function temporary(node, frames, options, signal) {
      try { await animate(node, frames, { easing: "ease-out", fill: "both", ...options }, signal); }
      finally { node?.remove(); }
    }

    function formatted(card) {
      return card?.kind && cards[card.kind] ? markup.face(card.kind, card.art) : markup.back();
    }

    async function fly(card, from, to, signal, options = {}) {
      if (!from || !to) return;
      if ([from, to].every(spot => spot.y < -100 || spot.y > window.innerHeight + 100)) return;
      const item = effectAt("", from, null, signal);
      if (!item) return;
      const width = options.width ?? 52;
      item.style.width = `${width}px`;
      item.style.height = `${width * 1.32}px`;
      item.innerHTML = formatted(card);
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const start = from.angle;
      const end = start + ((to.angle - start + 540) % 360 - 180);
      const mid = (start + end) / 2 + (options.twist ?? 10);
      return temporary(item, [
        { transform: `${centered} rotate(${start}deg) scale(.8)`, opacity: .94 },
        { transform: `${centered} translate(${dx * .5}px, ${dy * .5 - 24}px) rotate(${mid}deg) scale(1.06)`, opacity: 1, offset: .53 },
        { transform: `${centered} translate(${dx}px,${dy}px) rotate(${end}deg) scale(${options.endScale ?? .9})`, opacity: .96 },
      ], { duration: options.duration ?? 430, delay: options.delay ?? 0, easing: "cubic-bezier(.22,.62,.31,1)" }, signal);
    }

    function pulse(position, color, signal, scale = 1.5) {
      return temporary(effectAt("table-motion-ring", position, color, signal), [
        { transform: `${centered} scale(.25)`, opacity: .8 },
        { transform: `${centered} scale(${scale})`, opacity: 0 },
      ], { duration: 425 }, signal);
    }

    function glow(position, color, signal) {
      return temporary(effectAt("table-motion-glow", position, color, signal), [
        { transform: `${centered} scale(.3)`, opacity: 0 },
        { transform: `${centered} scale(.9)`, opacity: .5, offset: .34 },
        { transform: `${centered} scale(1.25)`, opacity: 0 },
      ], { duration: 435 }, signal);
    }

    function particles(position, color, signal, { total = 10, spread = 58, coil = false } = {}) {
      if (!position || !usable(signal)) return Promise.resolve();
      return Promise.all(Array.from({ length: total }, (_, index) => {
        const angle = index * Math.PI * 2 / total;
        const radius = spread * (.67 + (index % 4) * .14);
        const transform = (turn, distance) =>
          `${centered} translate(${Math.cos(angle + turn) * distance}px,${Math.sin(angle + turn) * distance}px) rotate(${(angle + turn) * 180 / Math.PI}deg)`;
        return temporary(effectAt("table-motion-ember", position, color, signal), [
          { transform: transform(0, coil ? radius : 2), opacity: .15 },
          { transform: transform(coil ? 1 : .15, radius * .62), opacity: .95, offset: .46 },
          { transform: transform(coil ? 2 : .25, coil ? 3 : radius), opacity: 0 },
        ], { duration: 390 + (index % 3) * 44, delay: index % 4 * 19 }, signal);
      }));
    }

    function streak(from, to, color, signal) {
      if (!from || !to) return;
      const item = effectAt("table-motion-trail", from, color, signal);
      if (!item) return;
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const angle = Math.atan2(dy, dx) * 180 / Math.PI;
      item.style.setProperty("--motion-length", `${Math.hypot(dx, dy)}px`);
      const transform = `translateY(-50%) rotate(${angle}deg)`;
      return temporary(item, [
        { transform: `${transform} scaleX(.05)`, opacity: 0 },
        { transform: `${transform} scaleX(1)`, opacity: .82, offset: .55 },
        { transform: `${transform} scaleX(1)`, opacity: 0 },
      ], { duration: 390 }, signal);
    }

    async function turnCue(from, to, label, color, signal) {
      if (!from || !to) return;
      const item = effectAt("table-motion-token", from, color, signal);
      if (!item) return;
      item.textContent = label;
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      await temporary(item, [
        { transform: `${centered} scale(.58)`, opacity: .3 },
        { transform: `${centered} translate(${dx * .6}px,${dy * .6 - 24}px) rotate(-8deg) scale(1.05)`, opacity: 1, offset: .63 },
        { transform: `${centered} translate(${dx}px,${dy}px) scale(.66)`, opacity: .1 },
      ], { duration: 430 }, signal);
      await pulse(to, color, signal, .92);
    }

    function stamp(position, signal) {
      const item = effectAt("table-motion-stamp", position, tones.coral, signal);
      if (!item) return;
      item.textContent = "NO!";
      return temporary(item, [
        { transform: "translate(-50%,-88%) rotate(-17deg) scale(1.85)", opacity: 0 },
        { transform: `${centered} rotate(-12deg) scale(.94)`, opacity: 1, offset: .3 },
        { transform: `${centered} rotate(-12deg) scale(1.04)`, opacity: 1, offset: .66 },
        { transform: `${centered} rotate(-12deg) scale(1.04)`, opacity: 0 },
      ], { duration: 560 }, signal);
    }

    async function riffle(deck, signal) {
      if (!deck || !usable(signal)) return;
      await Promise.all(Array.from({ length: 6 }, (_, index) => {
        const item = effectAt("", deck, null, signal);
        if (!item) return;
        item.style.width = "45px";
        item.style.height = "60px";
        item.innerHTML = markup.back();
        const direction = index % 2 ? 1 : -1;
        const spread = direction * (36 + (index >> 1) * 5);
        const rest = `${centered} rotate(-6deg)`;
        return temporary(item, [
          { transform: rest, opacity: .86 },
          { transform: `${centered} translate(${spread}px, ${-10 - index * 2}px) rotate(${direction * 20}deg)`, opacity: 1, offset: .4 },
          { transform: `${centered} translate(${spread * -.3}px,${index * 2}px) rotate(${-direction * 11}deg)`, opacity: 1, offset: .73 },
          { transform: rest, opacity: .5 },
        ], { duration: 580, delay: index * 36 }, signal);
      }));
      await pulse(deck, tones.jade, signal, .95);
    }

    async function joined(event, from, fallback, signal) {
      const center = anchor("pair") ?? fallback;
      if (!center) return;
      const color = tones[cards[event.kind].color] ?? tones.gold;
      const art = artwork(event.kind, 0).file;
      const halfWidth = Math.max(28, Math.min(37, center.width * .37));
      await Promise.all(event.art.map((variant, index) => fly(
        { kind: event.kind, art: variant }, from,
        { ...center, x: center.x + (index === 0 ? -halfWidth : halfWidth), angle: 0 },
        signal, { twist: index === 0 ? -12 : 12 }
      )));
      const image = effectAt("table-motion-panorama", center, color, signal);
      if (!image) return;
      image.style.setProperty("--motion-art", `url('${art}')`);
      const rest = `${centered} scale(1)`;
      const reveal = temporary(image, [
        { transform: `${centered} scale(.82)`, clipPath: "inset(0 42% round 8px)", opacity: .36 },
        { transform: rest, clipPath: "inset(0 round 8px)", opacity: 1, offset: .34 },
        { transform: event.kind === "comet" ? "translate(-50%,calc(-50% - 13px)) rotate(-4deg)" : rest, opacity: 1, offset: .61 },
        { transform: rest, opacity: 0 },
      ], { duration: 560 }, signal);
      if (event.kind === "moon") {
        await Promise.all([reveal, streak({ ...center, x: center.x - 55, y: center.y + 28 }, { ...center, x: center.x + 55, y: center.y - 28 }, color, signal)]);
      } else {
        await Promise.all([reveal, particles(center, color, signal, {
          total: event.kind === "star" ? 16 : 9, spread: 72, coil: event.kind === "planet",
        })]);
      }
    }

    async function forecast(event, context, deck, signal) {
      // Only animate faces already authorized and rendered for this viewer.
      const projected = event.seat === context.self && context.game.phase === "future" &&
        board.querySelectorAll("[data-forecast-card] .playing-card");
      if (!projected?.length) {
        await pulse(seatPoint(event.seat, true), tones.gold, signal, .9);
        return;
      }
      const cardsAt = Array.from(projected);
      await Promise.all(cardsAt.map((card, index) => fly(null, deck, point(card), signal, { duration: 320, delay: index * 85 })));
      await Promise.all(cardsAt.map((card, index) => animate(card, [
        { transform: "perspective(240px) rotateY(-83deg)", opacity: .3 },
        { transform: "perspective(240px) rotateY(0)", opacity: 1 },
      ], { duration: 240, delay: index * 146, easing: "ease-out", fill: "backwards" }, signal)));
    }

    async function bombFlip(event, deck, center, signal) {
      const card = board.querySelector('[data-table-anchor="bomb"] .playing-card');
      const target = point(card) ?? center;
      await fly(null, deck, target, signal);
      if (card?.isConnected) {
        await animate(card, [
          { transform: "perspective(280px) rotateY(-86deg) scale(.8)", opacity: .35 },
          { transform: "perspective(280px) rotateY(0) scale(1)", opacity: 1 },
        ], { duration: 250, easing: "ease-out" }, signal);
      } else {
        const reveal = effectAt("", target, tones.coral, signal);
        if (reveal) {
          reveal.style.width = "58px";
          reveal.style.height = "76px";
          reveal.innerHTML = formatted({ kind: "bomb", art: event.art });
          await temporary(reveal, [
            { transform: `${centered} perspective(280px) rotateY(-82deg)`, opacity: .3 },
            { transform: `${centered} rotateY(0)`, opacity: 1, offset: .62 },
            { transform: `${centered} scale(1.05)`, opacity: 0 },
          ], { duration: 410 }, signal);
        }
      }
      await Promise.all([glow(target, tones.gold, signal), particles(target, tones.coral, signal, { total: 8, spread: 41 })]);
    }

    async function revealStolen(event, context, from, to, signal) {
      const position = { x: window.innerWidth / 2, y: window.innerHeight * .42, angle: 0 };
      await Promise.all([fly(null, from, position, signal), streak(from, position, tones.violet, signal)]);
      const reveal = effectAt("table-motion-stolen", position, tones.violet, signal);
      if (!reveal) return;
      const text = document.createElement("span");
      text.className = "table-motion-stolen-label";
      text.textContent = context.self === event.from
        ? `${context.game.players[event.to].name} ti ha rubato`
        : "Hai rubato";
      reveal.innerHTML = formatted(event.card);
      reveal.prepend(text);
      await temporary(reveal, [
        { transform: `${centered} scale(.48)`, opacity: 0 },
        { transform: `${centered} scale(1.04)`, opacity: 1, offset: .16 },
        { transform: `${centered} scale(1)`, opacity: 1, offset: .85 },
        { transform: `${centered} scale(.94)`, opacity: 0 },
      ], { duration: 1850 }, signal);
      await fly(event.card, position, to, signal, { endScale: context.self === event.to ? .92 : .49 });
    }

    async function show(event, context, signal) {
      if (!usable(signal) || !board.querySelector(".table-shell")) return;
      const deck = anchor("deck");
      const discard = anchor("discard");
      const center = anchor("center") ?? discard;
      const source = event.seat === context.self && event.type === "play" && context.chosen
        ? context.chosen : seatPoint(event.seat);
      switch (event.type) {
        case "draw": {
          const own = event.seat === context.self;
          const card = own ? board.querySelector('.hand-row [data-action="select"]:last-child') : null;
          const destination = point(card) ?? seatPoint(event.seat);
          await fly(null, deck, destination, signal, { endScale: own ? .95 : .49 });
          if (card) await animate(card, [{ transform: "perspective(250px) rotateY(-79deg)" }, { transform: "rotateY(0)" }],
            { duration: 218, easing: "ease-out" }, signal);
          break;
        }
        case "play": {
          if (!cards[event.kind]) break;
          if (cards[event.kind].special) {
            await joined(event, source, center, signal);
          } else {
            await fly({ kind: event.kind, art: event.art?.[0] }, source, discard, signal);
          }
          break;
        }
        case "counter":
          await fly({ kind: "no", art: event.art }, source, discard, signal);
          await stamp(discard, signal);
          break;
        case "attack":
          await Promise.all([turnCue(discard, seatPoint(event.to, true), "×2", tones.coral, signal), particles(discard, tones.coral, signal)]);
          break;
        case "skip": {
          const from = seatPoint(event.from, true);
          const to = seatPoint(event.to, true);
          await Promise.all([turnCue(from, to, "»", tones.blue, signal), streak(from, to, tones.blue, signal)]);
          break;
        }
        case "shuffle":
          await riffle(deck, signal);
          break;
        case "future":
          await forecast(event, context, deck, signal);
          break;
        case "favor":
          await pulse(seatPoint(event.to, true), tones.pink, signal, .9);
          break;
        case "transfer": {
          const from = seatPoint(event.from);
          const own = event.to === context.self;
          const received = own ? board.querySelector('.hand-row [data-action="select"]:last-child') : null;
          const to = point(received) ?? seatPoint(event.to);
          if (event.reason === "steal" && event.card) {
            await revealStolen(event, context, from, to, signal);
            break;
          }
          const color = event.reason === "steal" ? tones.violet : tones.pink;
          await Promise.all([fly(null, from, to, signal, { endScale: own ? .9 : .49 }), streak(from, to, color, signal)]);
          if (received) await animate(received, [{ transform: "perspective(250px) rotateY(-79deg)" }, { transform: "rotateY(0)" }],
            { duration: 212, easing: "ease-out" }, signal);
          break;
        }
        case "bomb":
          await bombFlip(event, deck, center, signal);
          break;
        case "eliminate":
          await Promise.all([glow(center, tones.gold, signal), pulse(center, tones.coral, signal, 2.3),
            particles(center, tones.gold, signal, { total: 17, spread: 95 })]);
          break;
        case "defuse":
          await fly({ kind: "defuse", art: event.art }, source, discard, signal);
          await Promise.all([pulse(center, tones.jade, signal, 1.16), particles(center, tones.jade, signal, { total: 9, coil: true })]);
          await fly(null, center, deck, signal);
          break;
      }
    }

    async function drain() {
      if (working) return;
      working = true;
      try {
        while (queue.length) {
          const { event, context, signal } = queue.shift();
          await show(event, context, signal);
        }
      } finally { working = false; }
    }

    function play(events, context) {
      const signal = controller.signal;
      if (!usable(signal)) return;
      queue.push(...events.slice(-6).map(event => ({ event, context, signal })));
      if (queue.length > 6) queue.splice(0, queue.length - 6);
      void drain().catch(clear);
    }

    window.addEventListener("resize", clear, { passive: true });
    window.addEventListener("scroll", clear, { passive: true });
    reduced.addEventListener?.("change", clear);
    document.addEventListener("visibilitychange", () => { if (document.hidden) clear(); });
    return { play, clear };
  }

  window.MicciaTableMotion = { create };
})();
