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

// An open map accepts extension events without erasing its named payloads.
interface ExtensibleEvents {
  [name: string]: readonly unknown[]
  progress: readonly [position: number, duration: number]
  download: readonly [received: number, total: number]
  mode: ['dark' | 'light']
  read: [(input: string) => void]
  update: [{ kind: 'text', value: string }]
  position: [[number, number]]
  ready: readonly []
}
const extensible = new EventBus<ExtensibleEvents>()
extensible.emit('plugin:custom', 1, 'extra')
extensible.emit('progress', 10, 100)
extensible.emit('ready')
// @ts-expect-error a known event still requires its complete tuple
extensible.emit('progress', 10)
// @ts-expect-error the index signature must not swallow a known argument type
extensible.emit('progress', '10', 100)
// @ts-expect-error a known empty tuple cannot accept extension arguments
extensible.emit('ready', true)
const openName = Math.random() > 0.5 ? 'progress' : 'ready'
// @ts-expect-error a union of known names cannot lose payload correlation
extensible.emit(openName, 10, 100)
const compatibleName = Math.random() > 0.5 ? 'progress' : 'download'
extensible.emit(compatibleName, 10, 100)
const pluginName: string = 'external'
extensible.emit(pluginName, 42)
extensible.emit('mode', 'dark')
extensible.emit('update', { kind: 'text', value: 'ready' })
extensible.emit('position', [1, 2])

const mixed: ['ready'] | ['progress', string] = Math.random() > 0.5 ? ['ready'] : ['progress', 'bad']
// @ts-expect-error every member of a spread union must be a valid call
extensible.emit(...mixed)
const valid: ['ready'] | ['progress', number, number] = Math.random() > 0.5 ? ['ready'] : ['progress', 10, 100]
extensible.emit(...valid)

function forward<T extends EventMap, K extends keyof T & string>(target: EventBus<T>, event: K, ...args: T[K]) {
  target.emit(event, ...args)
}
forward(loose, 'anything', 1)
const mixedName = Math.random() > 0.5 ? 'mode' : 'custom'
extensible.emit(mixedName, 'dark')
// @ts-expect-error a plugin key cannot hide a restricted built-in payload
extensible.emit(mixedName, 'purple')
extensible.emit('read', input => input.toUpperCase())
extensible.emit('read', input => {
  // @ts-expect-error the callback receives the type from the named event
  input.toFixed()
})
new EventBus<Record<string, [(n: number) => string]>>().emit('check', n => n.toFixed())
function emitSignal<K extends 'progress' | 'download'>(target: EventBus<ExtensibleEvents>, key: K) {
  target.emit(key, 2, 4)
}
emitSignal(extensible, compatibleName)
function relayExtensible<T extends keyof ExtensibleEvents & string>(event: T, ...args: ExtensibleEvents[T]) {
  extensible.emit(event, ...args)
}
relayExtensible('mode', 'dark')

const numeric = new EventBus<Record<string, [number]>>()
// @ts-expect-error a bound homogeneous bus must still require numbers
const sendString: (name: string, value: string) => void = numeric.emit.bind(numeric)
// @ts-expect-error incompatible homogeneous maps must remain distinct
const relayString: EventBus<Record<string, [string]>>['emit'] = numeric.emit

interface PluginEvents {
  [name: `plugin:${string}`]: readonly unknown[]
  'plugin:progress': readonly [percentage: number]
  'plugin:read': [(text: string) => void]
  ready: []
}
const plugins = new EventBus<PluginEvents>()
plugins.emit('ready')
plugins.emit('plugin:progress', 20)
plugins.emit('plugin:read', text => text.trim())
plugins.emit('plugin:custom', 1, 'extra')
const pluginKey: `plugin:${string}` = 'plugin:custom'
plugins.emit(pluginKey, 'ok')
// @ts-expect-error a matching template index does not erase the named tuple
plugins.emit('plugin:progress', '20')
// @ts-expect-error a known event requires its argument
plugins.emit('plugin:progress')
// @ts-expect-error extension events must match the prefix
plugins.emit('other', true)

interface CallbackEvents {
  [name: string]: readonly unknown[]
  [name: `fn:${string}`]: [(input: string) => void]
}
const callbacks = new EventBus<CallbackEvents>()
callbacks.emit('fn:test', input => input.trim())
callbacks.emit('custom', 1)
// @ts-expect-error a patterned extension takes a callback
callbacks.emit('fn:test', 1)
// @ts-expect-error the callback is required
callbacks.emit('fn:test')

interface NumericPlugins {
  'plugin:start': [1]
  [name: `plugin:${string}`]: [number]
  other: [number]
}
const numericPlugins = new EventBus<NumericPlugins>()
// @ts-expect-error binding must preserve argument constraints
const wrongBound: (name: string, value: string) => void = numericPlugins.emit.bind(numericPlugins)
// @ts-expect-error an assigned emit must preserve argument constraints
const wrongNamed: (name: 'other', value: string) => void = numericPlugins.emit

// @ts-expect-error extension payloads cannot be assigned to an unrelated empty event
const wrongPluginAssignment: (name: 'ready', extra: string) => void = plugins.emit

const numericKey = Math.random() > 0.5 ? 'plugin:custom' : 'other'
numericPlugins.emit(numericKey, 1)
// @ts-expect-error a common payload must match every possible key
numericPlugins.emit(numericKey, 'invalid')

