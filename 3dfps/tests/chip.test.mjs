// A real chip is taken however it has to be asked for.
import test from 'node:test'
import assert from 'node:assert/strict'
import { findChip, weak } from '../chip.js'

const XBOX = 'ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)'
const canvas = names => () => ({ getContext: (_, o) => names[o.powerPreference] && ({ RENDERER: 1, getExtension: () => null, getParameter: () => names[o.powerPreference] }) })
test('knows what is no chip', () => {
  for (const n of [XBOX, 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))', 'llvmpipe (LLVM 15)']) assert.ok(weak(n), n)
  for (const n of ['ANGLE (AMD, AMD Radeon Graphics Direct3D11)', 'Apple GPU', 'Adreno (TM) 740', '']) assert.ok(!weak(n), n)
})
test('asks until there is a real one', () => {
  assert.equal(findChip(canvas({ 'high-performance': 'Apple GPU', default: 'x' })).wish, 'high-performance')
  assert.deepEqual(findChip(canvas({ 'high-performance': XBOX, 'low-power': 'AMD', default: XBOX })), { name: 'AMD', weak: false, wish: 'low-power' })
  assert.deepEqual(findChip(canvas({ 'high-performance': XBOX, 'low-power': XBOX, default: XBOX })), { name: XBOX, weak: true, wish: 'high-performance' })
  assert.equal(findChip(canvas({})).weak, false)
})
