// Regression harness for files/solchess/index.html — loads the two inline <script>
// blocks into a DOM-less VM (boot() is skipped because `window` is undefined)
// and exercises the pure core: mainline parse (GTM), full-variation tree
// parse, mainline traversal, navigation helpers, authoring (add ply), and the
// browse PGN export round-trip. Run: node scripts/test-solchess.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../files/solchess/index.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
if (scripts.length !== 2) {
  console.error(`expected 2 inline scripts in solchess/index.html, found ${scripts.length}`);
  process.exit(1);
}

const ctx = vm.createContext({
  console, setTimeout, clearTimeout, setInterval, clearInterval,
  // the app registers a global keydown listener at load time; the harness is
  // DOM-less, so a no-op document stub keeps the pure core loadable
  document: { addEventListener: () => {} },
});
try {
  vm.runInContext(scripts[0], ctx, { filename: 'solchess-engine.js' });
  vm.runInContext(scripts[1], ctx, { filename: 'solchess-app.js' });
} catch (e) {
  console.error('script load failed:', e);
  process.exit(1);
}

let fails = 0;
const ok = (cond, label) => {
  if (cond) { console.log('  ok   ' + label); return; }
  fails++;
  console.error('  FAIL ' + label);
};
const run = (expr) => vm.runInContext(expr, ctx, { filename: 'test-expr.js' });

// ── fixtures ──
const PGN1 = [
  '[Event "Test"]',
  '[White "Alice"]',
  '[Black "Bob"]',
  '[Result "1-0"]',
  '',
  '{An instructive game.} 1. e4 e5 2. Nf3 $14 {main note} (2. f4!? {risky} 2... exf4) 2... Nc6 3. Bb5 1-0',
].join('\n');

const PGN2 = [
  '[Event "T2"]',
  '[White "W"]',
  '[Black "B"]',
  '[Result "*"]',
  '',
  '1. e4 (1. d4 d5 (1... Nf6)) 1... e5',
].join('\n');

console.log('load & globals');
ok(typeof run('parseGameTree') === 'function', 'parseGameTree defined');
ok(typeof run('bAddPly') === 'function', 'bAddPly defined');
ok(typeof run('browsePgnText') === 'function', 'browsePgnText defined');
ok(run('Object.keys(BOARD_THEMES).length') >= 4, 'board themes present');
ok(run('state.boardTheme') === 'wood', 'default board theme (sandbox-safe)');

console.log('GTM per-move timer');
ok(run('fmtTimer(0)') === '0:00', 'timer format 0:00');
ok(run('fmtTimer(65000)') === '1:05', 'timer format 1:05');
ok(run('fmtTimer(3661000)') === '1:01:01', 'timer format 1:01:01');
ok(run('Array.isArray(state.stepTimes) && state.stepTimes.length === 0'), 'per-move times start empty');
ok(run('state.lastMoveMs === null && state.moveTimer.active === false'), 'move clock starts idle');
run("document.getElementById = () => null;");   // renderTimers/recordMoveTime become no-ops
// lockstep: the move clock is a difference of game-clock readings, so
// Game − Move ≡ the stamp taken at the last reveal, whatever the phase
run('state.timer.running = true; state.timer.elapsedMs = 10000; state.timer.anchor = Date.now() - 5000;');
run('state.moveTimer.active = true; state.moveTimer.startElapsedMs = 10000;');
ok(run('gameElapsed() >= 15000 && gameElapsed() < 16000'), 'gameElapsed folds the live span');
ok(run('moveElapsed() >= 5000 && moveElapsed() < 6000'), 'moveElapsed derives from the game clock');
ok(run('Math.abs((gameElapsed() - moveElapsed()) - 10000) < 50'), 'Game − Move = reveal stamp (lockstep)');
run('recordMoveTime(0);');
ok(run('state.stepTimes[0] >= 5000 && state.stepTimes[0] < 6000 && state.lastMoveMs === state.stepTimes[0]'), 'reveal freezes the move duration');
ok(run('state.moveTimer.active === false && moveElapsed() === 0'), 'move clock inactive at 0 after reveal');
run('state.moveTimer.active = true;');   // next guess, as advanceClick does
ok(run('Math.abs((gameElapsed() - moveElapsed()) - state.moveTimer.startElapsedMs) < 50'), 'next move stays on the game phase');
run('pauseTimer();');
ok(run('state.timer.running === false && moveElapsed() === gameElapsed() - state.moveTimer.startElapsedMs'), 'pause freezes both clocks together');
run('state.timer.running = false; state.timer.elapsedMs = 0; state.timer.anchor = 0;');
run('state.moveTimer.active = false; state.moveTimer.startElapsedMs = 0; state.stepTimes = []; state.lastMoveMs = null;');
run('state.steps = [{ answer: { n: 2, turn: "w", pi: 0 }, after: { n: 2, turn: "b", pi: 1 } }]; state.stepTimes = [4200];');
ok(run('stepTimeFor({ n: 2, turn: "w", pi: 0 })') === 4200, 'step time lookup on the guessed move');
ok(run('stepTimeFor({ n: 2, turn: "b", pi: 1 })') === 4200, 'step time mirrored to the reply side (same move number)');
ok(run('stepTimeFor({ n: 3, turn: "w", pi: 2 })') === null, 'no step time for other move numbers');
run('state.steps = []; state.stepTimes = [];');