declare const openCall: ['plugin:custom', string] | ['ready']
extensible.emit(...openCall)
plugins.emit(...openCall)
declare const badOpenCall: ['plugin:custom', string] | ['plugin:progress', string]
// @ts-expect-error a spread extension cannot hide an invalid named payload
plugins.emit(...badOpenCall)

interface ScopedPlugins {
  [name: `plugin:${string}`]: readonly unknown[]
  [name: `plugin:metric:${string}`]: [number]
}
const scoped = new EventBus<ScopedPlugins>()
scoped.emit('plugin:other', 'value')
scoped.emit('plugin:metric:fps', 60)
// @ts-expect-error a narrower template must retain its required numeric payload
scoped.emit('plugin:metric:fps', '60')
// @ts-expect-error a broad plugin index cannot make the metric optional
scoped.emit('plugin:metric:fps')
// @ts-expect-error a metric accepts exactly one value
scoped.emit('plugin:metric:fps', 60, 30)
declare const scopedCall: ['plugin:other', string] | ['plugin:metric:fps']
// @ts-expect-error both branches of a spread must carry valid payloads
scoped.emit(...scopedCall)
function forwardScoped<K extends keyof ScopedPlugins>(key: K, ...args: ScopedPlugins[K]) {
  scoped.emit(key, ...args)
}
forwardScoped('plugin:metric:fps', 60)
const scopedName = Math.random() > 0.5 ? 'plugin:other' : 'plugin:metric:fps'
scoped.emit(scopedName, 60)
// @ts-expect-error a union that may be a metric still requires a number
scoped.emit(scopedName, 'bad')

// @ts-expect-error a union that might be a metric cannot omit the payload
scoped.emit(scopedName)
// @ts-expect-error a union that might be a metric cannot take an extra argument
scoped.emit(scopedName, 60, 30)
function sendMetric<K extends `plugin:metric:${string}`>(key: K) {
  scoped.emit(key, 60)
}
sendMetric('plugin:metric:fps')

interface OpenPlugins extends ScopedPlugins {
  [name: string]: readonly unknown[]
}
const openPlugins = new EventBus<OpenPlugins>()
openPlugins.emit('other', 'value')
openPlugins.emit('plugin:metric:fps', 60)
// @ts-expect-error adding a string index must not erase a metric's arity
openPlugins.emit('plugin:metric:fps')
// @ts-expect-error a nested metric still accepts exactly one value
openPlugins.emit('plugin:metric:fps', 60, 30)
// @ts-expect-error a nested metric still requires a number
openPlugins.emit('plugin:metric:fps', '60')

interface MultiplePlugins {
  [name: `plugin:${string}`]: unknown[]
  [name: `plugin:metric:${string}`]: [number]
  [name: `plugin:label:${string}`]: [string]
  'plugin:metric:fixed': [0]
  ready: []
}
const multiple = new EventBus<MultiplePlugins>()
const possibleMetric = Math.random() > .5 ? 'plugin:metric:fixed' : 'plugin:metric:fps'
multiple.emit(possibleMetric, 0)
// @ts-expect-error a named metric only accepts zero
multiple.emit(possibleMetric, 1)
const maybeReady = Math.random() > .5 ? 'ready' : 'plugin:metric:fps'
// @ts-expect-error the ready event has no payload
multiple.emit(maybeReady, 1)
// @ts-expect-error labels and metrics have incompatible payloads
multiple.emit(Math.random() > .5 ? 'plugin:label:a' : 'plugin:metric:fps', 1)
declare const messages: ['plugin:metric:fps', number] | ['plugin:label:x', string]
multiple.emit(...messages)
function sendLabel<K extends `plugin:label:${string}`>(key: K) {
  multiple.emit(key, 'abc')
}
sendLabel('plugin:label:a')

// A key can match both a prefix and a suffix without either index
// signature being a subtype of the other.
interface TaggedEvents {
  [name: `task:${string}`]: readonly unknown[]
  [name: `${string}:count`]: [number]
}
const tagged = new EventBus<TaggedEvents>()
tagged.emit('task:name', 'label')
tagged.emit('job:count', 1)
tagged.emit('task:count', 2)
// @ts-expect-error both signatures match so a count is required
tagged.emit('task:count')
// @ts-expect-error task:count must also satisfy the numeric suffix
tagged.emit('task:count', 'oops')
// @ts-expect-error the suffix accepts only one argument
tagged.emit('task:count', 2, 3)
declare const taggedCall: ['task:name', string] | ['task:count', string]
// @ts-expect-error invalid intersections cannot hide inside spread calls
tagged.emit(...taggedCall)
function forwardTagged<K extends keyof TaggedEvents>(name: K, ...args: TaggedEvents[K]) {
  tagged.emit(name, ...args)
}

function emitCount<K extends `${string}:count`>(name: K) {
  tagged.emit(name, 3)
}
emitCount('task:count')
const maybeCount = Math.random() > 0.5 ? 'task:count' : 'task:label'
tagged.emit(maybeCount, 3)
// @ts-expect-error a task may be a count
tagged.emit(maybeCount, 'bad')
// @ts-expect-error a count cannot omit its argument
tagged.emit(maybeCount)
interface SeparateEvents {
  [name: `title:${string}`]: [string]
  [name: `count:${string}`]: [number]
}
const separate = new EventBus<SeparateEvents>()
function emitTitle<K extends `title:${string}`>(name: K) {
  separate.emit(name, 'ready')
}
emitTitle('title:page')

