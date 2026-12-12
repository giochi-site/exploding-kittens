"use strict";

const { cards, specialText, artwork } = window.Miccia;
const main = document.querySelector("#main");
const rules = document.querySelector("#rules-dialog");
const notice = document.querySelector("#notice");
const leaveButton = document.querySelector("#leave");
const colors = ["gold", "violet", "jade", "coral", "blue"];
const seats = ["✦", "☾", "✚", "✷", "◆"];
const storageKey = "miccia-session-v1";

let code = sessionCodeFromUrl();
let mode = code ? "join" : "create";
let session = storedSession();
let playerName = session?.name ?? "";
let state = null;
let selected = null;
let targeting = false;
let busy = false;
let timer = 0;
let pollingSession = null;
let noticeTimer = 0;
let offset = 0;
let offline = false;

function sessionCodeFromUrl() {
  const value = new URL(location.href).searchParams.get("stanza")?.toUpperCase() ?? "";
  return /^[2-9A-HJ-NP-Z]{7}$/.test(value) ? value : "";
}

function storedSession() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
    return saved?.code === code && typeof saved.token === "string" ? saved : null;
  } catch {
    return null;
  }
}

function inviteUrl(value) {
  const url = new URL(location.pathname, location.origin);
  if (value) url.searchParams.set("stanza", value);
  return url.href;
}

function remember(value) {
  session = value;
  code = value?.code ?? "";
  try {
    if (value) sessionStorage.setItem(storageKey, JSON.stringify(value));
    else sessionStorage.removeItem(storageKey);
  } catch {
    // The active room still works if browser storage is disabled.
  }
  history.replaceState(null, "", inviteUrl(code));
}