console.log('GTM per-move time export mirrored both sides (v2.34)');
{
  const plies = [
    { n: 1, turn: 'w', san: 'e4', pi: 0 },
    { n: 1, turn: 'b', san: 'e5', pi: 1 },
    { n: 2, turn: 'w', san: 'Nf3', pi: 2 },
    { n: 2, turn: 'b', san: 'Nc6', pi: 3 },
    { n: 3, turn: 'w', san: 'Bb5', pi: 4 },
  ];
  run('state.skipMoves = 0;');
  run(`globalThis.__pl = ${JSON.stringify(plies)};`);
  ok(run('(() => { const m = moveTimesByPlyFor(__pl, "white", [4200, 3100]); return m[0] === 4200 && m[1] === 4200 && m[2] === 3100 && m[3] === 3100 && m[4] === undefined; })()'),
    'white guess times mirrored onto White + Black plies of each move');
  ok(run('(() => { const m = moveTimesByPlyFor(__pl, "black", [1000, 2000]); return m[0] === 1000 && m[1] === 1000 && m[2] === 2000 && m[3] === 2000; })()'),
    'black guess times mirrored onto White + Black plies of each move');
  run('state.skipMoves = 6;');
}

console.log('collection next-available pin (v2.34)');
{
  run('sync.playedDoc = { games: { [playedKeyOf("Test", "1")]: { completedAt: "x" } } };');
  ok(run('nextAvailableIdx([{ idx: 1 }, { idx: 2 }, { idx: 3 }], "Test")') === 1,
    'first unplayed game in order');
  ok(run('nextAvailableIdx([{ idx: 3 }, { idx: 2 }, { idx: 1 }], "Test")') === 0,
    'follows the order passed in');
  ok(run('nextAvailableIdx([{ idx: 1 }], "Test")') === -1,
    'all played → no pin');
  run('sync.playedDoc = { games: {} };');
  ok(run('nextAvailableIdx([{ idx: 1 }, { idx: 2 }], "Test")') === 0,
    'nothing played → first game pinned');
  run('sync.playedDoc = null;');
}

console.log('collection played/unplayed bands (v2.36)');
{
  run('sync.playedDoc = { games: { [playedKeyOf("Test", "2")]: { completedAt: "x" }, [playedKeyOf("Test", "4")]: {} } };');
  run('globalThis.__sp = [{ idx: 1 }, { idx: 2 }, { idx: 3 }, { idx: 4 }, { idx: 5 }];');
  ok(run('(() => { const s = splitPlayedUnplayed(__sp, "Test"); return s.nextIdx === 0 && s.unplayed.map(g => g.idx).join(",") === "3,5" && s.played.map(g => g.idx).join(",") === "2,4"; })()'),
    'next = first unplayed; unplayed/played bands keep order');
  ok(run('(() => { const s = splitPlayedUnplayed([{ idx: 3 }, { idx: 1 }, { idx: 2 }], "Test"); return s.nextIdx === 0 && s.unplayed.map(g => g.idx).join(",") === "1" && s.played.map(g => g.idx).join(",") === "2"; })()'),
    'follows the order passed in within each band');
  ok(run('(() => { const s = splitPlayedUnplayed([{ idx: 1 }, { idx: 2 }], "Test"); return s.nextIdx === 0 && !s.unplayed.length && s.played.map(g => g.idx).join(",") === "2"; })()'),
    'single remaining unplayed → next + done only');
  ok(run('(() => { const s = splitPlayedUnplayed([{ idx: 2 }, { idx: 4 }], "Test"); return s.nextIdx === -1 && !s.unplayed.length && s.played.length === 2; })()'),
    'all played → no next pin, all done');
  run('sync.playedDoc = { games: {} };');
  ok(run('(() => { const s = splitPlayedUnplayed(__sp, "Test"); return s.nextIdx === 0 && s.unplayed.map(g => g.idx).join(",") === "2,3,4,5" && !s.played.length; })()'),
    'nothing played → next + unplayed only');
  run('sync.playedDoc = null;');
}