// @ts-expect-error a detached emitter must retain the payload of each separate prefix
const wrongCount: (name: 'count:id', value: string) => void = separate.emit
interface LoosePrefixes {
  [name: `log:${string}`]: readonly unknown[]
  [name: `counter:${string}`]: [number]
}
const logs = new EventBus<LoosePrefixes>()
function log<K extends `log:${string}`>(name: K) {
  logs.emit(name, 'abc')
  logs.emit(name)
}
log('log:hello')
interface MeasuredEvents {
  [name: `task:${string}`]: [number | boolean]
  [name: `${string}:count`]: [number]
}
const measured = new EventBus<MeasuredEvents>()
measured.emit('task:done', true)
measured.emit(maybeCount, 1)
// @ts-expect-error the narrower suffix must also accept the payload of a possible count
measured.emit(maybeCount, true)

// Assigning or binding an overloaded generic method can erase its type
// parameters. A concrete consumer must still satisfy both signatures.
// @ts-expect-error a detached count emitter requires a numeric value
const badCountEmitter: (name: 'task:count', value: string) => void = tagged.emit
// @ts-expect-error binding must also preserve the overlapping count constraint
const badBoundCount: (name: 'task:count', value: string) => void = tagged.emit.bind(tagged)
const emitTaggedCount: (name: 'task:count', value: number) => void = tagged.emit.bind(tagged)
const emitTaskName: (name: 'task:name', value: string) => void = tagged.emit.bind(tagged)
const compatible: (name: 'task:count', value: number) => void = tagged.emit
declare const taggedMessages: ['task:count', number] | ['task:name', string]
tagged.emit(...taggedMessages)

interface FlexibleTasks {
  [name: `task:${string}`]: readonly unknown[]
  [name: `${string}:fn`]: [fn: (value: string) => number]
  [name: `${string}:note`]: [title: string, priority?: number]
  [name: `${string}:send`]: [topic: string, ...data: number[]]
}
const tasks = new EventBus<FlexibleTasks>()
tasks.emit('task:fn', value => value.length)
tasks.emit('task:note', 'title')
tasks.emit('task:note', 'title', 1)
tasks.emit('task:send', 'topic')
tasks.emit('task:send', 'topic', 1, 2)
// @ts-expect-error a rest tuple still requires its first argument
tasks.emit('task:send')
// @ts-expect-error the optional priority must be numeric
tasks.emit('task:note', 'title', 'urgent')
// @ts-expect-error all remaining arguments must be numeric
tasks.emit('task:send', 'topic', 1, 'bad')
declare const flexCall: ['task:custom', number] | ['task:note', string, number]
tasks.emit(...flexCall)

// Preserve both explicit type argument forms used by wrappers.
scoped.emit<[number]>('plugin:metric:fps', 60)
scoped.emit<'plugin:metric:fps', [number]>('plugin:metric:fps', 60)
bus.emit<'ready', ['ready', string]>('ready', 'document')
// @ts-expect-error a metric does not accept a string even with an explicit tuple
scoped.emit<[string]>('plugin:metric:fps', '60')
// @ts-expect-error an incompatible explicit key and payload must be rejected
scoped.emit<'plugin:metric:fps', [string]>('plugin:metric:fps', '60')

interface IndexedEvents {
  [name: `row:${number}`]: readonly unknown[]
  [name: `${string}:1`]: [number]
}
const indexed = new EventBus<IndexedEvents>()
indexed.emit('row:2', 'other')
indexed.emit('row:1', 42)
// @ts-expect-error the numeric key also matches the fixed suffix
indexed.emit('row:1', 'wrong')
// @ts-expect-error a matching suffix requires its payload
indexed.emit('row:1')

function emitRow<K extends `row:${number}`>(key: K) {
  indexed.emit(key, 1)
  // @ts-expect-error the key might still be row:1
  indexed.emit(key, 'wrong')
}
interface ExtendedRows extends IndexedEvents {
  [name: `event:${string}:done`]: [boolean]
}
const extendedRows = new EventBus<ExtendedRows>()
function finishEvent<K extends `event:${string}:done`>(key: K) {
  extendedRows.emit(key, true)
  // @ts-expect-error the independent pattern retains its boolean payload
  extendedRows.emit(key, 1)
}

interface CompletedRows {
  [name: `row:${number}:done`]: readonly unknown[]
  [name: `${string}:1:${string}`]: [number]
}
const completedRows = new EventBus<CompletedRows>()
completedRows.emit('row:2:done', 'other')
completedRows.emit('row:1:done', 1)
// @ts-expect-error a numeric slot can also intersect in the middle of a key
completedRows.emit('row:1:done', 'wrong')

// Fixed slots from both patterns can interleave beyond their first dynamic key.
type InterleavedRow = `row:${number}:1:${number}:3:${number}:done`
type MeasuredRow = `row:${number}:${number}:2:${number}:${number}:done`
type InterleavedEvents = Record<InterleavedRow, readonly unknown[]> & Record<MeasuredRow, [number]>
const interleaved = new EventBus<InterleavedEvents>()
interleaved.emit('row:4:1:7:3:5:done', 'other')
interleaved.emit('row:4:7:2:8:5:done', 1)
interleaved.emit('row:4:1:2:3:5:done', 1)
interleaved.emit<'row:4:1:7:3:5:done', [string]>('row:4:1:7:3:5:done', 'other')
// @ts-expect-error a key matching both patterns requires the numeric payload
interleaved.emit('row:4:1:2:3:5:done', 'wrong')
// @ts-expect-error the matching numeric payload is required
interleaved.emit('row:4:1:2:3:5:done')
// @ts-expect-error an explicit broad key cannot bypass the matching pattern
interleaved.emit<InterleavedRow, [string]>('row:4:1:2:3:5:done', 'wrong')
declare const possibleInterleaved: InterleavedRow
interleaved.emit(possibleInterleaved, 1)
interleaved.emit<InterleavedRow, [number]>(possibleInterleaved, 1)
// @ts-expect-error an unresolved row name can also match the numeric pattern
interleaved.emit(possibleInterleaved, 'wrong')

