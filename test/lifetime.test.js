import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

test('stale disposers and pending handler results release their buses and handlers', () => {
  const entry = new URL('../index.js', import.meta.url)
  const output = execFileSync(process.execPath, ['--expose-gc', '--input-type=module', '-e', `
    import { EventBus } from '${entry}'
    import { setImmediate } from 'node:timers/promises'

    const handles = []
    const stalled = new Promise(() => {})
    function register(path) {
      const bus = new EventBus()
      const handler = () => stalled
      handles.push(path === 'once' ? bus.once('x', handler) : bus.on('x', handler))
      if (path === 'pending') {
        bus.emit('x')
        handles.pop()()
      }
      if (path === 'dispose') handles.at(-1)()
      if (path === 'off') bus.off('x', handler)
      if (path === 'clear') bus.clear('x')
      if (path === 'all') bus.clear()
      if (path === 'once') bus.emit('x')
      return { path, bus: new WeakRef(bus), handler: new WeakRef(handler) }
    }
    const refs = ['dispose', 'off', 'clear', 'all', 'once', 'pending'].map(register)
    for (let i = 0; i < 5; i++) {
      await setImmediate()
      global.gc()
    }
    console.log(JSON.stringify(refs.filter(r => r.bus.deref() || r.handler.deref()).map(r => r.path)))
    for (const dispose of handles) dispose()
    stalled.then(() => {})
  `], { encoding: 'utf8' })
  assert.deepEqual(JSON.parse(output), [])
})
