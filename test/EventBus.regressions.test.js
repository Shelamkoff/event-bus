import test from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { EventBus } from '../index.js'

test('once runs at most once when an earlier listener emits recursively', () => {
  const bus = new EventBus()
  const calls = []
  let nested = false
  bus.on('change', () => {
    calls.push('regular')
    if (!nested) {
      nested = true
      bus.emit('change')
    }
  })
  bus.once('change', () => calls.push('once'))
  bus.on('change', () => calls.push('last'))
  bus.emit('change')
  assert.deepEqual(calls, ['regular', 'regular', 'once', 'last', 'last'])
  assert.equal(bus.has('change'), true)
  bus.clear()
})

test('once stays consumed even when its callback throws or recursively emits', () => {
  const bus = new EventBus()
  const errors = []
  const original = console.error
  console.error = (...args) => errors.push(args)
  let calls = 0
  try {
    bus.once('change', () => {
      calls++
      bus.emit('change')
      throw new Error('failure')
    })
    bus.emit('change')
    bus.emit('change')
  } finally {
    console.error = original
  }
  assert.equal(calls, 1)
  assert.equal(errors.length, 1)
  assert.equal(bus.has('change'), false)
})

test('stale unsubscribe does not remove a newly registered handler', () => {
  const bus = new EventBus()
  const fn = () => {}
  const stale = bus.on('change', fn)
  stale()
  const fresh = bus.on('change', fn)
  stale()
  assert.equal(bus.has('change'), true)
  fresh()
  assert.equal(bus.has('change'), false)
})

test('unsubscribe from before off or clear does not remove a replacement', () => {
  for (const remove of [bus => bus.off('change', bus.handler), bus => bus.clear('change'), bus => bus.clear()]) {
    const bus = new EventBus()
    const handler = () => {}
    bus.handler = handler
    const oldUnsubscribe = bus.on('change', handler)
    remove(bus)
    bus.on('change', handler)
    oldUnsubscribe()
    assert.equal(bus.has('change'), true)
  }
})

test('duplicate on calls share the same registration generation', () => {
  const bus = new EventBus()
  const calls = []
  const fn = value => calls.push(value)
  const first = bus.on('change', fn)
  const second = bus.on('change', fn)
  bus.emit('change', 1)
  first()
  const third = bus.on('change', fn)
  second()
  bus.emit('change', 2)
  third()
  assert.deepEqual(calls, [1, 2])
  assert.equal(bus.has('change'), false)
})

test('off accepts the original function passed to once, including duplicates', () => {
  const bus = new EventBus()
  let calls = 0
  const handler = () => { calls++ }
  bus.once('change', handler)
  bus.once('change', handler)
  bus.on('change', handler)
  bus.off('change', handler)
  assert.equal(bus.has('change'), false)
  bus.off('change', handler)
  bus.emit('change')
  assert.equal(calls, 0)
})

test('off isolates one handler and event across disposal, clear and resubscription', () => {
  const bus = new EventBus()
  const calls = []
  const shared = value => calls.push(value)
  const stale = bus.once('change', shared)
  bus.once('other', shared)
  bus.clear('change')

  bus.on('change', () => calls.push('first'))
  const dispose = bus.once('change', shared)
  bus.on('change', shared)
  bus.once('change', shared)
  bus.once('change', () => calls.push('last'))
  dispose()
  bus.off('change', shared)
  bus.once('change', shared)
  stale()
  dispose()

  bus.emit('change', 'new')
  bus.emit('other', 'other')
  bus.emit('change', 'extra')
  assert.deepEqual(calls, ['first', 'last', 'new', 'other', 'first'])
  assert.equal(bus.has('other'), false)
})

test('two once registrations with the same function remain independent', () => {
  const bus = new EventBus()
  let calls = 0
  const fn = () => calls++
  bus.once('change', fn)
  bus.once('change', fn)
  bus.emit('change')
  bus.emit('change')
  assert.equal(calls, 2)
  assert.equal(bus.has('change'), false)
})