// Two patterns can each constrain alternating positions. Neither fixed
// prefix/suffix merge alone can witness every crossing.
type AlternatingRow = `row:${number}:1:${number}:3:${number}:ready`
type AlternatingMetric = `row:${number}:${number}:2:${number}:4:ready`
type AlternatingEvents = Record<AlternatingRow, readonly unknown[]> & Record<AlternatingMetric, [number]>
const alternating = new EventBus<AlternatingEvents>()
const alternatingWitness: AlternatingRow & AlternatingMetric = 'row:0:1:2:3:4:ready'
declare const alternatingRow: AlternatingRow
alternating.emit('row:0:1:7:3:9:ready', 'ordinary')
alternating.emit('row:0:8:2:9:4:ready', 1)
alternating.emit(alternatingWitness, 1)
alternating.emit(alternatingRow, 1)
alternating.emit<AlternatingRow, [number]>(alternatingRow, 1)
// @ts-expect-error a literal matching both patterns must use the metric payload
alternating.emit('row:0:1:2:3:4:ready', 'wrong')
// @ts-expect-error a broad row can match the metric
alternating.emit(alternatingRow, 'wrong')
// @ts-expect-error explicit broad keys must obey the same intersection
alternating.emit<AlternatingRow, [string]>(alternatingRow, 'wrong')
// @ts-expect-error a literal matching both patterns requires an argument
alternating.emit(alternatingWitness)
declare const alternatingBadCall: ['row:0:1:7:3:9:ready', string] | ['row:0:1:2:3:4:ready', string]
// @ts-expect-error the invalid intersecting member cannot hide in a spread
alternating.emit(...alternatingBadCall)
declare const alternatingGoodCall: ['row:0:1:7:3:9:ready', string] | ['row:0:1:2:3:4:ready', number]
alternating.emit(...alternatingGoodCall)

// Fixed segments can have multiple characters and use other delimiters.
type MultiRow = `cell/${number}/11/${number}/33/${number}/done`
type MultiMetric = `cell/${number}/${number}/22/${number}/44/done`
const multiRows = new EventBus<Record<MultiRow, readonly unknown[]> & Record<MultiMetric, [number]>>()
const multiWitness: MultiRow & MultiMetric = 'cell/0/11/22/33/44/done'
declare const multiRow: MultiRow
multiRows.emit('cell/0/11/99/33/44/done', 'ordinary')
multiRows.emit('cell/0/99/22/33/44/done', 1)
multiRows.emit(multiWitness, 1)
multiRows.emit(multiRow, 1)
multiRows.emit<MultiRow, [number]>(multiRow, 1)
// @ts-expect-error a multi-character matching segment retains the numeric constraint
multiRows.emit(multiWitness, 'wrong')
// @ts-expect-error an unresolved row can match the metric
multiRows.emit(multiRow, 'wrong')
// @ts-expect-error explicit broad keys cannot hide the matching metric
multiRows.emit<MultiRow, [string]>(multiRow, 'wrong')
// @ts-expect-error a matching metric requires its argument
multiRows.emit(multiWitness)

// Matching prefix and anchors alone do not prove an intersection.
type LeftCell = `cell/${number}/11/${number}/done`
type RightCell = `cell/${number}/22/${number}/done`
const disjointCells = new EventBus<Record<LeftCell, readonly unknown[]> & Record<RightCell, [number]>>()
declare const leftCell: LeftCell
disjointCells.emit(leftCell, 'ordinary')
disjointCells.emit<LeftCell, [string]>(leftCell, 'ordinary')
disjointCells.emit('cell/0/22/1/done', 1)
// @ts-expect-error the independent metric still needs a number
disjointCells.emit('cell/0/22/1/done', 'wrong')

// Checking independent namespaces should not expand all pairs of suffixes.
type Panel = `${0 | 1 | 2 | 3}${0 | 1 | 2 | 3 | 4 | 5 | 6 | 7}`
type PanelEvents = { [K in `panel:widget:${Panel}:metric:${number}:ready`]: [number] }
const panels = new EventBus<PanelEvents>()
panels.emit('panel:widget:00:metric:1:ready', 1)
// @ts-expect-error a large set of independent templates must retain its payloads
panels.emit('panel:widget:37:metric:1:ready', 'wrong')

// A listener of a shared channel must handle every variant, even when
// the payload tuples are immutable.
interface ChangeEvents {
  changed: readonly [id: number] | readonly [id: string, label: string]
}
const changes = new EventBus<ChangeEvents>()
function receiveChange(id: number | string, label?: string) {
  return label ?? String(id)
}
changes.on('changed', receiveChange)
changes.once('changed', receiveChange)
changes.off('changed', receiveChange)
// @ts-expect-error a listener must also accept the numeric variant
changes.on('changed', (id: string, label: string) => {})