function html(value) {
  return String(value).replace(/[&<>"']/g, symbol => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[symbol]);
}

function button(label, action, { type = "outline", value, disabled = false } = {}) {
  return `<button class="button ${type}" type="button" data-action="${action}"
    ${value === undefined ? "" : `data-value="${value}"`} ${disabled ? "disabled" : ""}>${label}</button>`;
}

function avatar(seat) {
  return `<span class="avatar" style="--avatar:var(--${colors[seat]})" aria-hidden="true">${seats[seat]}</span>`;
}

function amount(number, singular, plural) {
  return `${number} ${number === 1 ? singular : plural}`;
}

function player(seat) {
  return html(state.members[seat]);
}

function cardFace(kind, action, value, pressed = false, variant) {
  const card = cards[kind];
  const art = artwork(kind, variant);
  const tag = action ? "button" : "div";
  const attrs = action
    ? `type="button" data-action="${action}" data-value="${value}" aria-label="${card.name}"`
    : "";
  const toggle = action === "select" ? `aria-pressed="${pressed}"` : "";
  return `<${tag} class="playing-card ${card.color}${art ? " illustrated" : ""}" ${attrs} ${toggle}>
    <span class="card-corner" aria-hidden="true">${card.mark}</span>
    ${art ? `<span class="card-art" aria-hidden="true" style="--art:url('${art.file}');--art-x:${art.x}%;--art-y:${art.y}%;--art-size:${art.size}"></span>`
      : `<span class="card-mark" aria-hidden="true">${card.mark}</span>`}
    <span class="card-name">${card.name}</span>
  </${tag}>`;
}

function cardBack(index) {
  if (index === undefined) {
    return '<div class="playing-card back" aria-hidden="true"><span class="card-mark">✷</span></div>';
  }
  return `<button class="playing-card back" type="button" data-action="steal" data-value="${index}" aria-label="Ruba la carta coperta ${index + 1}">
    <span class="card-mark" aria-hidden="true">✷</span>
    <span class="card-name" aria-hidden="true">${index + 1}</span>
  </button>`;
}

function cover() {
  return `<section class="cover" aria-labelledby="cover-title">
    <img class="cover-art" src="miccia-cover.jpg" alt="" width="1200" height="900" fetchpriority="high">
    <div class="cover-copy">
      <div class="cover-label eyebrow"><span>2–5 giocatori</span><span>Multiplayer online</span></div>
      <h1 id="cover-title">Miccia<span>!</span></h1>
      <p>Pesca una carta. Evita la bomba.</p>
    </div>
  </section>`;
}

function lobby() {
  const joining = mode === "join";
  if (session) return `<div class="lobby">${cover()}<section class="setup">
    <h2 id="title" tabindex="-1">Rientro in stanza</h2><p class="setup-intro">Sto ristabilendo la connessione.</p>
    <div class="actions connect-actions">${button("Torna alla home", "forget")}</div>
  </section></div>`;
  return `<div class="lobby">${cover()}
    <form class="setup" id="setup">
      <h2 id="title" tabindex="-1">Gioca online</h2>
      <p class="setup-intro">Crea una stanza o raggiungi i tuoi amici.</p>
      <div class="mode-options" aria-label="Tipo di accesso">
        <button type="button" class="count-option" data-action="mode" data-value="create" aria-pressed="${!joining}">Crea stanza</button>
        <button type="button" class="count-option" data-action="mode" data-value="join" aria-pressed="${joining}">Entra con codice</button>
      </div>
      <label class="stacked-field">
        <span class="eyebrow">Il tuo nome</span>
        <input id="player-name" name="name" type="text" maxlength="24" autocomplete="nickname" placeholder="Es. Viola" value="${html(playerName)}" required>
      </label>
      ${joining ? `<label class="stacked-field">
        <span class="eyebrow">Codice stanza</span>
        <input id="room-code" class="code-field" name="code" type="text" maxlength="7" autocapitalize="characters" spellcheck="false"
          autocomplete="off" placeholder="Es. A7C9K3M" value="${html(code)}" required>
      </label>` : ""}
      <button class="button primary start" type="submit"><span aria-hidden="true">▶</span> ${joining ? "Entra nella stanza" : "Crea una stanza"}</button>
      <p class="setup-note"><span aria-hidden="true">◈</span> Ognuno gioca dal proprio dispositivo.</p>
    </form>
  </div>`;
}

function waitingRoom() {
  const ready = state.members.length >= 2;
  return `<div class="lobby room-lobby">${cover()}
    <section class="setup" aria-labelledby="title">
      <h2 id="title" tabindex="-1">Sala d’attesa</h2>
      <p class="setup-intro">Invita i tuoi amici con il codice o con il link.</p>
      <div class="invite-box">
        <div><span class="eyebrow">Codice stanza</span><strong>${state.code}</strong></div>
        ${button("Copia invito", "copy")}
      </div>
      <label class="stacked-field" id="invite-field" hidden>
        <span class="eyebrow">Link d’invito</span>
        <input id="invite-link" type="url" readonly value="${html(inviteUrl(state.code))}">
      </label>
      <div class="waiting-label"><h3>Giocatori</h3><span>${state.members.length} / 5</span></div>
      <ul class="waiting-list">${state.members.map((name, seat) => `<li>${avatar(seat)}
        <strong>${html(name)}</strong><small>${seat === 0 ? "Host" : ""}${state.self === seat ? (seat === 0 ? " · Tu" : "Tu") : ""}</small>
      </li>`).join("")}</ul>
      ${state.host ? button("Inizia la partita", "start", { type: "primary start", disabled: !ready }) : ""}
      <p class="setup-note">${state.host
        ? (ready ? "Puoi iniziare quando ci siete tutti." : "Serve almeno un altro giocatore per iniziare.")
        : "La partita inizia quando l’host dà il via."}</p>
    </section>
  </div>`;
}

function roster(game) {
  return `<ul class="roster" aria-label="Giocatori">
    ${game.players.map((member, seat) => `<li class="${!member.alive ? "out" : seat === game.seat && game.phase !== "won" ? "current" : ""}">
      ${avatar(seat)}<div><b>${html(member.name)}${seat === state.self ? " · Tu" : ""}</b><small>${member.alive
        ? amount(member.count, "carta", "carte") + (seat === game.seat && game.phase !== "won" ? " · Di turno" : "")
        : "Eliminato"}</small></div>
    </li>`).join("")}
  </ul>`;
}

function stage(title, caption, body = "", label = "", extra = "") {
  return `<section class="stage ${extra}" aria-labelledby="title">
    ${label ? `<div class="eyebrow">${label}</div>` : ""}
    <h1 id="title" tabindex="-1">${title}</h1>
    ${caption ? `<p>${caption}</p>` : ""}
    ${body}
  </section>`;
}

function targets(game) {
  return game.players.flatMap((member, seat) => seat !== state.self && member.alive && member.count ? [seat] : []);
}

function stageContent(game) {
  const active = player(game.seat);
  const ownTurn = game.seat === state.self;
  const alive = game.players[state.self].alive;
  const turns = amount(game.turns, "turno da fare", "turni da fare");
  switch (game.phase) {
    case "turn": {
      if (ownTurn && targeting) {
        const selectedCard = cards[game.hand[selected]];
        const names = targets(game).map(seat =>
          button(avatar(seat) + player(seat), "target", { value: seat, type: "outline small" })
        ).join("");
        return stage(selectedCard.special ? `Coppia di ${selectedCard.name}` : "Chiedi un favore",
          "Da chi vuoi prendere una carta?",
          `<div class="actions reaction-players">${names}</div>${button("Annulla scelta", "cancel-target", { type: "quiet" })}`);
      }
      return stage(ownTurn ? "Tocca a te" : `Tocca a ${active}`,
        ownTurn ? "Gioca una carta dalla tua mano, oppure pesca per terminare il turno." : `${active} sta giocando il suo turno.`,
        ownTurn ? button("Pesca una carta", "draw", { type: "primary" }) : "",
        `Turno ${game.turn} · ${turns}`);
    }
    case "reaction": {
      const { kind, target, counters, passed, remaining, expires } = game.pending;
      const title = cards[kind].special ? `Coppia di ${cards[kind].name}` : cards[kind].name;
      const pair = cards[kind].special
        ? `<img class="pair-art" src="${artwork(kind, 0).file}" width="960" height="480"
            style="--tone:var(--${cards[kind].color})" alt="Illustrazione completa della coppia ${cards[kind].name}">`
        : "";
      const caption = target === null ? `Giocata di ${active}.` : `${active} ha scelto ${player(target)}.`;
      const reactions = alive && !passed
        ? `<div class="actions">
            ${button("Passa", "pass")}
            ${game.hand.includes("no") ? button("Gioca No!", "counter", { type: "primary" }) : ""}
          </div>` : "";
      const seconds = Math.max(0, Math.ceil((expires - Date.now() - offset) / 1000));
      const status = counters ? `${counters} No! · Effetto ${counters % 2 ? "annullato" : "riattivato"}` : "In attesa di reazioni";
      return stage(title, caption,
        `${pair}<div class="reaction-info"><span class="reaction-state">${status}</span>
          <strong data-countdown="${expires}" role="timer" aria-label="Secondi rimanenti">${seconds} s</strong></div>
          <p class="reaction-remaining">${amount(remaining, "giocatore può ancora reagire", "giocatori possono ancora reagire")}.</p>${reactions}`,
        "Reazioni aperte");
    }
    case "favor":
      return stage(game.choice === state.self ? "Scegli una carta da dare" : "Favore",
        game.choice === state.self ? `La carta che scegli passerà a ${active}.` : `${player(game.choice)} sta scegliendo una carta per ${active}.`,
        "", "Scelta privata");
    case "steal":
      return stage(ownTurn ? "Ruba una carta" : "Coppia speciale",
        ownTurn ? `Scegli una carta coperta dalla mano di ${player(game.choice)}.` : `${active} sta scegliendo una carta coperta di ${player(game.choice)}.`);
    case "future":
      return stage("Prevedi il futuro",
        ownTurn ? "Guarda le carte, poi torna alla tua mano." : `${active} sta guardando le prossime carte.`, "", "Vista privata");
    case "bomb": {
      return stage('<span class="accent">Bomba!</span>',
        ownTurn ? "Usa un Disinnesca bomba per restare in gioco." : `${active} ha pescato una bomba.`,
        cardFace("bomb", null, null, false, game.drawnBombArt) +
        (ownTurn ? `<div class="actions">${button("Accetta l’eliminazione", "eliminate")}
          ${button("Disinnesca", "defuse", { type: "primary" })}</div>` : ""), "Bomba pescata");
    }
    case "won":
      return stage(game.winner === state.self ? "Hai vinto!" : `${player(game.winner)} vince!`,
        "Tutti gli altri giocatori sono stati eliminati.",
        state.host ? button("Riapri la sala", "rematch", { type: "primary" }) : "",
        "✷   Fine partita", "winner");
    default:
      return "";
  }
}

function handDetail(game) {
  const kind = game.hand[selected];
  if (!kind || targeting) return "";
  const card = cards[kind];
  const copies = game.hand.filter(value => value === kind).length;
  const needsTarget = card.special || kind === "favor";
  let detail = card.text ?? specialText;
  if (card.special) detail += ` Hai ${amount(copies, "copia", "copie")}.`;
  if (needsTarget && !targets(game).length) detail += " Gli altri giocatori hanno la mano vuota.";
  const canPlay = state.self === game.seat && game.phase === "turn" &&
    !["defuse", "bomb", "no"].includes(kind) && (!card.special || copies >= 2) &&
    (!needsTarget || targets(game).length);
  return `<div class="card-details">
    <p><strong>${card.name}</strong> · ${detail}</p>
    ${canPlay ? button(card.special ? "Gioca la coppia" : "Gioca", needsTarget ? "pick-target" : "play") : ""}
  </div>`;
}

function privateArea(game) {
  if (game.phase === "steal" && game.seat === state.self) {
    return `<section class="hand center-hand" aria-label="Carte da rubare">
      <div class="hand-row">${Array.from({ length: game.players[game.choice].count }, (_, index) => cardBack(index)).join("")}</div>
    </section>`;
  }
  if (game.forecast) {
    return `<section class="hand center-hand" aria-label="Prossime carte">
      <div class="hand-row">${game.forecast.map((kind, index) =>
        `<div><div class="future-index">${index === 0 ? "In cima" : `Carta ${index + 1}`}</div>${cardFace(kind, null, null, false, game.forecastArt?.[index])}</div>`
      ).join("")}</div>
      ${button("Torna alla mano", "hide-future", { type: "primary" })}
    </section>`;
  }
  if (game.phase === "won" || !game.players[state.self].alive) return "";
  const giving = game.phase === "favor" && game.choice === state.self;
  return `<section class="hand" aria-labelledby="hand-title">
    <h2 id="hand-title">${giving ? "Scegli la carta da dare" : "La tua mano"}</h2>
    <p class="hand-subtitle">${amount(game.hand.length, "carta", "carte")}${giving ? " · Tocca una carta per darla." : ""}</p>
    <div class="hand-row">${game.hand.map((kind, index) =>
      cardFace(kind, giving ? "give" : "select", index, selected === index, game.handArt?.[index])).join("")}</div>
    <div id="card-details" aria-live="polite">${giving ? "" : handDetail(game)}</div>
  </section>`;
}

function gameView(game) {
  return `<div class="game">
    <div class="room-meta"><span class="eyebrow">Stanza ${state.code}</span></div>
    ${roster(game)}
    <div class="table">
      <div class="pile">
        ${cardBack()}<strong>Mazzo</strong><small>${amount(game.deckCount, "carta", "carte")}</small>
      </div>
      ${stageContent(game)}
      <div class="pile">
        ${game.topDiscard ? cardFace(game.topDiscard, null, null, false, game.topDiscardArt) : '<div class="empty-pile" aria-hidden="true"><span>◇</span></div>'}
        <strong>Scarti</strong><small>${game.topDiscard ? cards[game.topDiscard].name : "Vuoti"}</small>
      </div>
    </div>
    <p class="log" role="status">${html(game.message)}</p>
    ${privateArea(game)}
  </div>`;
}

function render(focus = false) {
  leaveButton.hidden = !state || Boolean(state.game && state.game.phase !== "won");
  const handScroll = main.querySelector(".hand-row")?.scrollLeft ?? 0;
  main.innerHTML = state ? (state.game ? gameView(state.game) : waitingRoom()) : lobby();
  const hand = main.querySelector(".hand-row");
  if (hand) hand.scrollLeft = handScroll;
  if (focus && !rules.open) main.querySelector("#title")?.focus();
}

function addRules() {
  const rows = Object.entries(cards).filter(([, card]) => !card.special);
  const pairNames = new Intl.ListFormat("it").format(
    Object.values(cards).filter(card => card.special).map(card => card.name)
  );
  document.querySelector("#rule-cards").innerHTML =
    rows.map(([kind, card]) =>
      `<div class="rule-card">
        <span class="avatar" style="--tone:var(--${card.color})" aria-hidden="true">${card.mark}</span>
        <div><strong>${card.name}</strong><p>${card.text}</p></div>
        <small>${kind === "bomb" ? "1–4" : "×" + card.count}</small>
      </div>`
    ).join("") + `<div class="rule-card">
      <span class="avatar" style="--tone:var(--violet)" aria-hidden="true">✧</span>
      <div><strong>Carte speciali</strong><p>${pairNames}. ${specialText} Quando giochi una coppia, il tavolo mostra l’illustrazione completa.</p></div>
      <small>4 × 4</small>
    </div>`;
}

function showNotice(message, persistent = false, error = false) {
  clearTimeout(noticeTimer);
  notice.textContent = message;
  notice.classList.toggle("error", error);
  notice.hidden = !message;
  if (message && !persistent) noticeTimer = setTimeout(() => { notice.hidden = true; }, 4800);
}

async function request(action, payload = {}, identity = session) {
  const headers = { "Content-Type": "application/json" };
  if (identity) headers.Authorization = `Bearer ${identity.token}`;
  const response = await fetch("/api/room", {
    method: "POST", headers, cache: "no-store",
    body: JSON.stringify({ action, code: identity?.code, ...payload }),
    signal: AbortSignal.timeout(8500),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw Object.assign(new Error(result?.error ?? "Il server non risponde. Riprova tra poco."), { status: response.status });
  }
  return result;
}

function accept(room, initial = false) {
  if (state && room.version <= state.version) return;
  offset = room.now - Date.now();
  const prior = state?.game;
  const advance = prior?.step !== room.game?.step || prior?.match !== room.game?.match;
  if (advance) {
    selected = null;
    targeting = false;
  }
  state = room;
  render(initial || advance);
}

function reset() {
  clearTimeout(timer);
  remember(null);
  offline = false;
  mode = "create";
  state = null;
  targeting = false;
  selected = null;
  render(true);
}

async function sync() {
  const identity = session;
  if (!identity || pollingSession === identity) return;
  clearTimeout(timer);
  pollingSession = identity;
  try {
    if (!busy) {
      const result = await request("sync", {}, identity);
      if (session !== identity) return;
      if (offline) showNotice("Connessione ristabilita.");
      offline = false;
      accept(result.room, !state);
    }
  } catch (error) {
    if (session !== identity) return;
    if ([401, 404].includes(error.status)) {
      reset();
      code = identity.code;
      mode = "join";
      render();
      showNotice(error.message, false, true);
      return;
    }
    if (!offline) showNotice("Connessione interrotta. Nuovo tentativo in corso…", true, true);
    offline = true;
  } finally {
    if (pollingSession === identity) pollingSession = null;
    if (identity === session) timer = setTimeout(sync, document.hidden ? 5000 : 1600);
  }
}

async function send(action, payload = {}) {
  if (busy) return;
  const identity = session;
  busy = true;
  main.setAttribute("aria-busy", "true");
  try {
    const result = await request(action, payload, identity);
    if (session !== identity) return;
    if (result.token) {
      remember({ token: result.token, code: result.room.code, name: playerName });
      accept(result.room, true);
    } else if (result.left) {
      reset();
    } else {
      accept(result.room);
    }
  } catch (error) {
    if (session === identity) showNotice(error.status ? error.message : "Impossibile raggiungere il server. Riprova.", false, true);
  } finally {
    busy = false;
    main.removeAttribute("aria-busy");
    if (session) void sync();
  }
}

function move(action, fields = {}) {
  const game = state.game;
  void send("move", { move: action, step: game.step, match: game.match, ...fields });
}

function updateSelection(index, control) {
  selected = selected === index ? null : index;
  if (targeting) {
    targeting = false;
    render();
    control = main.querySelector(`[data-action="select"][data-value="${index}"]`);
    control?.focus();
  }
  main.querySelector('.playing-card[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
  control?.setAttribute("aria-pressed", String(selected !== null));
  const details = main.querySelector("#card-details");
  details.innerHTML = handDetail(state.game);
  if (selected !== null) details.scrollIntoView({ block: "nearest" });
}

async function copyInvite() {
  const link = inviteUrl(state.code);
  try {
    await navigator.clipboard.writeText(link);
    showNotice("Link d’invito copiato.");
  } catch {
    const wrapper = document.querySelector("#invite-field");
    const input = document.querySelector("#invite-link");
    if (wrapper && input) {
      wrapper.hidden = false;
      input.focus();
      input.select();
    } else {
      showNotice(`Codice stanza: ${state.code}`);
    }
  }
}

main.addEventListener("input", event => {
  if (event.target.id === "player-name") playerName = event.target.value;
  if (event.target.id === "room-code") {
    code = event.target.value.toUpperCase().replace(/[^2-9A-HJ-NP-Z]/g, "");
    event.target.value = code;
  }
});

main.addEventListener("submit", event => {
  if (event.target.id !== "setup") return;
  event.preventDefault();
  if (mode === "join" && code.length !== 7) {
    showNotice("Inserisci il codice stanza di 7 caratteri.", false, true);
    return;
  }
  void send(mode, { name: playerName.trim(), code });
});

document.addEventListener("click", event => {
  const control = event.target.closest("[data-action]");
  if (!control) return;
  const { action, value } = control.dataset;
  const index = Number(value);
  if (action === "rules") {
    rules.showModal();
    return;
  }
  if (busy) return;
  switch (action) {
    case "forget": reset(); break;
    case "mode":
      mode = value;
      render();
      main.querySelector(`[data-action="mode"][data-value="${mode}"]`).focus({ preventScroll: true });
      break;
    case "copy": void copyInvite(); break;
    case "leave": case "start": case "rematch":
      void send(action);
      break;
    case "select": updateSelection(index, control); break;
    case "pick-target": targeting = true; render(true); break;
    case "cancel-target": targeting = false; render(true); break;
    case "play": move("play", { index: selected }); break;
    case "target": move("play", { index: selected, target: index }); break;
    case "give": case "steal": move(action, { index }); break;
    case "draw": case "counter": case "pass": case "defuse": case "eliminate": case "hide-future":
      move(action);
      break;
  }
});

setInterval(() => {
  const label = main.querySelector("[data-countdown]");
  if (!label) return;
  const seconds = Math.max(0, Math.ceil((Number(label.dataset.countdown) - Date.now() - offset) / 1000));
  label.textContent = `${seconds} s`;
}, 250);
document.addEventListener("visibilitychange", () => { if (!document.hidden && session) void sync(); });

addRules();
render();
if (session) void sync();