test('a stale once disposer cannot remove a new once registration', () => {
  const bus = new EventBus()
  const fn = () => {}
  const old = bus.once('change', fn)
  bus.clear()
  bus.once('change', fn)
  old()
  assert.equal(bus.has('change'), true)
})

test('removing a once listener during emission keeps the snapshot intact', () => {
  const bus = new EventBus()
  const calls = []
  const fn = () => calls.push('once')
  bus.on('change', () => {
    calls.push('first')
    bus.off('change', fn)
  })
  bus.once('change', fn)
  bus.emit('change')
  assert.deepEqual(calls, ['first', 'once'])
})

test('event handlers run with the same undefined receiver as before', () => {
  const bus = new EventBus()
  const receivers = []
  bus.on('change', function () { receivers.push(this) })
  bus.once('change', function () { receivers.push(this) })
  bus.emit('change')
  assert.deepEqual(receivers, [undefined, undefined])
})

test('throwing console.error does not interrupt remaining listeners', () => {
  const bus = new EventBus()
  const calls = []
  const original = console.error
  console.error = () => { throw new Error('logging failure') }
  try {
    bus.on('change', () => { throw new Error('handler failure') })
    bus.on('change', () => calls.push('success'))
    assert.doesNotThrow(() => bus.emit('change'))
    assert.deepEqual(calls, ['success'])
  } finally {
    console.error = original
  }
})

test('absent console.error and throwing then getter do not stop dispatch', () => {
  const bus = new EventBus()
  const calls = []
  const original = console.error
  console.error = undefined
  try {
    bus.on('change', () => ({ get then() { throw new Error('getter failure') } }))
    bus.on('change', () => calls.push('success'))
    assert.doesNotThrow(() => bus.emit('change'))
    assert.deepEqual(calls, ['success'])
  } finally {
    console.error = original
  }
})

test('failing error logger cannot create an unhandled async rejection', async () => {
  const bus = new EventBus()
  const calls = []
  const original = console.error
  console.error = () => { throw new Error('logging failure') }
  try {
    bus.on('change', async () => { throw new Error('rejection') })
    bus.on('change', () => calls.push('success'))
    bus.emit('change')
    await new Promise(resolve => setImmediate(resolve))
  } finally {
    console.error = original
  }
  assert.deepEqual(calls, ['success'])
})

test('throwing debug console.log cannot interrupt emission', () => {
  const bus = new EventBus({ debug: true })
  const original = console.log
  const logs = []
  let calls = 0
  console.log = (...args) => {
    logs.push(args)
    throw new Error('debug logging failure')
  }
  try {
    new EventBus().emit('change', 2)
    bus.on('change', () => calls++)
    assert.doesNotThrow(() => bus.emit('change', 7))
  } finally {
    console.log = original
  }
  assert.equal(calls, 1)
  assert.equal(logs.length, 1)
  assert.match(logs[0][0], /change/)
  assert.equal(logs[0][1], 7)
})

test('emit reports a thenable rejection once and still delivers the event', async () => {
  const bus = new EventBus()
  const failure = new Error('listener rejection')
  const laterFailure = new Error('later rejection')
  const calls = []
  const errors = []
  const original = console.error
  let reads = 0
  let receiver
  const result = {
    get then() {
      if (++reads !== 1) return
      return function (_resolve, reject) {
        receiver = this
        calls.push('then')
        reject(failure)
        reject(laterFailure)
        throw laterFailure
      }
    },
  }

  console.error = (...args) => errors.push(args)
  try {
    bus.on('change', () => result)
    bus.on('change', value => { calls.push(value) })
    bus.emit('change', 'following listener')
    assert.deepEqual(calls, ['following listener'])
    await new Promise(resolve => setImmediate(resolve))
  } finally {
    console.error = original
  }

  assert.deepEqual(errors.map(([, error]) => error), [failure])
  assert.match(errors[0][0], /async handler/)
  assert.deepEqual(calls, ['following listener', 'then'])
  assert.equal(reads, 1)
  assert.equal(receiver, result)
})

