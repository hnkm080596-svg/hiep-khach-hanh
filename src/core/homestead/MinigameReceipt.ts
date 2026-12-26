// One terminal result per engine round. The public outcome is only an identity key.
// Repeated reads, payload edits and cloned JSON cannot generate another grant.
export function createResultBook<T extends object>() {
  const issued = new WeakMap<object, T>()
  const pending = new WeakMap<object, T>()
  return {
    finish(round: object, outcome: T | null): T | null {
      if (!outcome) return null
      const known = issued.get(round)
      if (known) return known
      const receipt = Object.freeze(outcome)
      issued.set(round, receipt)
      pending.set(receipt, structuredClone(outcome))
      return receipt
    },
    consume(value: unknown): T | undefined {
      if (!value || typeof value !== 'object') return
      const result = pending.get(value)
      pending.delete(value)
      return result
    },
  }
}
