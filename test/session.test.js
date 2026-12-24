import test from 'node:test'
import assert from 'node:assert/strict'
import { EventBus } from '../index.js'

test('replacing listeners inside a once callback preserves the replacement across nested dispatch', () => {
  const bus = new EventBus()
  const values = []
  const read = value => values.push(value)
  const release = bus.once('change', () => {
    bus.clear('change')
    bus.on('change', read)
    bus.emit('change', 'nested')
  })
  const stale = bus.on('change', read)
  bus.emit('change', 'initial')
  stale()
  release()
  bus.emit('change', 'later')
  assert.deepEqual(values, ['nested', 'initial', 'later'])
  bus.off('change', read)
  assert.equal(bus.has('change'), false)
})
