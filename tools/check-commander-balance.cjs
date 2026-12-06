'use strict';

const assert = require('node:assert/strict');
const Battle = require('../skirmish-rules.js');
const Frontier = require('../skirmish-frontier.js');
const Ecology = require('../skirmish-frontier-ecology.js');

const commanderKeys = ['vanguard', 'tactician'];
const seeds = [17, 23, 37, 59, 71, 83, 97, 109, 131, 151, 173, 197, 211, 239, 263, 283];

const report = (kind, value) => console.log(kind, JSON.stringify(value));
const seconds = time => Number(time.toFixed(2));

function runDuels() {
  const byArena = {};
  const maxWinnerHp = { vanguard: 0, tactician: 0 };
  for (const arena of ['plain', 'ford']) {
    const wins = byArena[arena] = { vanguard: 0, tactician: 0, draw: 0 };
    for (const player of commanderKeys) {
      for (const [gap, depth] of [[660, 0], [500, 0], [590, -64], [740, 68]]) {
        const opponent = commanderKeys.find(key => key !== player);
        const state = Battle.create({ mode: 'duel', arena, player, opponent });
        const [ally, enemy] = state.units;
        Object.assign(ally, { x: (state.arena.width - gap) / 2, y: 455 - depth / 2 });
        Object.assign(enemy, { x: ally.x + gap, y: 455 + depth / 2 });
        const tactician = state.units.find(unit => unit.profile.commanderKey === 'tactician');
        let lastAction = null;
        let backLeaps = 0;
        Battle.begin(state, { aiDuel: true });
        while (state.phase === 'fighting' && state.time < 120) {
          Battle.step(state, 1 / 60);
          if (tactician.action !== lastAction) {
            lastAction = tactician.action;
            if (lastAction?.kind === 'aerial') backLeaps++;
          }
        }
        assert.notEqual(state.phase, 'fighting', `${arena} ${player} ${gap} ${depth}`);
        const winner = state.phase === 'victory' ? ally : state.phase === 'defeat' ? enemy : null;
        const key = winner?.profile.commanderKey ?? 'draw';
        wins[key]++;
        if (winner) maxWinnerHp[key] = Math.max(maxWinnerHp[key], winner.hp);
        report('duel', { arena, player, gap, depth, winner: key, time: seconds(state.time), hp: winner?.hp ?? 0, backLeaps });
      }
    }
  }
  report('duel-summary', { matches: 16, byArena, maxWinnerHp });
}

function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function followCommander(state, track) {
  const { unit } = track;
  const retreating = unit.hp > 0 && Boolean(unit.retreating);
  if (retreating && !track.retreating) {
    track.retreats++;
    track.treatedThisRetreat = false;
  }
  if (retreating && !track.treatedThisRetreat && unit.hp > track.previousHp) {
    track.treatedRetreats++;
    track.treatedThisRetreat = true;
  }
  track.retreating = retreating;
  if (unit.hp > 0) {
    const { camp } = unit;
    const outside = camp.facing * (unit.x - camp.x);
    if (track.exitAt === null && outside > 120) track.exitAt = state.time;
    if (!track.escorted && outside > 440) {
      track.escorted = state.units.some(soldier => soldier.side === unit.side && soldier.hp > 0 && !soldier.structure &&
        soldier.profile.role !== 'commander' && Math.hypot(soldier.x - unit.x, soldier.y - unit.y) < 400);
    }
    track.fought ||= ['attack', 'skill', 'aerial'].includes(unit.action?.kind) || (unit.crossbow?.shots ?? 0) > 0;
  }
  track.previousHp = unit.hp;
}

