// Stats worked out from the database's rating history + match list.
// Nothing here changes a rating: Elo is still only calculated in the database.
// This file just reads those numbers back and summarises them.

// ---------- rating history ----------
// rows from get_rating_history -> lookups by player and by match, in replay order (date, then match id)
export function buildHistory(rows) {
  const sorted = rows
    .map((r) => ({
      matchId: Number(r.match_id),
      date: r.played_at,                     // "2026-12-14"
      playerId: Number(r.player_id),
      before: Number(r.rating_before),
      after: Number(r.rating_after),
    }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.matchId - b.matchId));

  const byPlayer = new Map();                // playerId -> [row, row, ...] oldest first
  const byMatch = new Map();                 // matchId  -> Map(playerId -> row)
  for (const r of sorted) {
    if (!byPlayer.has(r.playerId)) byPlayer.set(r.playerId, []);
    byPlayer.get(r.playerId).push(r);
    if (!byMatch.has(r.matchId)) byMatch.set(r.matchId, new Map());
    byMatch.get(r.matchId).set(r.playerId, r);
  }
  return { byPlayer, byMatch };
}

// Rank of `id` among the ratings in `map` (1 = best). Equal ratings share a rank. null = not ranked.
function rankOf(id, map) {
  if (!map.has(id)) return null;
  const mine = map.get(id);
  let rank = 1;
  for (const r of map.values()) if (r > mine + 1e-9) rank++;
  return rank;
}

// Groups one player's history rows by day: [{ date, rows, start, end, change }]
export function sessionsOf(rows) {
  const out = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && last.date === r.date) last.rows.push(r);
    else out.push({ date: r.date, rows: [r] });
  }
  for (const s of out) {
    s.start = s.rows[0].before;
    s.end = s.rows[s.rows.length - 1].after;
    s.change = s.end - s.start;
  }
  return out;
}

// ---------- dashboard: "since your last session" ----------
// We never play past midnight, so a session = one day. Your last session is the last day you
// played (today if you've played today). Rating change = now vs the start of that day.
// Rank change = your rank now vs your rank just before that day started.
export function sessionSummary(hist, players, meId) {
  const meRow = players.find((p) => p.id === meId);
  const rankedNow = new Map(players.filter((p) => p.games > 0).map((p) => [p.id, Number(p.rating)]));
  const summary = {
    rating: meRow ? Number(meRow.rating) : null,
    rank: rankOf(meId, rankedNow),
    ranked: rankedNow.size,
    day: null,                               // stays null if you haven't played yet
  };

  const mine = hist.byPlayer.get(meId) || [];
  if (!mine.length) return summary;

  const day = mine[mine.length - 1].date;
  const dayGames = mine.filter((g) => g.date === day);

  // Everyone's rating just before that day (their last game before it). No game yet = unranked.
  const before = new Map();
  for (const p of players) {
    let last = null;
    for (const g of hist.byPlayer.get(p.id) || []) {
      if (g.date < day) last = g; else break;
    }
    if (last) before.set(p.id, last.after);
  }
  const rankBefore = rankOf(meId, before);

  return {
    ...summary,
    day,
    sessionGames: dayGames.length,
    ratingChange: mine[mine.length - 1].after - dayGames[0].before,
    rankBefore,
    rankChange: rankBefore == null || summary.rank == null ? null : rankBefore - summary.rank, // + = moved up
  };
}

// ---------- My stats ----------
const UNDERDOG = 0.5;    // your side's win chance below this = you were the underdog
const CLOSE = 2;         // won/lost by this many points or fewer = a close game

// Chance that side (p1, p2) beats side (q1, q2), from their ratings going into the match.
// The same formula the database uses for "expected score".
function winChance(ratings, p1, p2, q1, q2) {
  const r = (id) => (ratings.get(id) ? ratings.get(id).before : 1000);
  const mine = (r(p1) + r(p2)) / 2;
  const theirs = (r(q1) + r(q2)) / 2;
  return 1 / (1 + 10 ** ((theirs - mine) / 400));
}

