// Test-only setup for preexisting sect membership scenarios. New-character entry
// is covered independently through the quest journey; legacy tests exercise re-entry.
import type { SessionCoordinator } from './SessionCoordinator'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'

export function enrollReturningSectMemberForTest(session: SessionCoordinator, sectId: string, branch?: string, starterKit?: string) {
  const slices = session.getDetachedSlices()
  const registry = createDefaultMartialSectRegistry()
  const mod = registry.get(sectId)
  if (mod?.sectQuests?.some((q) => q.pillar === 'entry') && slices.wuxiaContent) {
    const now = session.timeAuthority.now()
    for (const q of mod.sectQuests.filter((q) => q.pillar === 'entry')) {
      slices.wuxiaContent.questReceipts[q.questId] = { claimedAtMs: now }
    }
    const restored = session.restoreAndSettle({ version: 3, savedAtMs: now, slices }, now)
    if (!restored.restored) throw new Error('Could not restore fixture with completed entry quests')
  }
  return session.enrollSect(sectId, branch, starterKit)
}
