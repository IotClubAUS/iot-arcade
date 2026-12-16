// Top 10 per game, saved in this browser (localStorage).
const Scores = (() => {
  const KEY = 'iot-arcade-scores';
  let data = {};
  try {
    data = JSON.parse(localStorage.getItem(KEY)) || {};
  } catch { /* storage blocked or damaged: start empty */ }

  // Nova Squadron saves its own board; show its top 10 here too
  function novaList() {
    try {
      return JSON.parse(localStorage.getItem('novaSquadron.board.v2') || '[]')
        .sort((a, b) => b.score - a.score)
        .slice(0, 10)
        .map((e) => ({ name: String(e.name), score: Number(e.score), device: `wave ${e.wave || 1}` }));
    } catch {
      return [];
    }
  }
  const list = (game) => (game === 'nova' ? novaList() : Array.isArray(data[game]) ? data[game] : []);
  const better = (a, b, lowWins) => (lowWins ? a < b : a > b);

  return {
    list,
    qualifies(game, score, lowWins) {
      const rows = list(game);
      return rows.length < 10 || better(score, rows[rows.length - 1].score, lowWins);
    },
    add(game, entry, lowWins) {
      data[game] = [...list(game), entry]
        .sort((a, b) => (lowWins ? a.score - b.score : b.score - a.score))
        .slice(0, 10);
      try {
        localStorage.setItem(KEY, JSON.stringify(data));
      } catch { /* still shown until the page closes */ }
    },
  };
})();
