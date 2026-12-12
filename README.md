# Miccia! Multiplayer

Gioco di carte online per 2–5 persone. L’host crea una stanza, condivide il codice o il link e avvia la partita quando ci sono tutti. Ogni giocatore usa il proprio dispositivo e vede soltanto la propria mano.

Il mazzo comprende 37 illustrazioni originali per le carte azione, le bombe e i disinneschi. Forbici, Rimbalzo, Rocchetto e Scoppio hanno due copie della metà sinistra e due della metà destra. Quando giochi due carte con lo stesso nome, sul tavolo appare l’illustrazione completa.

Il tavolo si adatta a 2–5 giocatori. Ogni partecipante vede la propria mano in basso, con le mani degli altri coperte e ruotate verso il loro posto. Le mosse animate seguono lo stato condiviso della stanza e rispettano l’impostazione di sistema per il movimento ridotto.

## Pubblicazione su GitHub e Vercel

1. **GitHub.** Estrai lo ZIP e carica il contenuto in un nuovo repository. Metti `vercel.json`, `package.json` e le cartelle `api`, `lib` e `public` nella radice del repository.
2. **Vercel.** Scegli **Add New → Project** e importa il repository GitHub. Se ti viene chiesto il preset, scegli **Other**. Usa la radice del repository come **Root Directory**. La configurazione inclusa indica a Vercel quali file servire. Avvia il deploy. [Guida Vercel per GitHub](https://vercel.com/docs/git/vercel-for-github)
3. **Database delle stanze.** Nel Marketplace di Vercel aggiungi **Upstash Redis**, crea un database e collegalo al progetto Miccia. In **Settings → Environment Variables** del progetto verifica che `KV_REST_API_URL` e `KV_REST_API_TOKEN` siano disponibili per **Production**. Se usi un database Upstash già esistente, puoi impostare `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN` al loro posto. Inserisci il token soltanto nelle variabili di Vercel. [Guida all’integrazione Upstash](https://upstash.com/docs/redis/howto/vercelintegration)
4. **Ridistribuisci.** Usa **Deployments → Redeploy** per applicare le variabili al sito. Apri l’URL di produzione, crea una stanza e prova il link d’invito da un secondo dispositivo. L’host può avviare la partita quando ci sono almeno due giocatori.

Se il sito si apre ma la creazione della stanza restituisce «Il servizio delle stanze è momentaneamente indisponibile», verifica il collegamento al database, le due variabili per **Production** e il deploy successivo alla loro aggiunta.

## Prova locale

Con Node.js 22, entra nella cartella estratta e avvia `npm start`. Apri [Miccia in locale](http://127.0.0.1:3000/) in due schede separate. Il server locale conserva le stanze in memoria fino al riavvio. Per eseguire le verifiche automatiche usa `npm test`.

## Come funzionano le stanze

- Per riprendere la stessa mano dopo un’interruzione, aggiorna la scheda in cui stavi giocando.
- Chi ha un **No!** in mano può passare o giocarlo entro 15 secondi se l’ultima carta è stata giocata da un altro giocatore. Ogni No! riapre il conto alla rovescia. La giocata si risolve subito quando nessuno può più reagire.
- Un suono avvisa quando inizia il tuo turno. Un altro suona quando puoi reagire con **No!**. Puoi attivarli o disattivarli sopra il tavolo. Il browser può richiedere un clic sulla pagina per abilitare l’audio.
- Quando una coppia ruba una carta coperta, chi la prende e chi la perde vedono la carta ingrandita e il suo nome nel resoconto della mossa.
- **Attacco** chiude i tuoi turni rimanenti e ne assegna due al prossimo giocatore. **Salta** ne consuma uno solo.
- Le stanze scadono dopo 12 ore dall’ultima modifica.
