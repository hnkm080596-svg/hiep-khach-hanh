import type { SectQuestDef, SectQuestStepDef } from './SectQuestContracts'

// Unversioned accepted quests keep their original objectives, choices and counters.
export function routeForProgress(def: SectQuestDef, active?: { readonly sectRouteVersion?: 2 }): SectQuestDef {
  if (!active || active.sectRouteVersion === 2 || !def.priorRoute) return def
  return { ...def, ...def.priorRoute }
}

export function reviseRoute(def: SectQuestDef, change: (steps: readonly SectQuestStepDef[]) => readonly SectQuestStepDef[]): SectQuestDef {
  return {
    ...def, priorRoute: { steps: def.steps, summaryKey: def.summaryKey },
    steps: change(def.steps), summaryKey: def.summaryKey + 'Journey',
  }
}

export function doctrineTrial(step: SectQuestStepDef, key: string): SectQuestStepDef {
  const base = 'sectQuestJournal.trials.' + key
  return {
    ...step, validationOnly: true, titleKey: base + '.title', descriptionKey: base + '.desc',
    choices: [
      { choiceId: key + '_force', labelKey: base + '.force', responseKey: base + '.retry', wrongDoctrineRetryNodeId: key + '_retry' },
      { choiceId: key + '_resolve', labelKey: base + '.resolve', responseKey: base + '.answer' },
    ],
  }
}
