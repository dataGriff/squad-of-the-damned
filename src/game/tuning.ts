/** Player feel constants (#8, #10): one place to tune. Times in seconds. */
export const TUNING = {
  coyoteTime: 6 / 60,
  jumpBuffer: 6 / 60,
  /** Multiplier applied to upward velocity when jump is released early. */
  shortHopCut: 0.45,
  accel: 900,
  decel: 1100,
  airControl: 0.7,
  crawlSpeed: 0.45,
  climbSpeed: 60,
  hitStun: 0.22,
  invulnTime: 1.2,
  knockbackX: 130,
  // upgrades (#74)
  /** Ground pound fall speed. */
  poundSpeed: 420,
  /** Wall jump: sideways kick, and how long the stick can't undo it. */
  wallJumpX: 150,
  wallJumpLock: 0.16,
  /** Fastest slide down a wall while clinging. */
  wallSlide: 45,
  knockbackY: -170,
  chargeTime: 0.5,
  pebbleSpeed: 220,
  silverSpeed: 260,
  chargedSpeed: 320,
  bombSpeed: 150,
  bombCooldown: 0.8,
  punchCooldown: 0.35,
  swapFreezeTicks: 6,
};
