export type EventMap = Record<string, unknown[]>

type EventCall<Events extends { [K in keyof Events]: readonly unknown[] }> = {
  [K in keyof Events & string]: [event: K, ...args: Events[K]]
}[keyof Events & string]

// Mapping the entire key space of an open event map erases named tuples.
// Check spread unions as a whole. For an unresolved event name, infer the
// arguments accepted by every possible key at the call site.
type CheckedCall<
  Events extends { [K in keyof Events]: readonly unknown[] },
  Args extends { 0: keyof Events & string },
  Allowed = {
    [K in Args[0]]: [event: K, ...args: CallArgs<Events[K]>]
  }[Args[0]],
> =
  [Args] extends [Allowed] ? unknown : {
    [K in Args[0]]: (...args: [Args[0], ...CallArgs<Events[K]>]) => void
  }[Args[0]] extends (...args: infer Common) => void ? Common : never

// An index signature (including a template like plugin:${string}) accepts
// an empty object, whereas a single named property is required.
type NamedKeys<T> = keyof { [K in keyof T as {} extends Record<K, unknown> ? never : K]: T[K] } & keyof T & string

// A named key or template may specialize another template. Test each key
// against the remaining (broader or unrelated) signatures independently.
type SpecializedKeys<Key, All = Key> = Key extends unknown
  ? Key extends Exclude<All, Key> ? Key : never
  : never

// Strip the catch-all string index first so nested patterns remain visible.
type PatternKeys<T> = keyof { [K in keyof T as string extends K ? never : K]: T[K] } & keyof T & string

// Joining whole templates misses restricted slots such as row:${number}
// and ${string}:1. Try the fixed prefix with suffixes of the other key,
// keeping only witnesses accepted by both original templates.
type Prefix<S extends string, Out extends string = ''> = S extends `${infer Head}${infer Tail}`
  ? {} extends Record<Head, unknown> ? Out : Prefix<Tail, `${Out}${Head}`>
  : Out
type Suffixes<S extends string, Out extends string = never> = S extends `${infer _}${infer Tail}`
  ? string extends Tail ? Out : Suffixes<Tail, Out | Tail>
  : Out
// A fixed suffix can constrain a later slot as well as the first one.
type SlotPrefixes<S extends string, Out extends string = '', Slots extends string = never> =
  S extends `${infer Head}${infer Tail}`
    ? SlotPrefixes<Tail, `${Out}${Head}`, {} extends Record<Head, unknown> ? Slots | Out : Slots>
    : Slots

type Witness<P extends string, K extends string> =
  | `${P}${K}`
  | `${Prefix<P>}${Suffixes<K>}`
  // A restricted slot may also sit between two literals, as in row:${number}:done.
  | `${Prefix<P>}${Prefix<Suffixes<K>>}${Suffixes<P>}`

// Avoid expanding candidate strings for unrelated namespaces.
type CompatiblePrefixes<P extends string, K extends string> =
  P extends `${Prefix<K>}${string}` ? true : K extends `${Prefix<P>}${string}` ? true : false

// A crossing may contain a fixed segment from the other pattern between
// two later fixed segments of the first pattern.
type LaterWitness<P extends string, K extends string> =
  | `${Exclude<SlotPrefixes<P>, Prefix<P>>}${Suffixes<K>}`
  | `${Exclude<SlotPrefixes<P>, Prefix<P>>}${Prefix<Suffixes<K>>}${Suffixes<P>}`

// A pair of patterns may constrain alternating slots on both sides. Match
// a placeholder to the other pattern up to its next literal anchor, rather
// than treating every fixed value as a single character. No branch search:
// only a constructed witness accepted by both patterns counts.
type SlotMatch<Slot extends string, Tail extends string, Other extends string, Fallback = never> =
  Tail extends ''
    ? Other extends Slot ? ['', '', Other] : Fallback
    : Tail extends `${infer Anchor}${infer Rest}`
      ? {} extends Record<Anchor, unknown> ? Fallback
        : Other extends `${infer Value}${Anchor}${infer Remaining}`
          ? Value extends Slot ? [Rest, Remaining, `${Value}${Anchor}`] : Fallback
          : Fallback
      : Fallback

type SwapMatch<T> = T extends [infer P, infer K, infer Value] ? [K, P, Value] : never

type AlignedStep<P extends string, K extends string> =
  P extends `${infer A}${infer RestP}`
    ? K extends `${infer B}${infer RestK}`
      ? [A] extends [B]
        ? [B] extends [A] ? [RestP, RestK, A]
          : SwapMatch<SlotMatch<B, RestK, P, [RestK, RestP, A]>>
        : [B] extends [A] ? SlotMatch<A, RestP, K, [RestP, RestK, B]>
          : {} extends Record<A, unknown> ? SlotMatch<A, RestP, K>
          : {} extends Record<B, unknown> ? SwapMatch<SlotMatch<B, RestK, P>>
          : never
      : never
    : never

