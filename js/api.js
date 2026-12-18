// The ONLY file that talks to Supabase. Everything else calls the functions exported here.
// Each export maps 1:1 to one of the Postgres functions we created.
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_KEY } from "./config.js";

const client = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false }, // we don't use Supabase accounts
});

let passcode = "";
export function setPasscode(p) { passcode = p; }

// Calls a database function, adding the passcode every time.
async function call(fn, args = {}) {
  const { data, error } = await client.rpc(fn, { p_passcode: passcode, ...args });
  if (error) {
    const err = new Error(error.message);
    err.wrongPasscode = /wrong passcode/i.test(error.message);
    if (err.wrongPasscode) window.dispatchEvent(new CustomEvent("bt:wrong-passcode"));
    throw err;
  }
  return data;
}

// --- reads ---
export const getLeaderboard = () => call("get_leaderboard");
export const getMatches = (includeDeleted = false, limit = null) =>
  call("get_matches", { p_include_deleted: includeDeleted, p_limit: limit }); // limit null = all
export const getPlayerSummary = (playerId) => call("get_player_summary", { p_player_id: playerId });
export const getMatchLog = (matchId) => call("get_match_log", { p_match_id: matchId });
// every player's rating before/after every match, oldest first (for stats + "since last session")
export const getRatingHistory = () => call("get_rating_history");
export const getAvatars = () => call("get_avatars"); // [{ id, avatar }] for players who've drawn one

// --- writes ---
export const addPlayer = (name) => call("add_player", { p_name: name });
// avatar: 64-char hex string (16x16 pixels), or null to go back to the initial
export const setAvatar = (playerId, avatar) =>
  call("set_avatar", { p_player_id: playerId, p_avatar: avatar });

export const submitMatch = ({ by, a1, a2, b1, b2, scoreA, scoreB, playedAt }) =>
  call("submit_match", {
    p_by: by, p_a1: a1, p_a2: a2, p_b1: b1, p_b2: b2,
    p_score_a: scoreA, p_score_b: scoreB, p_played_at: playedAt, // undefined -> database default (today)
  });

export const editMatch = ({ by, matchId, a1, a2, b1, b2, scoreA, scoreB, playedAt }) =>
  call("edit_match", {
    p_by: by, p_match_id: matchId, p_a1: a1, p_a2: a2, p_b1: b1, p_b2: b2,
    p_score_a: scoreA, p_score_b: scoreB, p_played_at: playedAt,
  });

export const setMatchDeleted = ({ by, matchId, deleted }) =>
  call("set_match_deleted", { p_by: by, p_match_id: matchId, p_deleted: deleted });