test('rejected debug and error loggers stay isolated from dispatch', async t => {
  const calls = []
  const bus = new EventBus({ debug: true })
  for (const method of ['log', 'error']) {
    t.mock.method(console, method, async () => {
      calls.push(method)
      throw new Error('logger failed')
    })
  }
  bus.on('change', () => { throw new Error('sync failure') })
  bus.on('change', async () => { throw new Error('async failure') })
  bus.on('change', () => calls.push('delivered'))
  bus.emit('change')
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(calls, ['log', 'error', 'delivered', 'error'])
})

test('emit ignores then methods on boxed primitive returns', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(Number.prototype, 'then')
  let thenCalls = 0
  Object.defineProperty(Number.prototype, 'then', {
    configurable: true,
    value(resolve) {
      thenCalls++
      resolve()
    },
  })
  try {
    const bus = new EventBus()
    const seen = []
    bus.on('change', () => 1)
    bus.on('change', value => { seen.push(value) })
    bus.emit('change', 'delivered')
    assert.deepEqual(seen, ['delivered'])
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(thenCalls, 0)
  } finally {
    if (descriptor) Object.defineProperty(Number.prototype, 'then', descriptor)
    else Reflect.deleteProperty(Number.prototype, 'then')
  }
})

test('debug logging cannot replace listeners in the current dispatch snapshot', t => {
  const bus = new EventBus({ debug: true })
  const calls = []
  bus.on('change', value => calls.push('old:' + value))
  let first = true
  t.mock.method(console, 'log', () => {
    if (!first) return
    first = false
    bus.clear('change')
    bus.on('change', value => calls.push('new:' + value))
    bus.emit('change', 'nested')
  })
  bus.emit('change', 'outer')
  bus.emit('change', 'next')
  assert.deepEqual(calls, ['new:nested', 'old:outer', 'new:next'])
})

test('asynchronous debug and error loggers cannot leak their rejected promises', async t => {
  const bus = new EventBus({ debug: true })
  const calls = []
  t.mock.method(console, 'log', async () => { calls.push('debug'); throw Error('debug failed') })
  t.mock.method(console, 'error', async () => { calls.push('error'); throw Error('report failed') })
  bus.on('x', () => { throw Error('sync failure') })
  bus.on('x', async () => { throw Error('async failure') })
  bus.on('x', () => { calls.push('last') })
  bus.emit('x')
  assert.deepEqual(calls, ['debug', 'error', 'last'])
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(calls, ['debug', 'error', 'last', 'error'])
})

for (const realm of ['local', 'foreign']) {
  test(`a fulfilled ${realm} handler promise does not cause a second then lookup on its value`, async t => {
    const logger = t.mock.method(console, 'error', () => {})
    const bus = new EventBus()
    const value = {}
    const ready = realm === 'local' ? Promise.resolve(value) : runInNewContext('Promise.resolve(value)', { value })
    bus.on('ready', () => ready)
    bus.on('ready', () => {
      Object.defineProperty(value, 'then', {
        get() { throw new Error('fulfilled value was inspected again') },
      })
    })

    bus.emit('ready')
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(logger.mock.callCount(), 0)
  })
}

for (const producer of ['handler', 'debug logger', 'error logger']) {
  test(`a fulfilled custom thenable from a ${producer} does not re-inspect its value`, async t => {
    const reports = []
    const inputError = new Error('ordinary handler failed')
    let reads = 0
    let calls = 0
    let continued = 0
    const value = {
      get then() {
        if (++reads !== 1) throw new Error('fulfilled thenable value was inspected again')
        return undefined
      },
    }
    const successful = {
      then(resolve) {
        assert.equal(this, successful)
        calls++
        resolve(value)
      },
    }
    t.mock.method(console, 'log', () => producer === 'debug logger' ? successful : undefined)
    t.mock.method(console, 'error', (...args) => {
      reports.push(args)
      if (producer === 'error logger') return successful
    })
    const bus = new EventBus({ debug: producer === 'debug logger' })
    bus.on('x', () => {
      if (producer === 'error logger') throw inputError
      if (producer === 'handler') return successful
    })
    bus.on('x', () => { continued++ })
    assert.equal(bus.emit('x'), undefined)
    assert.equal(continued, 1)
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(reads, 1)
    assert.equal(calls, 1)
    assert.deepEqual(reports, producer === 'error logger'
      ? [['[EventBus] Error in handler for "x":', inputError]]
      : [])
  })
}

