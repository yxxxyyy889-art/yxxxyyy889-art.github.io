// The size of the ground and what it is made of.
export const W = 640, H = 400
export const AIR = 0, DIRT = 1, ROCK = 2
// Radius of the zone to hold.
export const ZONE = 26

// The short way round from one angle to another.
export function turn(a, b) {
  const d = (b - a) % (Math.PI * 2)
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d
}
