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
    moon:    { name: "Forbici", count: 4, mark: "✂", color: "violet", special: true },
    comet:   { name: "Rimbalzo", count: 4, mark: "⤴", color: "blue", special: true },
    planet:  { name: "Rocchetto", count: 4, mark: "◎", color: "jade", special: true },
    star:    { name: "Scoppio", count: 4, mark: "✷", color: "gold", special: true },
  };
  const specialText = "Gioca due carte uguali per scegliere e rubare una carta coperta dalla mano di un altro giocatore.";

  const bombTiles = [0, 2, 3, 4];

  function artwork(kind, variant) {
    const card = cards[kind];
    if (!card) return null;
    const index = Number.isInteger(variant) && variant >= 0 && variant < card.count ? variant : 0;
    const file = `art/${kind}.jpg`;
    if (card.special) return { file, x: (index % 2) * 100, y: 0, size: "200% 100%" };
    const tile = kind === "bomb" ? bombTiles[index] : index;
    return { file, x: (tile % 3) * 50, y: Math.floor(tile / 3) * 100, size: "300% 200%" };
  }

  const catalog = { cards, specialText, artwork };
  if (typeof module !== "undefined") module.exports = catalog;
  else window.Miccia = catalog;
})();