type AlignedWitness<
  P extends string, K extends string, Out extends string = '', Steps extends unknown[] = [],
> = P extends ''
  ? K extends '' ? Out : never
  : Steps['length'] extends 64 ? never
  : AlignedStep<P, K> extends infer Next
    ? Next extends [infer RestP extends string, infer RestK extends string, infer Value extends string]
      ? AlignedWitness<RestP, RestK, `${Out}${Value}`, [...Steps, unknown]>
      : never
    : never

type Crossings<P, K = P, LaterOnly extends boolean = false> = P extends string
  ? K extends string
    ? P extends K ? never
      : K extends P ? never
      : CompatiblePrefixes<P, K> extends false ? never
      : [Extract<Witness<P, K> | Witness<K, P>, P & K>] extends [never]
        ? [Extract<LaterWitness<P, K> | LaterWitness<K, P>, P & K>] extends [never]
          ? [Extract<AlignedWitness<P, K>, P & K>] extends [never] ? never : K
          : K
        : LaterOnly extends true ? never : K
    : never
  : never
type CheckedPatterns<T> = SpecializedKeys<PatternKeys<T>> | Crossings<Exclude<PatternKeys<T>, NamedKeys<T>>>
type LaterCrossings<T, Keys = Exclude<PatternKeys<T>, NamedKeys<T>>> = Crossings<Keys, Keys, true>

// A template can itself specialize a broader string index.
type OverlappingKeys<T> = string extends keyof T
  ? PatternKeys<T>
  : Extract<NamedKeys<T>, Exclude<keyof T & string, NamedKeys<T>>> | CheckedPatterns<T>

// Spreading an intersection of matching index signatures can widen a
// fixed tuple to an array. Also check the original (unspread) payload.
type CommonPayload<Events, K extends keyof Events> = {
  [P in K]: (payload: Events[P]) => void
}[K] extends (payload: infer Common) => void ? Common : never

// Spreading a tuple intersected with an index signature can erase its
// arity. Recover each finite length separately. A variadic tuple with
// a required prefix stays on the checked call path below.
type FixedArgs<T extends readonly unknown[], N = T['length'], Args extends unknown[] = []> =
  N extends number
    ? number extends N
      ? never
      : Args['length'] extends N ? Args : FixedArgs<T, N, [...Args, T[Args['length']]]>
    : never

type EventArgs<Events, K extends keyof Events> = Events[K] extends infer T
  ? T extends readonly unknown[]
    ? [...T] extends T ? T : FixedArgs<T>
    : never
  : never

// Only finite tuple intersections need rebuilding. Preserve variadic
// payloads and distribute over unions before reading the tuple positions.
type CallArgs<T extends readonly unknown[]> = T extends unknown
  ? number extends T['length'] ? T : [...T] extends T ? T : FixedArgs<T>
  : never

// Route these maps through the correlated call checks. Unmodified tuples
// still take the simple EventCall path used by generic forwarders.
type WidenedKeys<Events extends { [K in keyof Events]: readonly unknown[] }> = {
  [K in keyof Events & string]: [...Events[K]] extends Events[K] ? never : K
}[keyof Events & string]

// Group compatible names so a generic key can use a fixed payload
// accepted by every member of its constraint.
type NamedCalls<
  Events extends { [K in keyof Events]: readonly unknown[] },
  Keys extends keyof Events = NamedKeys<Events>,
> = {
  [P in Keys]: [event: { [Q in Keys]: Events[P] extends Events[Q] ? Q : never }[Keys], ...args: CallArgs<Events[P]>]
}[Keys]

// On the finite, non-overlapping path, group by distinct payload instead
// of repeating the same key comparison for every event with that payload.
type UnaryAlternatives<Payload> = Payload extends readonly [infer Value]
  ? Value extends string | number | boolean | bigint | symbol | null | undefined ? [Value] : never
  : never
type FiniteNamedCalls<Events, Keys extends keyof Events = NamedKeys<Events>, Payload = Events[Keys] | UnaryAlternatives<Events[Keys]>> =
  Payload extends readonly unknown[]
    ? [event: { [Q in Keys]: Payload extends Events[Q] ? Q : never }[Keys], ...args: CallArgs<Payload>]
    : never

type FiniteCalls<Events extends { [K in keyof Events]: readonly unknown[] }> = EventCall<Events> | FiniteNamedCalls<Events>

