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

// A template can itself specialize a broader string index.
type OverlappingKeys<T> = string extends keyof T
  ? keyof { [K in keyof T as string extends K ? never : K]: T[K] } & keyof T & string
  : Extract<NamedKeys<T>, Exclude<keyof T & string, NamedKeys<T>>> | SpecializedKeys<keyof T & string>

// Spreading an intersection of matching index signatures can widen a
// fixed tuple to an array. Also check the original (unspread) payload.
type CheckPayload<Events, Args> = Args extends [infer K extends keyof Events, ...infer Values]
  ? Values extends Events[K] ? Args : never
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
    ...args: [SpecializedKeys<keyof Events & string>] extends [never]
      ? never
      : Events[K] & Payload & ([K, ...Payload] extends EventCall<Pick<Events, K>> ? unknown : never)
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
        & ([SpecializedKeys<keyof Events & string>] extends [never] ? unknown : CheckPayload<Events, Args>)
  ): void
  clear(event?: keyof Events & string): void
  has(event: keyof Events & string): boolean
}
