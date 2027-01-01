function logSafely(method, ...args) {
  try {
    const result = console[method](...args)
    if (result && (typeof result === 'object' || typeof result === 'function')) {
      Promise.resolve(result).catch(() => {})
    }
  } catch {
    // Host logging cannot interrupt dispatch or reject a listener's error handler.
  }
}

export class EventBus {
  /**
   * @type {Map<string, {
   *   ordered: Map<Function | symbol, { handler: Function, once: boolean, fired: boolean }>,
   *   onceKeys?: Map<Function, Set<symbol>>
   * }>}
   */
  #listeners = new Map()

  /** @type {boolean} */
  #debug

  /**
   * @param {object} [options]
   * @param {boolean} [options.debug=false]
   */
  constructor({ debug = false } = {}) {
    if (typeof debug !== 'boolean') throw new TypeError('debug must be a boolean')
    this.#debug = debug
  }

  /** @returns {() => void} */
  on(event, handler) {
    this.#assertEventName(event)
    this.#assertHandler(handler)
    return this.#subscribe(event, handler, handler, false)
  }

  off(event, handler) {
    this.#assertEventName(event)
    this.#assertHandler(handler)
    const listeners = this.#listeners.get(event)
    if (!listeners) return

    const regular = listeners.ordered.get(handler)
    if (regular) this.#remove(event, handler, regular)
    const keys = listeners.onceKeys?.get(handler)
    if (!keys) return
    for (const key of keys) this.#remove(event, key, listeners.ordered.get(key))
  }

  /** @returns {() => void} */
  once(event, handler) {
    this.#assertEventName(event)
    this.#assertHandler(handler)
    return this.#subscribe(event, Symbol(), handler, true)
  }

  emit(event, ...args) {
    this.#assertEventName(event)
    if (this.#debug) logSafely('log', `[EventBus] emit: ${event}`, ...args)

    const listeners = this.#listeners.get(event)
    if (!listeners) return

    for (const [key, subscription] of [...listeners.ordered]) {
      if (subscription.once) {
        if (subscription.fired) continue
        subscription.fired = true
        this.#remove(event, key, subscription)
      }

      try {
        // Copy to a local so callbacks have the same undefined receiver as before.
        const handler = subscription.handler
        const result = handler(...args)
        const then = (typeof result === 'object' || typeof result === 'function') ? result?.then : undefined
        if (typeof then === 'function') {
          Promise.resolve({
            then(resolve, reject) {
              Reflect.apply(then, result, [resolve, reject])
            },
          }).catch(error => {
            this.#reportError(event, error, true)
          })
        }
      } catch (error) {
        this.#reportError(event, error, false)
      }
    }
  }

  clear(event) {
    if (event !== undefined) {
      this.#assertEventName(event)
      this.#listeners.delete(event)
    } else {
      this.#listeners.clear()
    }
  }

  has(event) {
    this.#assertEventName(event)
    return this.#listeners.has(event)
  }

  #subscribe(event, key, handler, once) {
    let listeners = this.#listeners.get(event)
    if (!listeners) {
      listeners = { ordered: new Map() }
      this.#listeners.set(event, listeners)
    }

    // Repeated on(event, sameHandler) shares one registration. once() is independent.
    let subscription = listeners.ordered.get(key)
    if (!subscription) {
      subscription = { handler, once, fired: false }
      listeners.ordered.set(key, subscription)
      // Preserve emit order while keeping off proportional to this handler's registrations.
      if (once) {
        const index = listeners.onceKeys ??= new Map()
        if (!index.has(handler)) index.set(handler, new Set())
        index.get(handler).add(key)
      }
    }

    // Only the captured registration may be removed by this disposer.
    return () => this.#remove(event, key, subscription)
  }

  #remove(event, key, subscription) {
    const listeners = this.#listeners.get(event)
    if (!listeners || listeners.ordered.get(key) !== subscription) return

    listeners.ordered.delete(key)
    if (subscription.once) {
      const keys = listeners.onceKeys.get(subscription.handler)
      keys.delete(key)
      if (keys.size === 0) listeners.onceKeys.delete(subscription.handler)
    }
    if (listeners.ordered.size === 0) this.#listeners.delete(event)
  }

  #reportError(event, error, async) {
    const kind = async ? 'async handler' : 'handler'
    logSafely('error', `[EventBus] Error in ${kind} for "${event}":`, error)
  }

  #assertEventName(event) {
    if (typeof event !== 'string' || event.length === 0) {
      throw new TypeError('Event name must be a non-empty string')
    }
  }

  #assertHandler(handler) {
    if (typeof handler !== 'function') {
      throw new TypeError(`Handler must be a function, got ${typeof handler}`)
    }
  }
}