// Keep the full inferred tuple constrained by the existing correlated call
// union. These optional positional hints provide contextual types without
// requiring a generic forwarder to match an unresolved variadic tuple.
type TupleIndices<T extends readonly unknown[]> = T extends unknown ? Extract<keyof T, `${number}`> : never
type NextIndex<N extends number, A extends unknown[] = []> = A['length'] extends N
  ? [...A, unknown]['length'] : NextIndex<N, [...A, unknown]>
type ContextHints<Events extends { [K in keyof Events]: readonly unknown[] }, K extends keyof Events & string> =
  { 0: K } & {
    [P in TupleIndices<Events[keyof Events & string]> as P extends `${infer N extends number}` ? NextIndex<N> : never]?:
      Events[K][P extends `${infer N extends number}` ? N : never]
  }

// When a template accepts arbitrary arguments and a crossing requires a
// tuple, that tuple is also safe for generic keys from the wider template.
type SharedArgs<
  Events,
  Matches extends keyof Events,
  Payload extends readonly unknown[] | undefined,
  Common = CommonPayload<Events, Matches>,
> = [Payload] extends [undefined]
  ? { [Q in Matches]: [Events[Q]] extends [Common] ? EventArgs<Events, Q> : never }[Matches]
  : [Payload] extends [Common] ? Exclude<Payload, undefined> : never

// A template with a named override cannot promise the same payload
// for every key. Crossings must also accept the template's arguments.
type PatternCalls<
  Events,
  Payload extends readonly unknown[] | undefined = undefined,
  Keys extends keyof Events = Exclude<PatternKeys<Events>, NamedKeys<Events>>,
  P extends Keys = Keys,
> = P extends unknown
  ? [Extract<NamedKeys<Events>, P>] extends [never]
    ? [event: P, ...args: SharedArgs<Events, Extract<Keys, P> | Crossings<P, Keys>, Payload>]
    : never
  : never

// Keep each branch of a spread union paired with its own literal key.
type LiteralCalls<Events, K extends keyof Events> = K extends string
  ? {} extends Record<K, unknown> ? never : [event: K, ...args: EventArgs<Events, K>]
  : never

type CheckPayload<Events, Args, Keys extends keyof Events = PatternKeys<Events>> =
  Args extends [infer K extends keyof Events, ...infer Values]
    ? Values extends CommonPayload<Events, K | Crossings<Extract<Keys, K>, Keys>> ? Args : never
    : Args

// Older declarations accepted explicit payload or key/payload type
// arguments for generic wrappers. Do not infer this form for ordinary calls.
type Explicit<T> = [T][T extends unknown ? 0 : never]
// Explicit broad keys must obey matching named overrides and crossing
// patterns just like inferred calls. Keep named keys separate: unioning
// a literal with its broader template would erase the named constraint.
type ExplicitPayload<Events, K extends keyof Events> =
  [OverlappingKeys<Events>] extends [never] ? Events[K] :
  {} extends Record<K, unknown>
    ? Events[K] & CommonPayload<Events, Extract<NamedKeys<Events>, K>> &
      CommonPayload<Events, Extract<PatternKeys<Events>, K> |
        Crossings<Extract<PatternKeys<Events>, K>, PatternKeys<Events>>>
    : Events[K]

type ExplicitCall<Events, Spec, Values extends readonly unknown[]> =
  Spec extends readonly unknown[] ? PatternCalls<Events, Spec>
  : Spec extends keyof Events & string
    ? (Values extends ExplicitPayload<Events, Spec> ? [event: Spec, ...args: CallArgs<Values>] : never)
      | (Values extends [Spec, ...infer V] ? V extends ExplicitPayload<Events, Spec> ? Values : never : never)
    : never

// When TypeScript widens a spread tuple intersection to an array, it has
// no fixed index 0. An empty call has no index 0 either, but its indexOf
// takes never. Probe that parameter without imposing a minimum element
// type on narrower spreads. The array itself still checks every element.
type ExplicitSpread<T extends readonly unknown[]> = T extends unknown
  ? number extends T['length'] ? never : [...T] extends T ? never
    : [...T] & { 0?: never; indexOf: (value: any) => number }
  : never

// NoInfer keeps the payload separate from the key during tuple expansion.
// Keep the original generic forwarding forms for all other calls.
type ExplicitArgs<
  Events, Spec, Values extends readonly unknown[],
  Spread extends readonly unknown[] = ExplicitSpread<Values>,
  Fallback = Explicit<ExplicitCall<Events, Spec, Values>>,