function subscribe<T extends { [P in keyof T]: readonly unknown[] }, K extends keyof T & string>(
  target: EventBus<T>, key: K, handler: (...args: T[K]) => void,
) {
  target.on(key, handler)
  target.once(key, handler)
  target.off(key, handler)
  target.on(key, (...args) => { const payload: T[K] = args; void payload })
}

// Spreading an intersection can widen it to an array and lose its arity.
type CombinedPayload = readonly [id: number, label: string] & readonly unknown[]
const combined = new EventBus<{ selected: CombinedPayload }>()
combined.on('selected', (...args: CombinedPayload) => { void args })
combined.emit('selected', 1, 'one')
// @ts-expect-error a tuple intersection still requires both fields
combined.emit('selected', 1)
// @ts-expect-error the tuple intersection retains the order of its fields
combined.emit('selected', 'one', 1)
// @ts-expect-error extra arguments do not belong to this event
combined.emit('selected', 1, 'one', true)
const correctSelection: (event: 'selected', id: number, label: string) => void = combined.emit
// @ts-expect-error a bound emitter must still require the complete tuple
const wrongSelection: (event: 'selected', id: number) => void = combined.emit.bind(combined)
declare const selection: CombinedPayload
combined.emit('selected', ...selection)
const mixedPayloads = new EventBus<{
  change: CombinedPayload | readonly [flag: boolean]
  ready: [key: string, ...values: number[]]
  save: readonly [id: number, name?: string] & readonly unknown[]
}>()
mixedPayloads.emit('change', true)
mixedPayloads.emit('change', 1, 'one')
// @ts-expect-error distribution over alternatives must preserve correlation
mixedPayloads.emit('change', true, 'one')
mixedPayloads.emit('save', 1)
mixedPayloads.emit('save', 1, 'one')
// @ts-expect-error the first field is required
mixedPayloads.emit('save')
mixedPayloads.emit('ready', 'data', 1, 2)
// @ts-expect-error the variadic tuple retains its prefix
mixedPayloads.emit('ready', 1)

const selectionBus = new EventBus<{
  selected: CombinedPayload
  ok: [string]
  next: [string]
}>()
declare const matchingKey: 'ok' | 'next'
selectionBus.emit('selected', ...selection)
selectionBus.emit(matchingKey, 'ok')
// @ts-expect-error a second key does not relax tuple arity
selectionBus.emit('selected', 1)
// @ts-expect-error a second key does not relax tuple order
selectionBus.emit('selected', 'one', 1)
// @ts-expect-error unrelated names cannot use this payload
selectionBus.emit('ok', 1, 'one')
declare const wrongSelectionKey: 'selected' | 'ok'
// @ts-expect-error incompatible names must be narrowed
selectionBus.emit(wrongSelectionKey, 'ok')
declare const eitherSelection: 'first' | 'second'
const pairedSelections = new EventBus<{ first: CombinedPayload, second: CombinedPayload }>()
pairedSelections.emit(eitherSelection, 1, 'one')
pairedSelections.emit('second', ...selection)
// @ts-expect-error a shared payload still requires both fields
pairedSelections.emit(eitherSelection, 1)

const openSelection = new EventBus<{ [key: string]: readonly unknown[], selected: CombinedPayload }>()
openSelection.emit('selected', 1, 'one')
openSelection.emit('other', 1)
openSelection.emit('selected', ...selection)
// @ts-expect-error an open index must not hide a missing label
openSelection.emit('selected', 1)
// @ts-expect-error an open index must not erase the order of the fields
openSelection.emit('selected', 'one', 1)

type Coordinates = Record<`row:${number}:${number}`, [number]>
  & Record<`row:${string}:1`, [1]>
const coordinates = new EventBus<Coordinates>()
declare const coordinate: `row:${number}:${number}`
coordinates.emit('row:2:2', 2)
coordinates.emit('row:2:1', 1)
coordinates.emit(coordinate, 1)
// @ts-expect-error the matching suffix requires the literal 1
coordinates.emit('row:2:1', 2)
// @ts-expect-error a dynamic coordinate can also have the matching suffix
coordinates.emit(coordinate, 2)

combined.emit<'selected', CombinedPayload>('selected', 1, 'one')
// @ts-expect-error explicit type arguments must not erase the required label
combined.emit<'selected', CombinedPayload>('selected', 1)
// @ts-expect-error explicit arguments must preserve field order
combined.emit<'selected', CombinedPayload>('selected', 'one', 1)
combined.emit<'selected', CombinedPayload>('selected', ...selection)
// @ts-expect-error a spread-compatible signature still requires the payload
combined.emit<'selected', CombinedPayload>('selected')
// @ts-expect-error extra explicit arguments cannot be accepted by the spread form
combined.emit<'selected', CombinedPayload>('selected', 1, 'one', 2)
type ExplicitChange = CombinedPayload | readonly [flag: boolean]
mixedPayloads.emit<'change', ExplicitChange>('change', ...selection)
mixedPayloads.emit<'change', ExplicitChange>('change', true)
declare const singleSelection: readonly [id: 1, label: 'one'] & readonly unknown[]
combined.emit<'selected', CombinedPayload>('selected', ...singleSelection)
type MaybeLabel = readonly [id: number, label?: string] & readonly unknown[]
declare const idOnly: readonly [id: number] & readonly unknown[]
new EventBus<{ selected: MaybeLabel }>().emit<'selected', MaybeLabel>('selected', ...idOnly)

openSelection.emit<'selected', CombinedPayload>('selected', ...selection)
// @ts-expect-error a spread of the wrong element type is still invalid
combined.emit<'selected', CombinedPayload>('selected', ...[true, false])