console.log('GTM configurable opening skip (v2.30)');
{
  ok(run('state.skipMoves') === 6, 'default skip = 6 full moves');
  ok(run('startMoveOf()') === 7, 'default guessing starts at move 7');
  const mk = (n) => {
    const plies = [];
    for (let m = 1; m <= n; m++) {
      plies.push({ n: m, turn: 'w', san: 'w' + m, pi: plies.length });
      plies.push({ n: m, turn: 'b', san: 'b' + m, pi: plies.length });
    }
    return plies;
  };
  run(`globalThis.__mkp = buildPairs(${JSON.stringify(mk(15))});`);
  ok(run('buildSteps(__mkp, "white", 7).steps.length') === 9, 'startMove 7 → white steps 7..15');
  ok(run('buildSteps(__mkp, "white", 13).steps[0].answer.n') === 13,
    'startMove 13 → first white answer move 13');
  ok(run('buildSteps(__mkp, "black", 13).steps[0].answer.turn') === 'b' &&
     run('buildSteps(__mkp, "black", 13).steps[0].answer.n') === 13,
    'startMove 13 → first black answer 13...');
  ok(run('visibleMoveRows(__mkp, "white", 7, 0).length') === 6,
    'pre-modal white skip 6 → 6 rows (moves 1..6)');
  ok(run('visibleMoveRows(__mkp, "black", 7, 0).length') === 7,
    'pre-modal black skip 6 → 7 rows (1..6 + White 7)');
  ok(run('visibleMoveRows(__mkp, "white", 13, 0).length') === 12,
    'pre-modal white skip 12 → 12 rows (moves 1..12)');
  ok(run('visibleMoveRows(__mkp, "white", 13, 0).slice(-1)[0].pair.n') === 12,
    'white skip 12 ends on move 12');
  ok(run('(() => { const r = visibleMoveRows(__mkp, "black", 13, 0); const x = r[r.length - 1]; return r.length === 13 && x.pair.n === 13 && x.showW && !x.showB; })()'),
    'pre-modal black skip 12 → 13 rows ending on White move 13 only');
  ok(run('visibleMoveRows(__mkp, "white", 1, 0).length') === 0,
    'skip 0 → no pre-modal rows');
  ok(run('setSkipMoves(12)') === true && run('state.skipMoves') === 12 &&
     run('startMoveOf()') === 13,
    'setSkipMoves(12) → persisted state, guessing starts at move 13');
  ok(run('setSkipMoves(-1)') === false && run('state.skipMoves') === 12,
    'negative skip rejected');
  run('setSkipMoves(6);');
  ok(run('startMoveOf()') === 7, 'reset skip to default 6');
}

console.log('GTM mainline parser regression');
run(`globalThis.__g = parsePgn(${JSON.stringify(PGN1)});`);
ok(run('__g.plies.length') === 5, 'GTM parse skips variations (5 mainline plies)');
ok(run('__g.plies[0].preComment') === 'An instructive game.', 'GTM pre-comment intact');
ok(run('__g.plies[2].comment') === 'main note', 'GTM comment attachment intact');
ok(run('__g.error') === null, 'GTM parse error-free');

console.log('collection rows: move count + result');
{
  // countPgnMoves: mirrors parsePgn's tokenizer (no legality replay)
  ok(run('countPgnMoves(' + JSON.stringify(PGN1) + ')') === 3,
    'countPgnMoves: 5 mainline plies → 3 full moves (variations/comments/NAGs skipped)');
  ok(run('countPgnMoves(' + JSON.stringify(PGN2) + ')') === 1,
    'countPgnMoves: 2 mainline plies → 1 full move');
  ok(run('countPgnMoves("1. e4 e5 2. Nf3 Nc6 3. Bb5 1-0")') === 3,
    'countPgnMoves: result token not counted');
  ok(run('countPgnMoves("1.e4 e5 2.Nf3")') === 2,
    'countPgnMoves: glued move numbers handled');
  ok(run('countPgnMoves("1. e4 {a (tricky) comment} e5 (1... c5 2. Nf3) 2. Nf3 *")') === 2,
    'countPgnMoves: comments + variations + result skipped');
  ok(run('countPgnMoves("1. e4 e5 2. Nf3!? Nc6 $14")') === 2,
    'countPgnMoves: quality glyphs + NAGs not counted');

  // enrichGame carries result + moves; rowMeta renders "N moves · result"
  run('globalThis.__eg = enrichGame(' + JSON.stringify(PGN1) + ', 1);');
  ok(run('__eg.result') === '1-0', 'enrichGame: Result tag captured');
  ok(run('__eg.moves') === 3, 'enrichGame: full move count attached');
  const meta = run('rowMeta(__eg, "round")');
  ok(meta === '3 moves · 1-0', 'rowMeta: "3 moves · 1-0" (moves before result)');
  ok(run('rowMeta(__eg, "round")').indexOf('3 moves') < run('rowMeta(__eg, "round")').indexOf('1-0'),
    'rowMeta: moves precede result');
  run('globalThis.__eg2 = enrichGame(' + JSON.stringify(PGN2) + ', 1);');
  ok(run('__eg2.result') === '*', 'enrichGame: ongoing result is *');
  ok(run('rowMeta(__eg2, "round")') === '1 move', 'rowMeta: singular move + ongoing result hidden');
  run('globalThis.__eg3 = enrichGame("[Event \\"E\\"]\\n[Round \\"3\\"]\\n[Result \\"1/2-1/2\\"]\\n[ECO \\"C67\\"]\\n\\n1. e4 e5 1/2-1/2", 1);');
  ok(run('rowMeta(__eg3, "round")') === 'Rd 3 · 1 move · 1/2-1/2 · C67',
    'rowMeta: Rd · moves · result · ECO');

  // count badge text/visibility (fake element; DOM-less harness)
  run('globalThis.__b = { textContent: "", hidden: true }; setCountBadge(__b, 10);');
  ok(run('__b.textContent') === '10 games' && run('__b.hidden') === false, 'badge: plural games');
  run('setCountBadge(__b, 1);');
  ok(run('__b.textContent') === '1 game' && run('__b.hidden') === false, 'badge: singular game');
  run('setCountBadge(__b, undefined);');
  ok(run('__b.hidden') === true, 'badge: hidden when count unknown');
}

