// Synchronous, zero-dependency domain event bus for pluggable core feature modules.

export interface KernelDomainEvent {
  readonly type: string
  readonly sourceModuleId: string
  readonly timestampMs: number
  readonly payload?: Readonly<Record<string, unknown>>
}

export type KernelEventListener = (event: KernelDomainEvent) => void

export class KernelEventBus {
  private readonly listeners = new Map<string, KernelEventListener>()

  subscribe(listenerId: string, listener: KernelEventListener): void {
    this.listeners.set(listenerId, listener)
  }

  unsubscribe(listenerId: string): void {
    this.listeners.delete(listenerId)
  }

  emit(event: KernelDomainEvent): void {
    // Snapshot current listener list so hot-unregistering inside a handler is safe.
    const activeListeners = Array.from(this.listeners.values())
    for (const listener of activeListeners) {
      listener(event)
    }
  }

  clear(): void {
    this.listeners.clear()
  }
}