class SelectionBus extends EventBus<{ selected: CombinedPayload }> {
  select(payload: CombinedPayload) {
    super.emit<'selected', CombinedPayload>('selected', ...payload)
  }
}
new SelectionBus().select(selection)

// Explicit generic forwarding must preserve the same matching-key
// constraints as inferred emits, even when the key is a broad template.
coordinates.emit<`row:${number}:${number}`, [1]>(coordinate, 1)
// @ts-expect-error a dynamic coordinate may have the reserved suffix
coordinates.emit<`row:${number}:${number}`, [number]>(coordinate, 2)
// @ts-expect-error an explicit wide key must not hide a matching suffix
coordinates.emit<`row:${number}:${number}`, [number]>('row:2:1', 2)
interface NumberedRows {
  [name: `row:${number}`]: readonly unknown[]
  'row:1': [number]
}
const numberedRows = new EventBus<NumberedRows>()
declare const numberedRow: `row:${number}`
numberedRows.emit<`row:${number}`, [number]>(numberedRow, 1)
// @ts-expect-error a named override is required for a broad numeric key
numberedRows.emit<`row:${number}`, [string]>(numberedRow, 'wrong')
// @ts-expect-error a named override cannot be bypassed explicitly
numberedRows.emit<`row:${number}`, [string]>('row:1', 'wrong')

// A finite map can expose more compatible named keys than TypeScript's
// discriminated tuple-union assignment can decompose at one call site.
type ChannelDigit = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7
type MetricChannel = `metric:${ChannelDigit}${ChannelDigit}:updated`
type MetricEvents = Record<MetricChannel, readonly [value: number, label?: string]>
  & { ready: readonly [] }
const metrics = new EventBus<MetricEvents>()
declare const metricChannel: MetricChannel
metrics.emit(metricChannel, 1)
metrics.emit(metricChannel, 1, 'sample')
metrics.emit('metric:77:updated', 1)
// @ts-expect-error a compatible name union still requires its payload
metrics.emit(metricChannel)
// @ts-expect-error the large compatible union cannot widen the payload
metrics.emit(metricChannel, 'bad')
// @ts-expect-error the optional field is still a string
metrics.emit(metricChannel, 1, false)
declare const maybeMetricOrReady: MetricChannel | 'ready'
// @ts-expect-error a union that can be a payload-free event cannot be emitted with a metric payload
metrics.emit(maybeMetricOrReady, 1)
// @ts-expect-error the ready branch cannot make a metric's value optional
metrics.emit(maybeMetricOrReady)

const variants = new EventBus<{
  variant: readonly [number] | readonly [string], numeric: [number], text: [string]
}>()
declare const numericVariant: 'variant' | 'numeric'
declare const textVariant: 'variant' | 'text'
variants.emit(numericVariant, 1)
variants.emit(textVariant, 'label')
// @ts-expect-error every key in the group must accept the chosen alternative
variants.emit(numericVariant, 'wrong')
// @ts-expect-error a numeric alternative cannot be sent to a text channel
variants.emit(textVariant, 1)

const finiteContext = new EventBus<{ ready: [], inspect: [(value: number) => void] }>()
finiteContext.emit('inspect', value => {
  value.toFixed()
  // @ts-expect-error a contextual callback still receives a number
  value.toUpperCase()
})

// A finite map can expose several different callback payload signatures.
// The selected literal key must supply the callback's contextual type.
const callbackPayloads = new EventBus<{
  number: [(value: number) => string]
  text: [(value: string) => number]
}>()
callbackPayloads.emit('number', value => {
  // @ts-expect-error number callback cannot receive a string
  value.toUpperCase()
  return value.toFixed()
})
callbackPayloads.emit('text', value => {
  // @ts-expect-error text callback cannot receive a number
  value.toFixed()
  return value.length
})
const dispatchCallback = callbackPayloads.emit.bind(callbackPayloads)
dispatchCallback('number', value => value.toFixed())
// @ts-expect-error a bound dispatcher keeps the original callback type
dispatchCallback('text', (value: number) => value)
declare const callbackKey: 'number' | 'text'
// A separately typed callback accepted by both branches remains valid.
declare const sharedCallback: (value: string | number) => never
callbackPayloads.emit(callbackKey, sharedCallback)
// @ts-expect-error a union cannot receive a callback valid for only one key
callbackPayloads.emit(callbackKey, (value: number) => value.toFixed())
declare const callbackCall: ['number', (value: number) => string] | ['text', (value: string) => number]
callbackPayloads.emit(...callbackCall)
declare const invalidCallbackCall: ['number', (value: string) => number] | ['text', (value: string) => number]
// @ts-expect-error each branch of a spread must preserve callback correlation
callbackPayloads.emit(...invalidCallbackCall)


const multiCallbacks = new EventBus<{
  a: [number, (value: number) => string], b: [number, (value: number) => string], c: [string, (value: string) => number],
}>()
function forwardCompatible<K extends 'a' | 'b'>(key: K) {
  multiCallbacks.emit(key, 1, (value: number) => value.toFixed())
  multiCallbacks.emit(key, 1, value => value.toFixed())
}
multiCallbacks.emit('a', 1, value => {
  // @ts-expect-error a numeric callback cannot assume string
  value.toUpperCase()
  return value.toFixed()
})
multiCallbacks.emit('c', 'sample', value => {
  // @ts-expect-error text callback cannot assume number
  value.toFixed()
  return value.length
})
const multiBound = multiCallbacks.emit.bind(multiCallbacks)
multiBound('a', 1, value => value.toFixed())
// @ts-expect-error preserve correlation of bound non-leading callback
multiBound('a', 1, (value: string) => value.length)