// Everything the My stats page shows for one player.
// matches: rows from get_matches (non-deleted). Returns { games: [], ... } (games empty = never played).
export function playerStats(meId, hist, matches) {
  const matchById = new Map(matches.map((m) => [Number(m.id), m]));
  const games = [];

  for (const r of hist.byPlayer.get(meId) || []) {
    const m = matchById.get(r.matchId);
    if (!m) continue;
    const ids = [m.a1, m.a2, m.b1, m.b2].map(Number);
    const names = new Map([[ids[0], m.a1_name], [ids[1], m.a2_name], [ids[2], m.b1_name], [ids[3], m.b2_name]]);
    const onA = ids[0] === meId || ids[1] === meId;
    const [s1, s2, o1, o2] = onA ? ids : [ids[2], ids[3], ids[0], ids[1]];
    const partnerId = s1 === meId ? s2 : s1;
    const myScore = onA ? m.score_a : m.score_b;
    const oppScore = onA ? m.score_b : m.score_a;
    games.push({
      matchId: r.matchId,
      date: r.date,
      before: r.before,
      after: r.after,
      delta: r.after - r.before,
      won: myScore > oppScore,
      myScore, oppScore,
      partner: { id: partnerId, name: names.get(partnerId) },
      opponents: [{ id: o1, name: names.get(o1) }, { id: o2, name: names.get(o2) }],
      winChance: winChance(hist.byMatch.get(r.matchId), s1, s2, o1, o2),
    });
  }

  const stats = { games };
  if (!games.length) return stats;

  const wins = games.filter((g) => g.won).length;
  stats.wins = wins;
  stats.losses = games.length - wins;
  stats.winRate = wins / games.length;

  // peak rating
  stats.peak = games.reduce((best, g) => (g.after > best.after ? g : best), games[0]);

  // sessions (one per day played) and the best one
  const byDay = new Map();
  for (const g of games) {
    if (!byDay.has(g.date)) byDay.set(g.date, []);
    byDay.get(g.date).push(g);
  }
  stats.sessions = [...byDay].map(([date, gs]) => ({
    date,
    games: gs.length,
    wins: gs.filter((g) => g.won).length,
    change: gs[gs.length - 1].after - gs[0].before,
    end: gs[gs.length - 1].after,
  }));
  stats.bestSession = stats.sessions.reduce((b, s) => (s.change > b.change ? s : b), stats.sessions[0]);

  // streaks
  const last = games[games.length - 1];
  let n = 0;
  for (let i = games.length - 1; i >= 0 && games[i].won === last.won; i--) n++;
  stats.streak = { won: last.won, length: n };
  let run = 0, longest = 0;
  for (const g of games) { run = g.won ? run + 1 : 0; longest = Math.max(longest, run); }
  stats.longestWinStreak = longest;

  // close games, and how you do as underdog / favourite
  const record = (list) => ({ games: list.length, wins: list.filter((g) => g.won).length });
  stats.close = record(games.filter((g) => Math.abs(g.myScore - g.oppScore) <= CLOSE));
  stats.asUnderdog = record(games.filter((g) => g.winChance < UNDERDOG));
  stats.asFavourite = record(games.filter((g) => g.winChance >= UNDERDOG));

  // partners and opponents
  const partners = new Map();
  const opponents = new Map();
  const bump = (map, who) => {
    if (!map.has(who.id)) map.set(who.id, { id: who.id, name: who.name, games: 0, wins: 0, elo: 0, underdogWins: 0, bestUpset: null });
    return map.get(who.id);
  };
  for (const g of games) {
    const p = bump(partners, g.partner);
    p.games++; p.elo += g.delta;
    if (g.won) p.wins++;
    if (g.won && g.winChance < UNDERDOG) {
      p.underdogWins++;
      if (!p.bestUpset || g.winChance < p.bestUpset.winChance) p.bestUpset = g;
    }
    for (const o of g.opponents) {
      const op = bump(opponents, o);
      op.games++; op.elo += g.delta;
      if (g.won) op.wins++;
    }
  }
  const partnerList = [...partners.values()];
  const opponentList = [...opponents.values()];

  // Top 3 teammates: most Elo gained together. Elo already pays less for wins you were expected
  // to get, so partnering the best player doesn't automatically put them top.
  stats.bestTeammates = [...partnerList].sort((a, b) => b.elo - a.elo).slice(0, 3);

  // Underdog duo: the partner you've won the most games with when the odds said you'd lose.
  stats.underdogDuo = partnerList
    .filter((p) => p.underdogWins > 0)
    .sort((a, b) => b.underdogWins - a.underdogWins || a.bestUpset.winChance - b.bestUpset.winChance)[0] || null;

  // Nemeses: the opponents you've lost the most Elo to.
  stats.nemeses = opponentList.filter((o) => o.elo < 0).sort((a, b) => a.elo - b.elo).slice(0, 3);
  // Favourite opponent: the one you've taken the most Elo from.
  stats.favouriteOpponent = opponentList.filter((o) => o.elo > 0).sort((a, b) => b.elo - a.elo)[0] || null;

  // highlights
  const winsList = games.filter((g) => g.won);
  const lossList = games.filter((g) => !g.won);
  stats.biggestUpset = winsList.length ? winsList.reduce((b, g) => (g.winChance < b.winChance ? g : b)) : null;
  stats.bestGame = games.reduce((b, g) => (g.delta > b.delta ? g : b));
  stats.toughestLoss = lossList.length ? lossList.reduce((b, g) => (g.delta < b.delta ? g : b)) : null;

  return stats;
}

// You vs one other player: record as partners and as opponents (from your side).
export function headToHead(stats, otherId) {
  const together = stats.games.filter((g) => g.partner.id === otherId);
  const against = stats.games.filter((g) => g.opponents.some((o) => o.id === otherId));
  const rec = (list) => ({ games: list.length, wins: list.filter((g) => g.won).length });
  return { together: rec(together), against: rec(against) };
}