console.log('tree parse: structure');
run(`globalThis.__t = parseGameTree(${JSON.stringify(PGN1)});`);
ok(run('__t.error') === null, 'tree parse error-free');
ok(run('__t.result') === '1-0', 'result captured');
ok(run('__t.root.children.length') === 1, 'single root continuation');
ok(run('__t.root.children[0].san') === 'e4', 'move 1 = e4');
ok(run('__t.root.children[0].preComment') === 'An instructive game.', 'pre-comment attached');
ok(run('__t.root.children[0].fen') === 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', 'fen after e4');
ok(run('__t.root.children[0].children[0].san') === 'e5', 'continuation e5');
ok(run('__t.root.children[0].children[0].children[0].san') === 'Nf3', 'continuation Nf3');
ok(run('__t.root.children[0].children[0].children[0].comment') === 'main note', 'post comment attached');
ok(run('__t.root.children[0].children[0].children[0].srcEval') === '+=', '$14 → eval glyph');
ok(run('__t.root.children[0].children[0].children[0].children[0].san') === 'Nc6', 'mainline Nc6 after variation');
ok(run('__t.root.children[0].children[0].children[1].san') === 'f4', 'variation alternative f4');
ok(run('__t.root.children[0].children[0].children[1].srcQual') === '!?', 'suffix !? → quality glyph');
ok(run('__t.root.children[0].children[0].children[1].comment') === 'risky', 'variation comment');
ok(run('__t.root.children[0].children[0].children[1].children[0].san') === 'exf4', 'variation continuation exf4');
ok(run('__t.root.children[0].children[0].children[1].children[0].n') === 2, 'variation move number');
ok(run('__t.root.children[0].children[0].children[1].children[0].turn') === 'b', 'variation turn');
ok(run('__t.root.children[0].children[0].children[1].children[0].fen') === 'rnbqkbnr/pppp1ppp/8/8/4Pp2/8/PPPP2PP/RNBQKBNR w KQkq - 0 3', 'variation fen after exf4');
ok(run('__t.root.children[0].children[0].children[0].children[0].children[0].san') === 'Bb5', 'mainline Bb5');
ok(run('__t.root.children[0].children[0].children[0].children[0].children[0].fen') === 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3', 'fen after Bb5');

console.log('tree parse: root-level + nested variations');
run(`globalThis.__t2 = parseGameTree(${JSON.stringify(PGN2)});`);
ok(run('__t2.error') === null, 'nested variation parse error-free');
ok(run('__t2.root.children.map(c => c.san).join(",")') === 'e4,d4', 'root-level variation attaches to root (e4,d4)');
ok(run('__t2.root.children[1].children.map(c => c.san).join(",")') === 'd5,Nf6', 'nested variation attaches to d4 (d5,Nf6)');
ok(run('__t2.root.children[1].children[1].n') === 1 && run('__t2.root.children[1].children[1].turn') === 'b', 'Nf6 numbered 1...');
ok(run('__t2.root.children[0].children[0].san') === 'e5', 'mainline resumes e5');

console.log('lenient broken variation (mainline unaffected)');
run(`globalThis.__lv = parseGameTree("1. e4 e5 (2... Nf6) 2. Nf3");`);
ok(run('__lv.error') === null, 'broken variation does not flag the game');
ok(run('__lv.root.children[0].children[0].children[0].san') === 'Nf3', 'mainline continues past broken variation');
run(`globalThis.__lm = parseGameTree("1. e4 e5 2. Ke3");`);
ok(run('__lm.error') === 'illegal move "Ke3"', 'broken MAINLINE still flags the error');

console.log('mainline chain (browse move-list order)');
run('globalThis.__f = []; { let x = __t.root; while (x) { if (x.san) __f.push(x.san); x = x.children[0] ?? null; } }');
ok(run('__f.join(",")') === 'e4,e5,Nf3,Nc6,Bb5', 'mainline chain order: ' + run('__f.join(",")'));

console.log('authoring (pure add)');
run(`
  globalThis.__mv = (from, to) => new Chess().moves({ verbose: true }).find(m => m.from === from && m.to === to) || null;
  globalThis.__mvAt = (fen, from, to) => { const b = new Chess(); b.load(fen); return b.moves({ verbose: true }).find(m => m.from === from && m.to === to) || null; };
  globalThis.__a = bAddPly(__t.root, __mv('d2', 'd4'));
`);
ok(run('__a && __a.san') === 'd4', 'authored d4 appended to root');
ok(run('__t.root.children.length') === 2, 'root children now [e4, d4]');
run('globalThis.__a2 = bAddPly(__t.root, __mv("d2", "d4"));');
ok(run('__a2 === __a && __t.root.children.length') === 2, 'duplicate SAN deduped (navigate, no dup)');
run('globalThis.__e4 = __t.root.children[0]; globalThis.__a3 = bAddPly(__e4, __mvAt(__e4.fen, "d7", "d5"));');
ok(run('__a3 && __a3.san') === 'd5', 'authored d5 as black alternative after e4');
ok(run('__e4.children.map(c => c.san).join(",")') === 'e5,d5', 'e4 children [e5, d5-alt]');
run('globalThis.__bad = bAddPly(__t.root, { from: "e2", to: "e5", san: "e5", promotion: undefined });');
ok(run('__bad') === null, 'fabricated illegal move rejected');

console.log('export round-trip (fresh tree)');
run(`globalThis.__xt = parseGameTree(${JSON.stringify(PGN1)});`);
run(`globalThis.__x = browsePgnText(__xt.headers, __xt.result, __xt.root);`);
ok(/\{An instructive game\.\} 1\. e4 e5 2\. Nf3 \$14 \{main note\} \(2\. f4!\? \{risky\} 2\.\.\. exf4\) 2\.\.\. Nc6 3\. Bb5 1-0/.test(run('__x')),
  'serialized movetext round-trips');
run(`globalThis.__rt = parseGameTree(__x);`);
ok(run('__rt.error') === null, 're-parse of export error-free');
ok(run('__rt.root.children[0].san') === 'e4' &&
   run('__rt.root.children[0].children[0].san') === 'e5' &&
   run('__rt.root.children[0].children[0].children[0].san') === 'Nf3' &&
   run('__rt.root.children[0].children[0].children[0].children[0].san') === 'Nc6' &&
   run('__rt.root.children[0].children[0].children[0].children[0].children[0].san') === 'Bb5',
  'round-trip mainline intact');
ok(run('__rt.root.children[0].children[0].children[1].san') === 'f4' &&
   run('__rt.root.children[0].children[0].children[1].comment') === 'risky' &&
   run('__rt.root.children[0].children[0].children[1].srcQual') === '!?' &&
   run('__rt.root.children[0].children[0].children[1].children[0].san') === 'exf4',
  'round-trip variation + comment + glyph intact');
ok(run('__rt.root.children[0].preComment') === 'An instructive game.', 'round-trip pre-comment intact');
ok(run('__rt.root.children[0].children[0].children[0].srcEval') === '+=', 'round-trip eval NAG intact');

console.log('error handling & results');
run(`globalThis.__e = parseGameTree("1. e4 e5 2. Ke3");`);
ok(run('__e.error') === 'illegal move "Ke3"', 'illegal move stops with error');
ok(run('__e.root.children[0].san') === 'e4' && run('__e.root.children[0].children[0].san') === 'e5', 'partial tree still browsable');
run(`globalThis.__r = parseGameTree("1. e4 1-0");`);
ok(run('__r.result') === '1-0', 'result token captured');
run(`globalThis.__f3 = parseGameTree("[Event \\"x\\"]\\n\\n1. d3 *");`);
ok(run('__f3.result') === '*', 'bare result * preserved');

console.log('unicode draw results (Lichess ½-½ exports)');
{
  const DRAWP = [
    '[Event "Draw"]',
    '[White "W"]',
    '[Black "B"]',
    '[Result "½-½"]',
    '',
    '1. e4 e5 2. Nf3 Nc6 ½-½',
  ].join('\n');
  run(`globalThis.__dp = parsePgn(${JSON.stringify(DRAWP)});`);
  ok(run('__dp.result') === '1/2-1/2', 'GTM: unicode draw header → 1/2-1/2');
  ok(run('__dp.error') === null, 'GTM: trailing ½-½ is a result, not an illegal move');
  ok(run('__dp.plies.length') === 4, 'GTM: all plies before the draw kept');
  run(`globalThis.__dt = parseGameTree(${JSON.stringify(DRAWP)});`);
  ok(run('__dt.result') === '1/2-1/2', 'tree: unicode draw header → 1/2-1/2');
  ok(run('__dt.error') === null, 'tree: trailing ½-½ is a result token');
  ok(run('cleanResult("½-½")') === '1/2-1/2', 'cleanResult normalizes ½-½');
  ok(run('cleanResult("½–½")') === '1/2-1/2', 'cleanResult normalizes en-dash ½–½');
  ok(run('normalizeResultText("[Result \\"½-½\\"]")').includes('1/2-1/2'), 'header text normalization');
  ok(run('normalizeResultText("1/2-1/2")') === '1/2-1/2', 'canonical token untouched');
  ok(run('cleanResult("*")') === '*' && run('cleanResult("")') === null, 'unknown/empty results still rejected');
}

console.log('annotation export is Lichess-safe');
{
  // Lichess import-pgn stops at a STANDALONE glyph token (spaced `!?` after
  // move 24 truncated a 48-move chapter). Quality glyphs must glue to the SAN;
  // eval NAGs stay spaced.
  run(`globalThis.__ap = parsePgn(${JSON.stringify(PGN1)});`);
  run(`globalThis.__ax = annotatedPgnFor({ ...__ap, raw: ${JSON.stringify(PGN1)} }, {
    0: { qual: '!?', eval: null },
    1: { qual: null, eval: '+=' },
    4: { qual: '!', eval: '-+' },
  });`);
  const ax = run('__ax');
  ok(/1\. e4!\? e5 \$14 2\. Nf3 \$14 \{main note\}.*3\. Bb5! \$19/.test(ax), 'glyphs glue, NAGs stay spaced: ' + ax.split('\n').pop());
  ok(!/(^|\s)[!?]+\s/.test(ax.split('\n').slice(4).join(' ')), 'no standalone glyph token in movetext');
  run(`globalThis.__axp = parsePgn(__ax);`);
  ok(run('__axp.error') === null, 'spliced export re-parses error-free');
  ok(run('__axp.plies.length') === 5, 'spliced export keeps every ply');
}

console.log('per-move time export uses Lichess %clk (v2.31)');
{
  run(`globalThis.__ap2 = parsePgn(${JSON.stringify(PGN1)});`);
  run(`globalThis.__at = annotatedPgnFor({ ...__ap2, raw: ${JSON.stringify(PGN1)} }, {}, 65000, { 2: 4200 });`);
  const at = run('__at');
  ok(at.includes('2. Nf3 { [%clk 0:00:04] }'), 'per-move time emitted as [%clk]: ' + at.split('\n').pop());
  ok(!/%emt/.test(at), 'no %emt tags emitted');
  ok(at.includes('{ Analysis time: 1:05 }'), 'analysis time comment intact');
}

console.log('GTM comment tags [Endgame]/[Crit] (v2.37)');
{
  run('globalThis.__tg = { eval: null, qual: "?", tags: [] };');
  ok(run('toggleAnnTag(__tg, "Crit")') === true && run('__tg.tags.join(",")') === 'Crit',
    'tag toggled on');
  ok(run('toggleAnnTag(__tg, "Crit")') === false && run('__tg.tags.join(",")') === '',
    'tag toggled off');
  run('toggleAnnTag(__tg, "Endgame"); toggleAnnTag(__tg, "Crit");');
  ok(run('__tg.tags.join(",")') === 'Endgame,Crit', 'canonical tag order');
  ok(run('annDisplayFor(__tg)') === '? [Endgame] [Crit]',
    'move-list display includes glyph + tags');
  run('sync.annotationsDoc = { games: { K: { p0: { qual: null, eval: null, tags: ["Crit"] } } } };');
  ok(run('annotationsForKey("K")[0].tags.join(",")') === 'Crit',
    'annotations doc round-trips tags');
  ok(run('annotationsForKey("K")[0].qual === null && annotationsForKey("K")[0].eval === null'),
    'tag-only annotation survives with null glyph/eval');
  run('sync.annotationsDoc = null;');
  run(`globalThis.__ap3 = parsePgn(${JSON.stringify(PGN1)});`);
  run(`globalThis.__at3 = annotatedPgnFor({ ...__ap3, raw: ${JSON.stringify(PGN1)} }, {
    0: { qual: null, eval: null, tags: ['Endgame'] },
    2: { qual: null, eval: null, tags: ['Crit'] },
  }, 0, { 2: 4000 });`);
  const at3 = run('__at3');
  ok(at3.includes('1. e4 { [Endgame] } e5 2. Nf3 { [Crit] [%clk 0:00:04] }'),
    'tags export into the move comment alongside [%clk]: ' + at3.split('\n').pop());
  run('globalThis.__ap3p = parsePgn(__at3);');
  ok(run('__ap3p.error') === null, 'tagged export re-parses error-free');
  // Lichess display rule (lila tree.scala): strip `[%…]` meta tokens from the
  // comment, parse `[%clk …]` anywhere → `[Endgame] [Crit]` stays visible.
  ok(at3.replace(/\[%[^\]]+\]/g, ' ').trim().includes('[Endgame]') &&
     at3.replace(/\[%[^\]]+\]/g, ' ').trim().includes('[Crit]'),
    'custom bracket tags survive Lichess meta stripping');
  run(`globalThis.__at3b = annotatedPgnFor({ ...__ap3, raw: ${JSON.stringify(PGN1)} }, {
    4: { qual: null, eval: null, tags: ['Endgame', 'Crit'] },
  }, 0, { 4: 5000 });`);
  ok(run('__at3b').includes('3. Bb5 { [Endgame] [Crit] [%clk 0:00:05] } 1-0'),
    'both tags keep canonical order before [%clk]');
}

