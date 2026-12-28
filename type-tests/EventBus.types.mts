import { EventBus, type EventMap } from '../index.js'

interface Events {
  ready: [documentId: string]
  increment: [value: number, label?: string]
  close: []
  single: [value: string]
}

const bus = new EventBus<Events>()
const unsubscribeReady = bus.on('ready', id => {
  id.toUpperCase()
  // @ts-expect-error ready handlers receive strings
  id.toFixed()
})
bus.off('ready', id => {
  id.toUpperCase()
  // @ts-expect-error off uses the same payload types as on
  id.toFixed()
})
const unsubscribeIncrement = bus.once('increment', (value, label) => {
  const x: number = value
  const y: string | undefined = label
  // @ts-expect-error increment handlers receive numbers
  value.toUpperCase()
  // @ts-expect-error the optional label can be undefined
  label.trim()
  void x
  void y
})
bus.emit('ready', 'document')
bus.emit('increment', 10)
bus.emit('increment', 10, 'label')
bus.emit('close')
bus.emit('single', 'text')
unsubscribeReady()
unsubscribeIncrement()
// @ts-expect-error a disposer takes no arguments
unsubscribeReady('ready')
// @ts-expect-error a disposer takes no arguments
unsubscribeIncrement('increment')
bus.has('ready')
bus.clear('ready')
bus.clear()

// @ts-expect-error wrong event payload
bus.emit('ready', 123)
// @ts-expect-error unknown event
bus.on('unknown', () => {})
// @ts-expect-error unknown event
bus.once('unknown', () => {})
// @ts-expect-error unknown event
bus.off('unknown', () => {})
// @ts-expect-error unknown event
bus.emit('unknown')
// @ts-expect-error unknown event
bus.clear('unknown')
// @ts-expect-error unknown event
bus.has('unknown')
// @ts-expect-error missing event payload
bus.emit('ready')
// @ts-expect-error too many arguments
bus.emit('close', 1)
// @ts-expect-error extra required payload
bus.emit('increment', 10, 'label', 123)

const dynamicEvent: 'ready' | 'increment' = Math.random() > 0.5 ? 'ready' : 'increment'
// @ts-expect-error an event-name union cannot lose payload correlation
bus.emit(dynamicEvent, 'document')
// @ts-expect-error an event-name union cannot lose payload correlation
bus.emit(dynamicEvent, 10)

if (dynamicEvent === 'ready') bus.emit(dynamicEvent, 'document')
else bus.emit(dynamicEvent, 10)

// A union key is valid when every branch accepts the same payload.
const samePayloadEvent: 'ready' | 'single' = Math.random() > 0.5 ? 'ready' : 'single'
bus.emit(samePayloadEvent, 'document')

const loose = new EventBus()
loose.emit('anything', { payload: true })
loose.on('anything', () => {})
const record: EventMap = { arbitrary: ['value'] }
void record

// An immutable payload tuple describes the same emitted argument list.
type FrozenEvents = { changed: readonly [id: string, value?: number], done: readonly [] }
const frozen = new EventBus<FrozenEvents>()
const receive = (id: string, value?: number) => { void id; void value }
frozen.on('changed', receive)
frozen.once('changed', receive)
frozen.off('changed', receive)
frozen.emit('changed', 'a', 1)
frozen.emit('changed', 'a')
frozen.emit('done')
// @ts-expect-error immutable tuples still require the first argument
frozen.emit('changed')
// @ts-expect-error immutable tuples still check optional argument types
frozen.emit('changed', 'a', false)
