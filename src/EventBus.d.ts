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
  Allowed = EventCall<Pick<Events, Args[0]>>,
> =
  [Args] extends [Allowed] ? unknown : {
    [K in Args[0]]: (...args: [Args[0], ...Events[K]]) => void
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

// A prefix and suffix can match one key without either extending the other.
// Joining them witnesses the overlap while leaving disjoint prefixes alone.
type Crossings<P, K = P> = P extends string
  ? K extends string
    ? P extends K ? never
      : K extends P ? never
      : [Extract<`${P}${K}` | `${K}${P}`, P & K>] extends [never] ? never : K
    : never
  : never
type CheckedPatterns<T> = SpecializedKeys<PatternKeys<T>> | Crossings<Exclude<PatternKeys<T>, NamedKeys<T>>>

// A template can itself specialize a broader string index.
type OverlappingKeys<T> = string extends keyof T
  ? PatternKeys<T>
  : Extract<NamedKeys<T>, Exclude<keyof T & string, NamedKeys<T>>> | CheckedPatterns<T>

// Spreading an intersection of matching index signatures can widen a
// fixed tuple to an array. Also check the original (unspread) payload.
type CommonPayload<Events, K extends keyof Events> = {
  [P in K]: (payload: Events[P]) => void
}[K] extends (payload: infer Common) => void ? Common : never

// A generic key constrained by a template can pass a fixed payload
// accepted by the whole template, unless a named override takes priority.
type MatchingNames<Events, Payload, Keys extends keyof Events = CheckedPatterns<Events>> = {
  [P in Keys]: [Extract<NamedKeys<Events>, P>] extends [never]
    ? [Payload] extends [CommonPayload<Events, Extract<Keys, P> | Crossings<P, Keys>>] ? P : never
    : never
}[Keys]

// A generic forwarder carries a correlated key and payload. Validate
// that pair before spreading the arguments can lose tuple length.
type Forwarded<Events, K extends keyof Events, Payload> =
  [K, Payload] extends { [P in K]: [P, Events[P]] }[K] ? Payload : never

type CheckPayload<Events, Args> = Args extends [infer K extends keyof Events, ...infer Values]
  ? Values extends CommonPayload<Events, K> ? Args : never
  : Args

// Assignment and bind can instantiate a generic rest parameter as any.
// Keep the full event signature in that case, and infer spread tuples otherwise.
type IsAny<T> = 0 extends (1 & T) ? true : false

export declare class EventBus<
  Events extends { [K in keyof Events]: readonly unknown[] } = Record<string, unknown[]>,
> {
  constructor(options?: { debug?: boolean })

  on<K extends keyof Events & string>(event: K, handler: (...args: Events[K]) => void): () => void
  off<K extends keyof Events & string>(event: K, handler: (...args: Events[K]) => void): void
  once<K extends keyof Events & string>(event: K, handler: (...args: Events[K]) => void): () => void
  // Keep the payload intact for generic forwarding across nested patterns.
  emit<K extends keyof Events & string, Payload extends Events[K]>(
    event: K,
    ...args: [CheckedPatterns<Events>] extends [never]
      ? never
      : Events[K] & (CommonPayload<Events, K> | Forwarded<Events, K, Payload>)
  ): void
  emit<Payload extends readonly unknown[]>(
    event: MatchingNames<Events, Payload>,
    ...args: Payload
  ): void
  emit(
    ...args: [OverlappingKeys<Events>] extends [never]
      ? EventCall<Events>
      : EventCall<Pick<Events, NamedKeys<Events>>>
  ): void
  emit<K extends keyof Events & string, Args extends [K, ...Events[K]]>(
    ...args: [OverlappingKeys<Events>] extends [never]
      ? EventCall<Events>
      : [event: K, ...args: Events[K]]
        & (IsAny<Args> extends true ? EventCall<Events> : Args)
        & CheckedCall<Events, Args>
        & ([CheckedPatterns<Events>] extends [never] ? unknown : CheckPayload<Events, Args>)
  ): void
  clear(event?: keyof Events & string): void
  has(event: keyof Events & string): boolean
}