console.log('GTM button recent plies: pair notation (v2.39)');
{
  const plies = [];
  for (let n = 1; n <= 8; n++) {
    plies.push({ pi: plies.length, n, turn: 'w', san: 'w' + n });
    plies.push({ pi: plies.length, n, turn: 'b', san: 'b' + n });
  }
  run(`globalThis.__rp = ${JSON.stringify(plies)};`);
  ok(run('lastPliesBefore(__rp, 10, 2).map(p => p.pi).join(",")') === '8,9',
    'lastPliesBefore returns the 2 plies before the anchor');
  ok(run('lastPliesBefore(__rp, 1, 2).map(p => p.pi).join(",")') === '0',
    'lastPliesBefore returns fewer near game start');
  ok(run('recentPairLines([__rp[2], __rp[3]]).join("|")') === '2. w2, b2',
    'white+black pair share one line with comma');
  ok(run('recentPairLines([__rp[9], __rp[10]]).join("|")') === '5... b5|6. w6',
    'black then white become separate pair-notation lines');
  ok(run('recentPairLines([__rp[9], __rp[10], __rp[11], __rp[12]]).join("|")') === '5... b5|6. w6, b6|7. w7',
    '4-ply window: leading 10..., middle 11. a, b, trailing 12.');
  run('state.game = { plies: __rp }; state.side = "white"; state.skipMoves = 6; state.stepIndex = 0; state.finished = false; state.steps = []; state.userAnns = {};');
  ok(run('recentAnchorPi()') === 10 && run('recentPliesForDisplay().map(p => p.pi).join(",")') === '8,9',
    'white step 0: 2 plies before the displayed skipped move pair');
  run('state.stepIndex = 1; state.steps = [{ answer: __rp[12], after: __rp[13] }];');
  ok(run('recentAnchorPi()') === 12 && run('recentPliesForDisplay().map(p => p.pi).join(",")') === '10,11',
    'after reveal: 2 plies before the displayed answer pair');
  run('state.side = "black"; state.stepIndex = 0; state.steps = [];');
  ok(run('recentAnchorPi()') === 12 && run('recentPliesForDisplay().map(p => p.pi).join(",")') === '10,11',
    'black step 0: 2 plies before White startMove');
  run('state.finished = true;');
  ok(run('recentPliesForDisplay().map(p => p.pi).join(",")') === '14,15',
    'finished: final 2 plies');
  run('state.game = null; state.finished = false; state.stepIndex = 0; state.side = "white"; state.steps = []; state.skipMoves = 6; state.userAnns = {};');
}

