// Shared app state + the small localStorage wrapper (per device, per browser).
import * as api from "./api.js";

const PREFIX = "bt."; // namespace so we never clash with other apps on the same origin
export const store = {
  get(key) { try { return localStorage.getItem(PREFIX + key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(PREFIX + key, value); } catch { /* storage blocked */ } },
  remove(key) { try { localStorage.removeItem(PREFIX + key); } catch { /* ignore */ } },
};

// players: rows from get_leaderboard ({ id, name, rating, games, wins }); meId: who is using this device
export const state = { players: [], meId: null };

export async function refreshPlayers() {
  state.players = await api.getLeaderboard();
  return state.players;
}

export function me() {
  return state.players.find((p) => p.id === state.meId) || null;
}

export function setMe(id) {
  state.meId = id;
  store.set("me", String(id));
}
