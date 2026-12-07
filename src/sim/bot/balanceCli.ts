/**
 * Headless balance runner. Plays every sector with scripted bots and reports how they fared.
 *
 *   npm run balance                         # all sectors, all profiles, 6 seeds each
 *   npm run balance -- --seeds 12 --sectors 0,1 --profiles expert
 *   npm run balance -- --fusion [--sector 1]   # each fusion recipe vs its two unfused towers
 *   npm run balance -- --meta veteran      # fresh (default) | unlocked (all towers) | veteran (+2 evolved passives, EMP+Overclock) | eclipse (Eclipse+Reactor)
 *   npm run balance -- --gold 0.7          # try a kill-bounty multiplier without editing data/economy.ts
 *   npm run balance -- --ramp 0.08         # try a build-cost ramp (each owned tower adds 8% to the next build)
 *   npm run balance -- --cap 12            # try a different tower limit
 *   npm run balance -- --sweep              # also find each sector's breaking point (enemy HP scale)
 */
import { ECONOMY } from '../../data/economy';
import { SECTORS } from '../../data/sectors';
import { BOT_PROFILES } from './BalanceBot';
import { fusionReport } from './fusionBench';
import { runOnce, type MetaPreset } from './runner';

function pct(n: number): string {
  return `${Math.round(n * 100)}%`.padStart(4);
}

function arg(name: string, argv: string[]): string | undefined {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
}

function main(): void {
  const argv: string[] = (globalThis as { process?: { argv: string[] } }).process?.argv ?? [];
  const seeds = Number(arg('seeds', argv) ?? 6);
  const sectors = (arg('sectors', argv) ?? SECTORS.map((s) => s.index).join(',')).split(',').map(Number);
  const profiles = (arg('profiles', argv) ?? Object.keys(BOT_PROFILES).join(',')).split(',').map((p) => BOT_PROFILES[p]);
  const sweep = argv.includes('--sweep');
  const verbose = argv.includes('--verbose');
  const meta = (arg('meta', argv) ?? 'fresh') as MetaPreset;
  if (arg('gold', argv)) ECONOMY.killRewardMult = Number(arg('gold', argv));
  if (arg('ramp', argv)) ECONOMY.buildCostRamp = Number(arg('ramp', argv));
  if (arg('cap', argv)) ECONOMY.maxTowers = Number(arg('cap', argv));
  if (argv.includes('--fusion')) {
    fusionReport(Number(arg('sector', argv) ?? 1));
    return;
  }

  console.log(`Balance run: ${seeds} seeds per sector/profile\n`);
  console.log('sector               profile  win%  avgHP%  minHP%  worst wave (avg HP lost)   losses died at');
  for (const s of sectors) {
    for (const p of profiles) {
      const runs = Array.from({ length: seeds }, (_, i) => runOnce(s, p, i + 1, 1, meta));
      const wins = runs.filter((r) => r.outcome === 'victory');
      const hpFrac = runs.map((r) => r.hpLeft / r.maxHp);
      const worstByWave = new Map<number, number>();
      for (const r of runs) worstByWave.set(r.worstWave.wave, (worstByWave.get(r.worstWave.wave) ?? 0) + r.worstWave.hpLost);
      const [ww, wl] = [...worstByWave.entries()].sort((a, b) => b[1] - a[1])[0] ?? [0, 0];
      const deaths = runs.filter((r) => r.outcome !== 'victory').map((r) => `w${r.reachedWave}`);
      console.log(
        `${SECTORS[s].name.padEnd(20)} ${p.name.padEnd(7)} ${pct(wins.length / runs.length)}   ${pct(
          hpFrac.reduce((a, b) => a + b, 0) / runs.length
        )}    ${pct(Math.min(...hpFrac))}   ${ww ? `w${ww} (${(wl / runs.length).toFixed(1)})` : '-'}`.padEnd(78) +
          (deaths.length ? deaths.join(' ') : '')
      );
      if (verbose) {
        for (const r of runs) {
          console.log(`    seed ${r.seed}: ${r.outcome} hp ${r.hpLeft}/${r.maxHp} wave ${r.reachedWave} bank ${r.creditsBanked}  [${r.towers.join(' ')}]`);
        }
      }
    }
  }

  if (sweep) {
    console.log('\nBreaking point: largest enemy-HP multiplier each profile still wins on most seeds');
    const scales = [0.6, 0.7, 0.8, 0.9, 1, 1.15, 1.3, 1.5, 1.75, 2, 2.5, 3, 4, 5, 6, 8];
    const sweepSeeds = Math.max(3, Math.min(seeds, 4));
    for (const s of sectors) {
      const parts: string[] = [];
      for (const p of profiles) {
        let survived = 0;
        for (const k of scales) {
          const wins = Array.from({ length: sweepSeeds }, (_, i) => runOnce(s, p, i + 1, k, meta)).filter(
            (r) => r.outcome === 'victory'
          ).length;
          if (wins * 2 > sweepSeeds) survived = k;
          else if (k >= 1) break;
        }
        parts.push(`${p.name} x${survived || '<1'}`);
      }
      console.log(`${SECTORS[s].name.padEnd(22)} ${parts.join('   ')}`);
    }
  }
}

main();
