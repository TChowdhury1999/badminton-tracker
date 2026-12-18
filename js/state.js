// Shared app state + the small localStorage wrapper (per device, per browser).
import * as api from "./api.js";

const PREFIX = "bt."; // namespace so we never clash with other apps on the same origin
export const store = {
  get(key) { try { return localStorage.getItem(PREFIX + key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(PREFIX + key, value); } catch { /* storage blocked */ } },
  remove(key) { try { localStorage.removeItem(PREFIX + key); } catch { /* ignore */ } },
};

// players: rows from get_leaderboard ({ id, name, rating, games, wins }) plus `avatar`
// (hex string or null) merged in from get_avatars; meId: who is using this device
export const state = { players: [], meId: null };

export async function refreshPlayers() {
  // Both requests run at the same time. If get_avatars fails (e.g. its SQL hasn't been run yet),
  // we carry on without pictures rather than breaking the app. A wrong passcode still throws,
  // because getLeaderboard fails too.
  const [players, avatars] = await Promise.all([
    api.getLeaderboard(),
    api.getAvatars().catch(() => []),
  ]);
  const byId = new Map(avatars.map((a) => [a.id, a.avatar]));
  for (const p of players) p.avatar = byId.get(p.id) || null;
  state.players = players;
  return state.players;
}

export function me() {
  return state.players.find((p) => p.id === state.meId) || null;
}

export function setMe(id) {
  state.meId = id;
  store.set("me", String(id));
}
