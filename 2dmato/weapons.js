// Speeds are in pixels per tick, times in ticks. There are 60 ticks a second.
// hit: damage of a direct hit, blast: radius of the explosion, dmg: its damage,
// dig: radius of the hole that a bullet leaves, wait: time between shots,
// clip: shots before a reload, load: how long that takes.
export const WEAPONS = {
  shotgun: { name: 'Shotgun', about: 'Short range, wide', speed: 4.6, count: 9, spread: .15, hit: 5, dig: 2, grav: .012, life: 50, clip: 6, wait: 34, load: 130, kick: .4, look: 'shot', sound: 'bang' },
  chaingun: { name: 'Chaingun', about: 'Steady stream', speed: 5.2, spread: .07, hit: 4, dig: 1.6, grav: .008, life: 90, clip: 45, wait: 5, load: 190, kick: .06, look: 'shot', sound: 'tick' },
  rifle: { name: 'Rifle', about: 'One precise hit', speed: 11, spread: .005, hit: 34, dig: 2, grav: 0, life: 70, clip: 4, wait: 50, load: 170, kick: .5, look: 'long', sound: 'crack' },
  bazooka: { name: 'Bazooka', about: 'Fast rocket', speed: 1.6, push: .09, top: 5, blast: 15, dmg: 44, grav: 0, life: 240, clip: 3, wait: 40, load: 170, kick: .4, look: 'rocket', sound: 'whoosh', smoke: 1 },
  grenade: { name: 'Grenade', about: 'Bounces, then blows', speed: 3.3, bounce: .55, blast: 18, dmg: 52, grav: .045, fuse: 130, clip: 3, wait: 38, load: 190, look: 'grenade', sound: 'throw' },
  cluster: { name: 'Cluster bomb', about: 'Splits into nine', speed: 3, bounce: .4, blast: 9, dmg: 18, grav: .045, fuse: 95, split: ['bomblet', 9], clip: 2, wait: 45, load: 230, look: 'cluster', sound: 'throw' },
  mine: { name: 'Mine', about: 'Waits for a worm', speed: 1.7, bounce: 0, blast: 15, dmg: 48, grav: .045, near: 13, arm: 60, fuse: 2700, clip: 3, wait: 35, load: 240, look: 'mine', sound: 'throw' },
  laser: { name: 'Laser', about: 'Instant beam', beam: 230, hit: 1.5, dig: 1, clip: 45, wait: 1, load: 200, look: 'beam', sound: 'zap' },
  homing: { name: 'Homing missile', about: 'Follows a worm', speed: 1.4, push: .04, top: 2.7, turn: .055, blast: 13, dmg: 36, grav: 0, life: 330, clip: 2, wait: 50, load: 260, kick: .3, look: 'rocket', sound: 'whoosh', smoke: 1 },
  flamer: { name: 'Flamethrower', about: 'Close and hot', speed: 2.7, count: 2, spread: .13, hit: 1.1, grav: .022, life: 46, clip: 90, wait: 2, load: 210, look: 'flame', sound: 'hiss' },
  dripper: { name: 'Spark rocket', about: 'Rains hot shrapnel', speed: 1.8, push: .05, top: 3.6, blast: 9, dmg: 20, grav: 0, life: 200, drop: ['spark', 5], clip: 2, wait: 45, load: 210, kick: .3, look: 'rocket', sound: 'whoosh' },
  dirtball: { name: 'Dirt gun', about: 'Builds instead of digs', speed: 3.2, grav: .04, fill: 10, life: 200, clip: 5, wait: 22, load: 110, look: 'dirt', sound: 'throw' }
}

// What other weapons let go of. Nobody can pick these.
export const PARTS = {
  bomblet: { speed: 1.7, bounce: .35, blast: 9, dmg: 20, grav: .045, fuse: 55, look: 'bomblet' },
  spark: { speed: .5, hit: 7, dig: 2.5, grav: .035, life: 130, look: 'spark' }
}

export const SLOTS = 5
export const STARTERS = ['shotgun', 'bazooka', 'grenade', 'chaingun', 'laser']