test('a custom thenable adopting a rejected promise still reports the nested rejection', async t => {
  const logger = t.mock.method(console, 'error', () => {})
  const failure = new Error('adopted promise failed')
  const bus = new EventBus()
  bus.on('nested', () => ({
    then(resolve) { resolve(Promise.reject(failure)) },
  }))

  bus.emit('nested')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(logger.mock.callCount(), 1)
  assert.equal(logger.mock.calls[0].arguments[1], failure)
})

test('foreign logger promises never re-execute a thenable added after fulfillment', async t => {
  const value = {}
  const ready = runInNewContext('Promise.resolve(value)', { value })
  let calls = 0
  value.then = resolve => { calls++; resolve() }
  t.mock.method(console, 'log', () => ready)
  t.mock.method(console, 'error', () => ready)
  const bus = new EventBus({ debug: true })
  bus.on('x', () => { throw Error('handler failure') })

  bus.emit('x')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(calls, 0)
})

test('a native rejection is observed even if the returned promise shadows then', async t => {
  const logger = t.mock.method(console, 'error', () => {})
  const failure = Error('rejected operation')
  const bus = new EventBus()
  bus.on('x', () => Object.assign(Promise.reject(failure), { then: undefined }))

  bus.emit('x')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(logger.mock.callCount(), 1)
  assert.equal(logger.mock.calls[0].arguments[1], failure)
})

test('a foreign Promise subclass cannot hide its rejection behind an inherited then getter', async t => {
  const logger = t.mock.method(console, 'error', () => {})
  const failure = Error('rejected subclass')
  const bus = new EventBus()
  bus.on('x', () => runInNewContext(`
    class Task extends Promise {
      get then() { throw Error('then getter should not run') }
    }
    Task.reject(failure)
  `, { failure }))

  bus.emit('x')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(logger.mock.callCount(), 1)
  assert.equal(logger.mock.calls[0].arguments[1], failure)
})

test('dynamic thenables only require one get even when the proxy refuses membership checks', async t => {
  const logger = t.mock.method(console, 'error', () => {})
  const failure = Error('proxy rejected')
  const bus = new EventBus()
  let reads = 0
  bus.on('x', () => new Proxy({}, {
    has() { throw Error('membership is unavailable') },
    get(_, key) {
      if (key !== 'then') return undefined
      reads++
      return (_, reject) => reject(failure)
    },
  }))

  bus.emit('x')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(reads, 1)
  assert.equal(logger.mock.callCount(), 1)
  assert.equal(logger.mock.calls[0].arguments[1], failure)
})

test('explicitly bound handlers retain their receiver and remain removable by identity', () => {
  const bus = new EventBus()
  const receiver = {
    values: [],
    handle(value) { this.values.push(value) },
  }
  const callback = receiver.handle.bind(receiver)
  bus.on('change', callback)
  bus.once('change', callback)
  bus.emit('change', 1)
  bus.emit('change', 2)
  bus.off('change', callback)
  bus.emit('change', 3)
  assert.deepEqual(receiver.values, [1, 1, 2])
  assert.equal(bus.has('change'), false)
})

test('plain results and non-callable then fields never generate handler errors', async t => {
  const reported = []
  t.mock.method(console, 'error', (...args) => reported.push(args))
  const bus = new EventBus()
  const delivered = []
  bus.on('result', () => ({ status: 'done' }))
  bus.on('result', () => ({ then: 'later' }))
  bus.on('result', value => delivered.push(value))

  bus.emit('result', 42)
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(delivered, [42])
  assert.deepEqual(reported, [])
})

test('clearing an already empty event leaves unrelated subscriptions intact', () => {
  const bus = new EventBus()
  const received = []
  bus.once('ready', () => received.push('ready'))
  bus.on('update', () => received.push('update'))
  bus.emit('ready')
  bus.clear('ready')
  bus.emit('update')
  assert.deepEqual(received, ['ready', 'update'])
})
