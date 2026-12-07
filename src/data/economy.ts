/** Credit economy knobs, shared by the game and the headless balance runner. */
export const ECONOMY = {
  /** Multiplies every enemy's kill bounty (rounded). The main "how much gold" dial. */
  killRewardMult: 1,
  /** Flat credits for clearing a wave. */
  waveClearCredits: 35,
  /**
   * Each tower you already own adds this fraction to the next build price (upgrades are unaffected).
   * Pads are plentiful, so this is what makes "one more cheap tower" stop being the best buy.
   */
  buildCostRamp: 0.1,
  /**
   * Most towers you can have standing at once (Hardlight pylons and evolved towers count as one each).
   * Build anywhere, but not everywhere: past the cap you upgrade, fuse or sell.
   */
  maxTowers: 12,
};

/** Price of building a new tower when `owned` towers are already standing. */
export function buildCost(baseCost: number, owned: number): number {
  return Math.round(baseCost * (1 + ECONOMY.buildCostRamp * owned));
}

export function killReward(base: number): number {
  return Math.round(base * ECONOMY.killRewardMult);
}