console.log('collection progress stats (v2.33)');
{
  run(`
    globalThis.__cp = collProgressStats("Spassky", 10,
      { games: { [playedKeyOf("Spassky", "1")]: { completedAt: "x" }, [playedKeyOf("Spassky", "2")]: {} } },
      { games: {
          [playedKeyOf("Spassky", "3")]: { step: 4 },
          [playedKeyOf("Spassky", "4")]: { step: 2, finished: true },
          [playedKeyOf("Other", "1")]: { step: 2 },
      } });
  `);
  ok(run('__cp.done') === 3 && run('__cp.inProgress') === 1 && run('__cp.total') === 10 && run('__cp.pct') === 30,
    'progress counts played + finished, in-progress, ignores other collections');
  ok(run('collProgressStats("Spassky", undefined, {}, {}).total') === null,
    'unknown total (encrypted / not yet counted) has no bar');
  ok(run('collProgressStats("Spassky", 2, { games: { [playedKeyOf("Spassky", "1")]: {}, [playedKeyOf("Spassky", "2")]: {}, [playedKeyOf("Spassky", "3")]: {} } }, {}).done') === 2,
    'done is capped at the collection total');
}

console.log('collection ordering: finished sink, next in line top (v2.35)');
{
  run(`
    state.collections = [
      { id: 'Done', title: 'Done' },
      { id: 'Next', title: 'Next' },
      { id: 'Later', title: 'Later' },
      { id: 'Enc', title: 'Enc', encrypted: true },
    ];
    state.collCounts = new Map([['Done', 2], ['Next', 3], ['Later', 2]]);
    sync.playedDoc = { games: {
      [playedKeyOf('Done', '1')]: { completedAt: 'x' },
      [playedKeyOf('Done', '2')]: { completedAt: 'x' },
      [playedKeyOf('Later', '1')]: { completedAt: 'x' },
    } };
    sync.progressDoc = { games: {} };
  `);
  ok(run('collIsFinished("Done")') === true, '2/2 played → finished');
  ok(run('collIsFinished("Next")') === false, '0/3 played → not finished');
  ok(run('collIsFinished("Enc")') === false, 'unknown total → not finished');
  ok(run('orderCollections(state.collections).map(c => c.id).join(",")') === 'Next,Later,Enc,Done',
    'finished sinks to the bottom, unfinished keep manifest order (next in line first)');
  run('sync.playedDoc = { games: { [playedKeyOf("Done", "1")]: {}, [playedKeyOf("Done", "2")]: {}, [playedKeyOf("Next", "1")]: {}, [playedKeyOf("Next", "2")]: {}, [playedKeyOf("Next", "3")]: {} } };');
  ok(run('orderCollections(state.collections).map(c => c.id).join(",")') === 'Later,Enc,Done,Next',
    'newly finished collection sinks behind untouched ones');
  run('sync.playedDoc = null; sync.progressDoc = null; state.collCounts = new Map(); state.collections = null;');
}

