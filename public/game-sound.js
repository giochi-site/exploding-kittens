(function () {
  "use strict";

  const storageKey = "miccia-sound";
  const melodies = {
    turn: [[523.25, 0, .15], [659.25, .12, .17], [783.99, .25, .22]],
    reaction: [[880, 0, .12], [587.33, .16, .21]],
  };

  function create() {
    const Audio = window.AudioContext ?? window.webkitAudioContext;
    let enabled = true;
    try { enabled = localStorage.getItem(storageKey) !== "off"; }
    catch { /* The toggle still works for the open page. */ }

    let context;
    let output;
    let waiting;
    const last = {};

    function play() {
      if (!enabled || !waiting || context?.state !== "running") return;
      const start = context.currentTime + .025;
      for (const [frequency, delay, duration] of melodies[waiting]) {
        const note = context.createOscillator();
        const envelope = context.createGain();
        const time = start + delay;
        note.type = "triangle";
        note.frequency.value = frequency;
        envelope.gain.setValueAtTime(.001, time);
        envelope.gain.exponentialRampToValueAtTime(.16, time + .025);
        envelope.gain.exponentialRampToValueAtTime(.001, time + duration);
        note.connect(envelope);
        envelope.connect(output);
        note.start(time);
        note.stop(time + duration);
        note.onended = () => { note.disconnect(); envelope.disconnect(); };
      }
      waiting = null;
    }

    async function unlock() {
      if (!Audio || !enabled) return;
      try {
        if (!context) {
          context = new Audio();
          output = context.createGain();
          output.connect(context.destination);
        }
        output.gain.value = 1;
        if (context.state !== "running") await context.resume();
        play();
      } catch {
        // A later interaction can unlock audio if playback is blocked.
      }
    }

    function toggle() {
      enabled = !enabled;
      try { localStorage.setItem(storageKey, enabled ? "on" : "off"); }
      catch { /* The toggle still works for the open page. */ }
      if (enabled) void unlock();
      else if (output) output.gain.value = 0;
    }

    function update(room) {
      const game = room?.game;
      const turn = game?.phase === "turn" && game.seat === room.self;
      const reaction = game?.phase === "reaction" && game.pending?.canReact;
      const cue = reaction ? "reaction" : turn ? "turn" : null;
      if (!cue) {
        waiting = null;
        return;
      }
      const key = `${room.code}:${game.match}:${reaction ? game.step : game.turn}`;
      if (waiting !== cue) waiting = null;
      if (last[cue] !== key) {
        last[cue] = key;
        waiting = enabled ? cue : null;
      }
      play();
    }

    document.addEventListener("pointerup", unlock, { passive: true });
    document.addEventListener("keydown", unlock);
    return { update, toggle, get enabled() { return enabled; }, supported: Boolean(Audio) };
  }

  window.MicciaSound = { create };
})();