> = [Spread] extends [never] ? Fallback
  : Spec extends keyof Events & string
    ? [Values] extends [ExplicitPayload<Events, Spec>]
      ? [event: Explicit<Spec>, ...args: NoInfer<CallArgs<Values> | Spread>]
      : Fallback
    : Fallback

// Handlers receive a fresh argument list, even for readonly tuple unions.
// Keep the original payload when spreading an intersection loses its arity.
// Independently declared optional tuples can remain distinct union members.
// Collapse only mutually assignable argument lists; a genuinely different
// payload union must keep every alternative for subscriber variance.
type LastArgs<T> = (T extends unknown ? (candidate: () => T) => void : never) extends
  (candidate: infer Candidate) => void ? Candidate extends () => infer Last ? Last : never : never
type EquivalentArgs<T extends readonly unknown[], Last = LastArgs<T>> =
  [T] extends [Last] ? Last extends readonly unknown[] ? [Last] extends [T] ? Last : T : T : T
type HandlerArgs<T extends readonly unknown[]> = [...T] extends T ? EquivalentArgs<[...T]> : T

// A callback may ignore arguments. For alternatives with different arity,
// TypeScript's rest-union assignability sometimes rejects a callback even
// though it satisfies each alternative independently. Keep the contextual
// signature and also accept the intersection of the concrete signatures.
type BranchHandler<T extends readonly unknown[], Detached extends boolean> =
  (T extends unknown ? (candidate: Detached extends true
    ? (this: undefined, ...args: T) => void
    : (...args: T) => void) => void : never) extends (candidate: infer H) => void ? H : never
// Avoid a second contextual signature for singular or normalized payloads.
type IsUnion<T, Whole = T> = T extends unknown ? [Whole] extends [T] ? false : true : never
type SubscriptionHandler<T extends readonly unknown[], Detached extends boolean, Args extends readonly unknown[] = HandlerArgs<T>> =
  (Detached extends true ? (this: undefined, ...args: Args) => void : (...args: Args) => void)
  | (true extends IsUnion<Args> ? BranchHandler<Args, Detached> : never)

// A rest position has no fixed tuple index for ContextHints. Use the
// selected event's tuple directly only if every such call already fits the
// existing correlated call constraint; mixed keys and narrowed calls keep it.
type FiniteEmitArgs<
  Events extends { [P in keyof Events]: readonly unknown[] },
  K extends keyof Events & string,
  Allowed extends readonly unknown[],
  Fallback = Allowed & ContextHints<Events, K>,
> = number extends Events[K]['length']
  ? [K, ...Events[K]] extends Allowed ? [event: K, ...Events[K]] : Fallback
  : Fallback

export declare class EventBus<
  Events extends { [K in keyof Events]: readonly unknown[] } = Record<string, unknown[]>,
> {
  constructor(options?: { debug?: boolean })

  on<K extends keyof Events & string>(event: K, handler: SubscriptionHandler<Events[K], true>): () => void
  off<K extends keyof Events & string>(event: K, handler: SubscriptionHandler<Events[K], false>): void
  once<K extends keyof Events & string>(event: K, handler: SubscriptionHandler<Events[K], true>): () => void
  // One signature preserves inference when bind or assignment supplies a
  // concrete consumer. Overloads can erase the key and accept a wider tuple.
  emit<
    Spec extends (keyof Events & string) | readonly unknown[] | undefined = undefined,
    Values extends readonly unknown[] = never,
    K extends keyof Events & string = keyof Events & string,
    Args extends [K, ...Events[K]] = [K, ...Events[K]],
    FiniteArgs extends FiniteCalls<Events> = FiniteCalls<Events>,
  >(
    ...args: [Spec] extends [undefined]
      ? [OverlappingKeys<Events> | WidenedKeys<Events>] extends [never]
        ? [Exclude<keyof Events & string, NamedKeys<Events>>] extends [never]
          ? FiniteEmitArgs<Events, K, FiniteArgs>
          : FiniteCalls<Events>
        : ([event: K, ...args: Events[K]] & Args & CheckedCall<Events, Args>
            & ([CheckedPatterns<Events>] extends [never] ? unknown : CheckPayload<Events, Args>))
          // A generic forwarder carries the entire payload correlated with K.
          | (Args & ([K, ...Events[K]] extends Args ? [event: K, ...args: Events[K]] : never)
            & ([LaterCrossings<Events>] extends [never] ? unknown : CheckPayload<Events, Args>))
          | NamedCalls<Events>
          | ([CheckedPatterns<Events>] extends [never] ? never : LiteralCalls<Events, K>)
          | PatternCalls<Events>
      : ExplicitArgs<Events, Spec, Values>
  ): void
  clear(event?: keyof Events & string): void
  has(event: keyof Events & string): boolean
}