function runFrontier(seedCount) {
  const winners = { ally: 0, enemy: 0, third: 0, fourth: 0, draw: 0 };
  const frontierCommanders = Object.keys(Battle.commanders);
  const types = Object.fromEntries(frontierCommanders.map(key => [key,
    { deployed: 0, fought: 0, retreated: 0, treated: 0, survived: 0, winningArmy: 0 }]));
  let sieges = 0;
  let breachedPasses = 0;
  let fallenGates = 0;
  let fallenCommanders = 0;
  let timeouts = 0;
  let timeoutDraws = 0;
  let totalTime = 0;
  let totalRetreats = 0;
  let treatedRetreats = 0;
  let latestExit = 0;
  let sampledHeap = 0;
  let maxUnits = 0;
  let totalFrames = 0;
  let totalStepMs = 0;
  const ecologyTotals = Object.fromEntries(Object.keys(Ecology.createArmy().stats).map(key => [key, 0]));
  for (const [index, seed] of seeds.slice(0, seedCount).entries()) {
    const state = Battle.create({ mode: 'frontier', player: frontierCommanders[index % frontierCommanders.length], random: seededRandom(seed) });
    const sides = state.arena.camps.map(camp => camp.side);
    assert.deepEqual(sides.map(side => Frontier.soldierCount(state, side)), [18, 18, 18, 18]);
    const tracks = sides.map(side => {
      const unit = state.units[state.frontier.armies[side].commander];
      assert.equal(unit.side, side);
      return { unit, previousHp: unit.hp, exitAt: null, escorted: false, fought: false,
        retreating: false, retreats: 0, treatedRetreats: 0, treatedThisRetreat: false };
    });
    Battle.begin(state);
    for (let frame = 0; state.phase === 'fighting' && frame < Frontier.TIME_LIMIT / .05 + 1; frame++) {
      const before = performance.now();
      Battle.step(state, .05, { auto: true });
      totalStepMs += performance.now() - before;
      totalFrames++;
      maxUnits = Math.max(maxUnits, state.units.length);
      for (const track of tracks) followCommander(state, track);
      if (frame % 200 === 0) {
        assert.ok(state.units.every(unit => Number.isFinite(unit.x + unit.y + unit.hp)), `Invalid unit state at seed ${seed}`);
        assert.ok(sides.every(side => Frontier.soldierCount(state, side) <= Frontier.ARMY_CAP), `Soldier cap at seed ${seed}`);
        assert.ok(state.frontier.stones.length <= state.arena.camps.length, `Too many stones at seed ${seed}`);
        for (const side of sides) {
          const army = state.frontier.armies[side];
          assert.ok(army.iron >= 0 && army.iron <= Ecology.IRON_CAP && army.meat >= 0 && army.meat <= Ecology.MEAT_CAP);
          for (const key of ['hunter', 'ram', 'catapult']) {
            assert.ok(state.units.filter(unit => unit.side === side && unit.special === key && unit.hp > 0).length <= Ecology.SPECIALS[key].limit);
          }
          for (const queue of Ecology.QUEUES) {
            assert.ok(army[queue].every(order => order.count > 0 && order.count <= 3));
          }
        }
        sampledHeap = Math.max(sampledHeap, process.memoryUsage().heapUsed);
      }
    }
    assert.notEqual(state.phase, 'fighting', `Unfinished frontier battle at seed ${seed}`);
    const winner = state.winner ?? 'draw';
    winners[winner]++;
    const gatesLost = state.frontier.gates.filter(gate => gate.hp === 0).length;
    const passesLost = state.frontier.borderPasses.filter(pass => pass.owner).length;
    sieges += Number(gatesLost > 0);
    breachedPasses += passesLost;
    fallenGates += gatesLost;
    totalTime += state.time;
    const timedOut = state.time >= Frontier.TIME_LIMIT;
    timeouts += Number(timedOut);
    timeoutDraws += Number(winner === 'draw' && timedOut);
    for (const track of tracks) {
      const { unit } = track;
      assert.ok(track.exitAt !== null && track.escorted, `Commander failed to join its troops at seed ${seed}: ${unit.side}`);
      latestExit = Math.max(latestExit, track.exitAt);
      const stats = types[unit.profile.commanderKey];
      stats.deployed++;
      stats.fought += Number(track.fought);
      stats.retreated += Number(track.retreats > 0);
      stats.treated += Number(track.treatedRetreats > 0);
      stats.survived += Number(unit.hp > 0);
      stats.winningArmy += Number(unit.side === winner);
      totalRetreats += track.retreats;
      treatedRetreats += track.treatedRetreats;
      fallenCommanders += Number(unit.hp <= 0);
    }
    const ecology = Object.fromEntries(Object.keys(ecologyTotals).map(key =>
      [key, sides.reduce((sum, side) => sum + state.frontier.armies[side].stats[key], 0)]));
    for (const [key, value] of Object.entries(ecology)) ecologyTotals[key] += value;
    report('frontier', { seed, winner, time: seconds(state.time), fallenGates: gatesLost, breachedPasses: passesLost,
      ecology,
      commanders: Object.fromEntries(tracks.map(({ unit, exitAt, fought, retreats, treatedRetreats }) =>
        [unit.side, { key: unit.profile.commanderKey, exitAt: seconds(exitAt), fought, retreats, treatedRetreats, fallen: unit.hp <= 0 }])) });
  }
  // A retreat succeeds at treatment once the living commander recovers any HP during that episode.
  const rate = (part, whole) => whole ? Number((part / whole).toFixed(4)) : 0;
  report('frontier-summary', { matches: seedCount, winners, draws: winners.draw, drawRate: rate(winners.draw, seedCount),
    timeouts, timeoutDraws, timeoutDrawRate: rate(timeoutDraws, seedCount), avgTime: seconds(totalTime / seedCount),
    sieges, fallenGates, breachedPasses, totalRetreats, treatedRetreats, treatSuccessRate: rate(treatedRetreats, totalRetreats),
    fallenCommanders, latestExit: seconds(latestExit), escapedAndEscorted: seedCount * 4, types,
    ecology: ecologyTotals, simulation: { frames: totalFrames,
      avgStepMs: Number((totalStepMs / totalFrames).toFixed(3)), maxUnits, sampledHeapMiB: seconds(sampledHeap / 2 ** 20) } });
}

const args = process.argv.slice(2);
const seedOption = args.find(arg => arg.startsWith('--seeds='));
const [mode = 'all', ...extra] = args.filter(arg => arg !== seedOption);
const seedCount = seedOption ? Number(seedOption.slice('--seeds='.length)) : seeds.length;
assert.ok(!extra.length && ['all', 'duel', 'frontier'].includes(mode) &&
  Number.isInteger(seedCount) && seedCount >= 1 && seedCount <= seeds.length,
  'Usage: node tools/check-commander-balance.cjs [duel|frontier] [--seeds=1..16]');
if (mode !== 'frontier') runDuels();
if (mode !== 'duel') runFrontier(seedCount);