// Optional argument hints do not widen the original full-call constraint,
// including explicitly assigned dispatchers and variadic callbacks.
const commonDispatcher: (event: 'number' | 'text', cb: (value: string | number) => never) => void = dispatchCallback
// @ts-expect-error a bound dispatcher cannot assume only the numeric branch
const badUnionDispatcher: (event: 'number' | 'text', cb: (value: number) => string) => void = dispatchCallback
// @ts-expect-error an unbound dispatcher cannot assume only the string branch
const badUnionUnbound: (event: 'number' | 'text', cb: (value: string) => number) => void = callbackPayloads.emit

const restCallbacks = new EventBus<{
  a: [number, ...((value: number) => string)[]], b: [string, ...((value: string) => number)[]],
}>()
restCallbacks.emit('a', 1, value => {
  // @ts-expect-error a number callback cannot assume string
  value.toUpperCase()
  return value.toFixed()
}, value => value.toFixed())
restCallbacks.emit('b', 'test', value => {
  // @ts-expect-error a string callback cannot assume number
  value.toFixed()
  return value.length
}, value => value.length)
const variadicCallbacks = new EventBus<{
  a: ((value: number) => string)[], b: ((value: string) => number)[],
}>()
variadicCallbacks.emit('a', value => value.toFixed(), value => value.toFixed())
variadicCallbacks.emit('b', value => value.length, value => value.length)
// @ts-expect-error variadic callbacks preserve the selected key
variadicCallbacks.emit('a', (value: string) => value.length)

// Compatible finite event names can independently declare the same optional
// tuple. Their subscription callbacks must retain optional positional context.
const optionalSubscriptions = new EventBus<{
  a: [id: number, label?: string]
  b: [id: number, label?: string]
}>()
declare const optionalKey: 'a' | 'b'
optionalSubscriptions.on(optionalKey, (id, label) => { id.toFixed(); label?.toUpperCase() })
optionalSubscriptions.on<'a' | 'b'>(optionalKey, (id, label) => { id.toFixed(); label?.toUpperCase() })
optionalSubscriptions.once(optionalKey, (id, label) => { id.toFixed(); label?.toUpperCase() })
optionalSubscriptions.off(optionalKey, (id, label) => { id.toFixed(); label?.toUpperCase() })
const boundOptionalSubscription = optionalSubscriptions.on.bind(optionalSubscriptions)
boundOptionalSubscription(optionalKey, (id, label) => { id.toFixed(); label?.toUpperCase() })
optionalSubscriptions.on('a', (id, label) => { id.toFixed(); label?.toUpperCase() })
// @ts-expect-error a numeric id is still required
optionalSubscriptions.on(optionalKey, (id: string) => {})
// @ts-expect-error an optional label cannot be required by a subscriber
optionalSubscriptions.on(optionalKey, (id: number, label: string) => {})
// @ts-expect-error explicit union preserves every optional argument
optionalSubscriptions.once<'a' | 'b'>(optionalKey, (id: number, label: string) => {})
// @ts-expect-error bound subscriber preserves optional payload
boundOptionalSubscription(optionalKey, (id: number, label: string) => {})

const readonlyOptionalSubscriptions = new EventBus<{
  a: readonly [id: number, label?: string]
  b: readonly [id: number, label?: string]
}>()
readonlyOptionalSubscriptions.on(optionalKey, (id, label) => { id.toFixed(); label?.toUpperCase() })
readonlyOptionalSubscriptions.off<'a' | 'b'>(optionalKey, (id, label) => { id.toFixed(); label?.toUpperCase() })
const differentSubscriptions = new EventBus<{
  a: [id: number, label?: string]
  b: [id: string, label?: boolean]
}>()
differentSubscriptions.on(optionalKey, (id: number | string, label?: string | boolean) => { void [id, label] })
// @ts-expect-error a heterogeneous key still needs a callback valid for both branches
differentSubscriptions.on(optionalKey, (id: number, label?: string) => {})

// Handlers are called detached, without the object or bus as a receiver.
// A callback requiring an explicit receiver must be bound before registration.
const receiverBus = new EventBus<{ update: [value: number], done: [] }>()
const receiver = {
  value: 0,
  update(this: { value: number }, value: number) {
    this.value = value
  },
  implicit(value: number) {
    return value * 2
  },
}
// @ts-expect-error a detached handler cannot require an object receiver
receiverBus.on('update', receiver.update)
// @ts-expect-error once has the same detached invocation contract
receiverBus.once('update', receiver.update)
const boundReceiverRegistration = receiverBus.on.bind(receiverBus)
// @ts-expect-error binding the bus method does not bind its callback
boundReceiverRegistration('update', receiver.update)
const boundReceiver = receiver.update.bind(receiver)
receiverBus.on('update', boundReceiver)
receiverBus.once('update', boundReceiver)
receiverBus.off('update', boundReceiver)
receiverBus.off('update', receiver.update)
receiverBus.on('update', value => { receiver.value = value })
receiverBus.once('update', function (this: void, value) { receiver.value = value })
receiverBus.on('update', function (this: undefined, value) { receiver.value = value })
receiverBus.once('update', function (this: unknown, value) { receiver.value = value })
// A method with no explicit receiver requirement follows normal TS assignability.
receiverBus.on('update', receiver.implicit)
receiverBus.once('done', function () {
  const absentReceiver: undefined = this
  void absentReceiver
})

