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

type NamedKeys<T> = keyof { [K in keyof T as string extends K ? never : K]: T[K] } & keyof T & string

export declare class EventBus<
  Events extends { [K in keyof Events]: readonly unknown[] } = Record<string, unknown[]>,
> {
  constructor(options?: { debug?: boolean })

  on<K extends keyof Events & string>(event: K, handler: (...args: Events[K]) => void): () => void
  off<K extends keyof Events & string>(event: K, handler: (...args: Events[K]) => void): void
  once<K extends keyof Events & string>(event: K, handler: (...args: Events[K]) => void): () => void
  emit(
    ...args: [NamedKeys<Events>] extends [never]
      ? EventCall<Events>
      : EventCall<Pick<Events, NamedKeys<Events>>>
  ): void
  emit<K extends keyof Events & string, Args extends [K, ...Events[K]]>(
    ...args: [NamedKeys<Events>] extends [never]
      ? EventCall<Events>
      : string extends keyof Events
        ? [event: K, ...args: Events[K]] & Args & CheckedCall<Events, Args>
        : EventCall<Events>
  ): void
  clear(event?: keyof Events & string): void
  has(event: keyof Events & string): boolean
}
