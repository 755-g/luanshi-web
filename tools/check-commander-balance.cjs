'use strict';

const assert = require('node:assert/strict');
const Battle = require('../skirmish-rules.js');
const Frontier = require('../skirmish-frontier.js');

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
  if (unit.hp > 0) {
    const { camp } = unit;
    const { wallSlope } = camp.gate ?? camp.headquarters;
    const outside = camp.facing * (unit.x - camp.x - wallSlope * (unit.y - camp.y));
    if (track.exitAt === null && outside > 120) track.exitAt = state.time;
    if (!track.escorted && outside > 440) {
      track.escorted = state.units.some(soldier => soldier.side === unit.side && soldier.hp > 0 && !soldier.structure &&
        soldier.profile.role !== 'commander' && Math.hypot(soldier.x - unit.x, soldier.y - unit.y) < 400);
    }
    track.fought ||= ['attack', 'skill', 'aerial'].includes(unit.action?.kind) || (unit.crossbow?.shots ?? 0) > 0;
    track.retreated ||= Boolean(unit.retreating);
    track.treated ||= track.retreated && unit.hp > track.previousHp;
  }
  track.previousHp = unit.hp;
}

function runFrontier() {
  const winners = { ally: 0, enemy: 0, third: 0, fourth: 0, draw: 0 };
  const types = Object.fromEntries(commanderKeys.map(key => [key,
    { deployed: 0, fought: 0, retreated: 0, treated: 0, survived: 0, winningArmy: 0 }]));
  let sieges = 0;
  let latestExit = 0;
  for (const [index, seed] of seeds.entries()) {
    const state = Battle.create({ mode: 'frontier', player: commanderKeys[index % 2], random: seededRandom(seed) });
    const sides = state.arena.camps.map(camp => camp.side);
    assert.deepEqual(sides.map(side => Frontier.soldierCount(state, side)), [18, 18, 18, 18]);
    const tracks = sides.map(side => {
      const unit = state.units[state.frontier.armies[side].commander];
      assert.equal(unit.side, side);
      return { unit, previousHp: unit.hp, exitAt: null, escorted: false, fought: false, retreated: false, treated: false };
    });
    Battle.begin(state);
    for (let frame = 0; state.phase === 'fighting' && frame < Frontier.TIME_LIMIT / .05 + 1; frame++) {
      Battle.step(state, .05, { auto: true });
      for (const track of tracks) followCommander(state, track);
      if (frame % 200 === 0) {
        assert.ok(state.units.every(unit => Number.isFinite(unit.x + unit.y + unit.hp)), `Invalid unit state at seed ${seed}`);
        assert.ok(sides.every(side => Frontier.soldierCount(state, side) <= Frontier.ARMY_CAP), `Soldier cap at seed ${seed}`);
      }
    }
    assert.notEqual(state.phase, 'fighting', `Unfinished frontier battle at seed ${seed}`);
    const winner = state.winner ?? 'draw';
    winners[winner]++;
    const fallenGates = state.frontier.gates.filter(gate => gate.hp === 0).length;
    sieges += Number(fallenGates > 0);
    for (const track of tracks) {
      const { unit } = track;
      assert.ok(track.exitAt !== null && track.escorted, `Commander failed to join its troops at seed ${seed}: ${unit.side}`);
      latestExit = Math.max(latestExit, track.exitAt);
      const stats = types[unit.profile.commanderKey];
      stats.deployed++;
      stats.fought += Number(track.fought);
      stats.retreated += Number(track.retreated);
      stats.treated += Number(track.treated);
      stats.survived += Number(unit.hp > 0);
      stats.winningArmy += Number(unit.side === winner);
    }
    report('frontier', { seed, winner, time: seconds(state.time), fallenGates,
      commanders: Object.fromEntries(tracks.map(({ unit, exitAt, fought, retreated, treated }) =>
        [unit.side, { key: unit.profile.commanderKey, exitAt: seconds(exitAt), fought, retreated, treated }])) });
  }
  report('frontier-summary', { matches: seeds.length, winners, sieges, latestExit: seconds(latestExit),
    escapedAndEscorted: seeds.length * 4, types });
}

const mode = process.argv[2] ?? 'all';
assert.ok(['all', 'duel', 'frontier'].includes(mode), 'Usage: node tools/check-commander-balance.cjs [duel|frontier]');
if (mode !== 'frontier') runDuels();
if (mode !== 'duel') runFrontier();
