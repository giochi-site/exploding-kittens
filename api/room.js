"use strict";

const { roomRequest, RoomError } = require("../lib/room");
const { redisStore } = require("../lib/store");

function handlerFor(getStore) {
  return async function handler(req, res) {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "private, no-store");
    function send(status, value) {
      res.statusCode = status;
      res.end(JSON.stringify(value));
    }
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      send(405, { error: "Usa il metodo POST." });
      return;
    }
    if (!/^application\/json(?:;|$)/i.test(req.headers["content-type"] ?? "")) {
      send(415, { error: "Formato della richiesta non valido." });
      return;
    }

    try {
      let payload = req.body;
      if (payload === undefined) {
        let body = "";
        for await (const chunk of req) {
          body += chunk;
          if (Buffer.byteLength(body) > 2048) throw new RoomError(413, "Richiesta troppo grande.");
        }
        payload = body;
      }
      if (typeof payload === "string") {
        try {
          payload = JSON.parse(payload);
        } catch {
          throw new RoomError(400, "Richiesta non valida.");
        }
      }
      if (Buffer.byteLength(JSON.stringify(payload) ?? "") > 2048) {
        throw new RoomError(413, "Richiesta troppo grande.");
      }
      send(200, await roomRequest(getStore(), payload, req.headers.authorization));
    } catch (error) {
      if (error instanceof RoomError) {
        send(error.status, { error: error.message });
      } else {
        console.error("[Miccia]", error.message);
        send(503, { error: "Il servizio delle stanze è momentaneamente indisponibile." });
      }
    }
  };
}

module.exports = handlerFor(redisStore);
module.exports.handlerFor = handlerFor;