console.log('collection status: skipped/finished bands (v2.40)');
{
  run(`
    sync.collStatusDoc = { collections: {} };
    globalThis.__cs = orderCollections([
      { id: 'Spassky', title: 'Spassky' },
      { id: 'Spassky: 1953 Bucharest International', title: 'Spassky: 1953 Bucharest International' },
      { id: 'Spassky: 1955 Gothenburg Interzonal', title: 'Spassky: 1955 Gothenburg Interzonal' },
      { id: 'Spassky: v. Fischer, 1960 Mar del Plata International', title: 'Spassky: v. Fischer, 1960 Mar del Plata International' },
      { id: 'Spassky: 1961 29th USSR Championship', title: 'Spassky: 1961 29th USSR Championship' },
      { id: 'Stein', title: 'Stein' },
    ]);
  `);
  ok(run('effectiveCollStatus("Stein")') === 'skipped', 'existing collections default to skipped');
  run('state.collCounts = new Map([["Stein", 1]]); sync.playedDoc = { games: { [playedKeyOf("Stein", "1")]: { completedAt: "x" } } };');
  ok(run('effectiveCollStatus("Stein")') === 'finished', '100%-played default-skipped collection shows finished (v2.41)');
  ok(run('collIsFinished("Stein")') === true, 'collIsFinished true for 100%-played default-skipped collection');
  run('state.collCounts = new Map(); sync.playedDoc = { games: {} };');
  ok(run('effectiveCollStatus("Spassky: 1953 Bucharest International")') === 'active', 'new Spassky collections default to active');
  ok(run('__cs.map(c => c.id).join(",")') === 'Spassky: 1953 Bucharest International,Spassky: 1955 Gothenburg Interzonal,Spassky: v. Fischer, 1960 Mar del Plata International,Spassky: 1961 29th USSR Championship,Spassky,Stein',
    'active collections first in manifest order, skipped after');
  run('setCollStatus("Spassky", "active");');
  ok(run('effectiveCollStatus("Spassky")') === 'active', 'explicit active overrides default skip');
  ok(run('orderCollections([{id:"Spassky"},{id:"Spassky: 1953 Bucharest International"}]).map(c=>c.id).join(",")') === 'Spassky,Spassky: 1953 Bucharest International',
    'restored collection joins the active band');
  run('setCollStatus("Spassky: 1953 Bucharest International", "finished");');
  ok(run('collIsFinished("Spassky: 1953 Bucharest International")') === true, 'explicit finished counts as finished');
  ok(run('orderCollections([{id:"Spassky: 1953 Bucharest International"},{id:"Spassky: 1955 Gothenburg Interzonal"},{id:"Stein"}]).map(c=>c.id).join(",")') === 'Spassky: 1955 Gothenburg Interzonal,Stein,Spassky: 1953 Bucharest International',
    'finished sinks below active and skipped');
  run('sync.collStatusDoc = { collections: {} }; state.collections = null; state.collCards = new Map();');
}