// A finite event with differently typed fixed and rest callbacks contextualizes
// the entire selected argument list, not just fixed tuple positions.
type SelectRow = (row: { id: number }) => boolean
type FormatLabel = (label: string) => string
type VariadicCallbacks = {
  filters: readonly [first: SelectRow, ...rest: FormatLabel[]]
  sameFilters: readonly [first: SelectRow, ...rest: FormatLabel[]]
  labels: readonly [first: FormatLabel, ...rest: SelectRow[]]
}
const pipelineCallbacks = new EventBus<VariadicCallbacks>()
pipelineCallbacks.emit('filters', row => row.id > 0, label => label.trim(), label => label.toUpperCase())
pipelineCallbacks.emit.bind(pipelineCallbacks)('labels', label => label.trim(), row => row.id === 1, row => row.id < 0)
// @ts-expect-error a rest transform receives a label, not a row
pipelineCallbacks.emit('filters', row => row.id > 0, label => label.id > 0 ? 'yes' : 'no')

declare const selectRow: SelectRow
declare const formatLabel: FormatLabel
declare const mixedVariadicKey: 'filters' | 'labels'
declare const correlatedVariadicCall: ['filters', SelectRow, ...FormatLabel[]] | ['labels', FormatLabel, ...SelectRow[]]
pipelineCallbacks.emit(...correlatedVariadicCall)
function forwardVariadicFilters<K extends 'filters' | 'sameFilters'>(key: K) {
  pipelineCallbacks.emit(key, selectRow, formatLabel)
}
// @ts-expect-error an uncorrelated union key does not promise either payload alone
pipelineCallbacks.emit(mixedVariadicKey, selectRow, formatLabel)
// @ts-expect-error an explicitly narrowed full-call tuple cannot accept an additional argument
pipelineCallbacks.emit<undefined, never, 'filters', ['filters', SelectRow], ['filters', SelectRow]>('filters', selectRow, formatLabel)

// Different finite unary tuples can share a proper subset of their values.
declare const statusType: 'draft'|'published'
const sharedStatuses = new EventBus<{
  draft: readonly ['pending'|'ready'|'archived']
  published: ['ready'|'archived'|'failed']
}>()
declare const sharedStatus: 'ready'|'archived'
sharedStatuses.emit(statusType, 'ready')
sharedStatuses.emit(statusType, sharedStatus)
sharedStatuses.emit.bind(sharedStatuses)(statusType, sharedStatus)
declare const sharedStatusCall: ['draft'|'published', 'ready'|'archived']
sharedStatuses.emit(...sharedStatusCall)
// @ts-expect-error pending belongs only to drafts
sharedStatuses.emit(statusType, 'pending')
// @ts-expect-error failed belongs only to published
sharedStatuses.emit(...[statusType,'failed'] as const)
// @ts-expect-error the payload is still unary
sharedStatuses.emit(statusType, 'ready', 'archived')
const sharedNumbers = new EventBus<{ a:[1|2], b:[2|3], c:[3|4] }>()
declare const adjacentAB: 'a'|'b'
declare const adjacentBC: 'b'|'c'
declare const adjacentABC: 'a'|'b'|'c'
sharedNumbers.emit(adjacentAB, 2)
sharedNumbers.emit(adjacentBC, 3)
// @ts-expect-error 2 does not belong to c
sharedNumbers.emit(adjacentABC,2)
// @ts-expect-error 3 does not belong to a
sharedNumbers.emit(adjacentABC,3)

// A listener may safely ignore a trailing argument when every alternative
// supplies the required prefix, even when the alternatives have different arity.
interface AlternativeSubscriptionEvents {
  choice: readonly [id: number, label: string] | readonly [flag: boolean]
  secondary: readonly [id: number, label?: string]
}
const alternativeSubscriptions = new EventBus<AlternativeSubscriptionEvents>()
const sharedPrefixListener = (value: number | boolean) => { void value }
alternativeSubscriptions.on('choice', sharedPrefixListener)
alternativeSubscriptions.once('choice', sharedPrefixListener)
alternativeSubscriptions.off('choice', sharedPrefixListener)
declare const anyAlternative: 'choice' | 'secondary'
alternativeSubscriptions.on(anyAlternative, sharedPrefixListener)
alternativeSubscriptions.once(anyAlternative, (value: unknown) => { void value })
alternativeSubscriptions.off(anyAlternative, sharedPrefixListener)
const subscribeToAlternative = alternativeSubscriptions.on.bind(alternativeSubscriptions)
subscribeToAlternative(anyAlternative, sharedPrefixListener)
alternativeSubscriptions.once('choice', async (value: number | boolean) => { await Promise.resolve(value) })
// @ts-expect-error binding cannot narrow away the boolean branch
subscribeToAlternative('choice', (value: number) => {})
// @ts-expect-error a listener must also accept the boolean alternative
alternativeSubscriptions.on('choice', (value: number) => {})
// @ts-expect-error the shorter boolean alternative does not supply a label
alternativeSubscriptions.once('choice', (value: number | boolean, label: string) => {})
function requiredAlternativeReceiver(this: { value: number }, value: number | boolean) { void value }
// @ts-expect-error dispatch never supplies an object receiver
alternativeSubscriptions.on('choice', requiredAlternativeReceiver)
alternativeSubscriptions.off('choice', requiredAlternativeReceiver)
