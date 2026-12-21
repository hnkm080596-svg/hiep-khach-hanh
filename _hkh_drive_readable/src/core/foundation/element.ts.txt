// Five-element (Wu Xing) domain primitives and generating/overcoming relations.

export const ELEMENTS = ['metal', 'wood', 'water', 'fire', 'earth'] as const

export type ElementType = (typeof ELEMENTS)[number]

export type WuxingRelation = 'sinh' | 'khac' | 'neutral'

// Generating cycle (Tuong Sinh): Wood -> Fire -> Earth -> Metal -> Water -> Wood.
export const WUXING_GENERATING: Readonly<Record<ElementType, ElementType>> = {
  wood: 'fire',
  fire: 'earth',
  earth: 'metal',
  metal: 'water',
  water: 'wood',
}

// Overcoming cycle (Tuong Khac): Wood -> Earth -> Water -> Fire -> Metal -> Wood.
export const WUXING_OVERCOMING: Readonly<Record<ElementType, ElementType>> = {
  wood: 'earth',
  earth: 'water',
  water: 'fire',
  fire: 'metal',
  metal: 'wood',
}

export function getWuxingRelation(source: ElementType, target: ElementType): WuxingRelation {
  if (WUXING_GENERATING[source] === target) {
    return 'sinh'
  }
  if (WUXING_OVERCOMING[source] === target) {
    return 'khac'
  }
  return 'neutral'
}
