(function () {
  "use strict";

  const cards = {
    bomb:    { name: "Bomba", count: 4, mark: "✹", color: "coral", text: "Se la peschi, usa un Disinnesca bomba oppure vieni eliminato." },
    defuse:  { name: "Disinnesca bomba", count: 6, mark: "✚", color: "jade", text: "Evita l’eliminazione e rimette la bomba in un punto casuale del mazzo." },
    attack:  { name: "Attacco", count: 4, mark: "ϟ", color: "coral", text: "Finisci senza pescare. Il prossimo giocatore deve fare due turni di fila." },
    favor:   { name: "Favore", count: 4, mark: "♥", color: "pink", text: "Scegli un giocatore. Ti darà una carta dalla sua mano, scelta da lui." },
    no:      { name: "No!", count: 5, mark: "×", color: "coral", text: "Annulla una carta o un altro No!, anche fuori turno. Bomba e Disinnesca bomba non si possono annullare." },
    shuffle: { name: "Mescola", count: 5, mark: "⤨", color: "jade", text: "Mescola il mazzo di pesca." },
    skip:    { name: "Salta", count: 4, mark: "»", color: "blue", text: "Termina un turno senza pescare. Se devi fare due turni, ne resta ancora uno." },
    future:  { name: "Prevedi il futuro", count: 5, mark: "◉", color: "gold", text: "Guarda in segreto le prime tre carte del mazzo. Restano nello stesso ordine." },
    moon:    { name: "Luna", count: 4, mark: "☾", color: "violet", special: true },
    comet:   { name: "Cometa", count: 4, mark: "✧", color: "blue", special: true },
    planet:  { name: "Pianeta", count: 4, mark: "⊙", color: "jade", special: true },
    star:    { name: "Stella", count: 4, mark: "✶", color: "gold", special: true },
  };
  const specialText = "Gioca due carte uguali per scegliere e rubare una carta coperta dalla mano di un altro giocatore.";

  if (typeof module !== "undefined") module.exports = { cards, specialText };
  else window.Miccia = { cards, specialText };
})();
