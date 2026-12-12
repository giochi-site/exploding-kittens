"use strict";

const ROOM_TTL = 12 * 60 * 60;
const COMPARE_AND_SET = `
  if redis.call("GET", KEYS[1]) ~= ARGV[1] then return 0 end
  redis.call("SET", KEYS[1], ARGV[2], "EX", ARGV[3])
  return 1
`;

function redisStore() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error("Missing Redis configuration");

  async function command(...args) {
    const response = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw new Error(`Redis HTTP ${response.status}`);
    const payload = await response.json();
    if (payload.error) throw new Error("Redis rejected the operation");
    return payload.result;
  }

  const key = code => `miccia:room:${code}`;
  return {
    read: code => command("GET", key(code)),
    create: async (code, value) => (await command("SET", key(code), value, "EX", ROOM_TTL, "NX")) === "OK",
    write: async (code, previous, value) =>
      Number(await command("EVAL", COMPARE_AND_SET, 1, key(code), previous, value, ROOM_TTL)) === 1,
  };
}

function memoryStore() {
  const rooms = new Map();
  function read(code) {
    const entry = rooms.get(code);
    if (entry?.expires > Date.now()) return entry.value;
    rooms.delete(code);
    return null;
  }
  function save(code, value) {
    rooms.set(code, { value, expires: Date.now() + ROOM_TTL * 1000 });
    return true;
  }
  return {
    read,
    create: (code, value) => read(code) === null && save(code, value),
    write: (code, previous, value) => read(code) === previous && save(code, value),
  };
}

module.exports = { redisStore, memoryStore };