console.log('round-number ordering');
{
  const gs = [18, 4, 2, 3, 12, 14].map((r, i) => ({
    event: 'New York', year: '1924', roundNum: r, tournamentKey: 'ny\u00001924', idx: i + 1,
  }));
  run(`globalThis.__rg = ${JSON.stringify(gs)};`);
  ok(run('orderGames(__rg).map(g => g.roundNum).join(",")') === '2,3,4,12,14,18',
    'round mode sorts games by round number regardless of file order');
  run(`globalThis.__rg2 = ${JSON.stringify([...gs, { event: 'New York', year: '1924', roundNum: null, tournamentKey: 'ny\u00001924', idx: 7 }])};`);
  ok(run('orderGames(__rg2).map(g => g.roundNum == null ? "?" : g.roundNum).join(",")') === '2,3,4,12,14,18,?',
    'round "?" games sort last');
}

console.log('version stamp');
ok(typeof run('SOLCHESS_VERSION') === 'string' && /^v\d/.test(run('SOLCHESS_VERSION')), 'SOLCHESS_VERSION defined: ' + run('SOLCHESS_VERSION'));
ok(html.includes('id="verLine"'), 'version line present on page');

console.log('DOM consistency (ids + inline handlers)');
{
  const ids = new Set();
  for (const m of html.matchAll(/id="([^"]+)"/g)) ids.add(m[1]);
  // ids created at runtime (`btn.id = 'collToggle'`) count too
  for (const m of scripts[1].matchAll(/\.id\s*=\s*['"]([^'"]+)['"]/g)) ids.add(m[1]);
  const elRefs = new Set();
  for (const m of scripts[1].matchAll(/\bel\('([^']+)'\)/g)) elRefs.add(m[1]);
  const missingIds = [...elRefs].filter((id) => !ids.has(id));
  const handlers = new Set();
  for (const m of html.matchAll(/on(?:click|change|input|search|submit)="([^"]*)"/g)) {
    for (const h of m[1].matchAll(/([A-Za-z_$][\w$]*)\s*\(/g)) handlers.add(h[1]);
  }
  const defined = new Set();
  for (const s of scripts) for (const m of s.matchAll(/\bfunction\s+([A-Za-z_$][\w$]*)/g)) defined.add(m[1]);
  const missingFns = [...handlers]
    .filter((h) => !/^(if|for|while|switch|catch|return|function)$/.test(h))
    .filter((h) => !defined.has(h));
  ok(missingIds.length === 0, 'every el() id exists: ' + JSON.stringify(missingIds));
  ok(missingFns.length === 0, 'every inline handler defined: ' + JSON.stringify(missingFns));
}

console.log(fails ? `\n${fails} FAILURE(S)` : '\nall green');
process.exit(fails ? 1 : 0);
