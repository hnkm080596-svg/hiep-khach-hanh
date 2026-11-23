import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  computeDomainHashes,
  createEmptySceneDocument,
  createVisualBackdrop,
  mergeSceneDocument,
  sha256Hex,
  splitSceneDocument,
  stableStringify,
  toEditableSceneDocument,
  freezeEditableSceneDocument,
} from '../src/domain/sceneDocument'
import {
  validateBundleSchema,
  validateSceneDocumentSchema,
} from '../src/domain/schema'
import { compileScene } from '../src/compiler/compile'
import {
  createSyntheticAnnexDocument,
  createSyntheticSpikeDocument,
} from '../fixtures/syntheticSpike'

function nodeSha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

describe('domain: synchronous FIPS SHA-256 & Ajv schema validation', () => {
  it('sha256Hex matches node:crypto on ASCII, empty, multi-block, and Vietnamese UTF-8 inputs', () => {
    const samples = [
      '',
      'abc',
      'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq',
      'Huyen Kim Son Thuy - Thon Vo Danh khong dung layout cu - \u0110\u1ed3ng \u00fd',
      'x'.repeat(2048),
      stableStringify(createSyntheticSpikeDocument()),
    ]
    for (const sample of samples) {
      expect(sha256Hex(sample)).toBe(nodeSha256(sample))
    }
  })

  it('validates canonical synthetic fixtures and blank documents with Ajv', () => {
    for (const doc of [
      createSyntheticSpikeDocument(),
      createSyntheticAnnexDocument(),
      createEmptySceneDocument('blank_test'),
    ]) {
      const check = validateSceneDocumentSchema(doc)
      expect(check.ok).toBe(true)
    }
  })

  it('rejects malformed documents and Amendment S-07 art-source hash mismatches', () => {
    expect(validateSceneDocumentSchema(null).ok).toBe(false)
    expect(validateSceneDocumentSchema({ sceneId: 'bad' }).ok).toBe(false)

    const mismatch = toEditableSceneDocument(createSyntheticSpikeDocument())
    mismatch.artSourceHashes.visualBackdrop = '0'.repeat(64)
    const check = validateSceneDocumentSchema(freezeEditableSceneDocument(mismatch))
    expect(check.ok).toBe(false)
    if (!check.ok) {
      expect(check.errors.some((e) => e.includes('artSourceHashes.visualBackdrop'))).toBe(true)
    }

    const missingBackdrop = toEditableSceneDocument(createSyntheticSpikeDocument())
    delete missingBackdrop.visualBackdrop
    missingBackdrop.artSourceHashes.visualBackdrop = '0'.repeat(64)
    const missingCheck = validateSceneDocumentSchema(freezeEditableSceneDocument(missingBackdrop))
    expect(missingCheck.ok).toBe(false)

    const emptyHash = toEditableSceneDocument(createSyntheticSpikeDocument())
    emptyHash.artSourceHashes.visualBackdrop = ''
    expect(validateSceneDocumentSchema(freezeEditableSceneDocument(emptyHash)).ok).toBe(false)
  })

  it('splitSceneDocument <-> mergeSceneDocument roundtrips cleanly and preserves walkHash', () => {
    const original = createSyntheticSpikeDocument()
    const { sceneMeta, navigation } = splitSceneDocument(original)
    const restored = mergeSceneDocument(sceneMeta, navigation)
    expect(restored).toEqual(original)
    expect(computeDomainHashes(restored)).toEqual(computeDomainHashes(original))

    expect(() =>
      mergeSceneDocument(sceneMeta, { ...navigation, sceneId: 'other_scene' }),
    ).toThrow(/mismatch/i)
  })

  it('swapping visualBackdrop alters art hash without changing walk or projection hashes', () => {
    const base = createSyntheticSpikeDocument()
    const editable = toEditableSceneDocument(base)
    const roadBackdrop = createVisualBackdrop('fakeRoadOverlay', 'Fake road layer')
    editable.visualBackdrop = { ...roadBackdrop }
    editable.artSourceHashes.visualBackdrop = roadBackdrop.artSha256
    const swapped = freezeEditableSceneDocument(editable)

    const baseHashes = computeDomainHashes(base)
    const swappedHashes = computeDomainHashes(swapped)
    expect(swappedHashes.art).not.toBe(baseHashes.art)
    expect(swappedHashes.walk).toBe(baseHashes.walk)
    expect(swappedHashes.projection).toBe(baseHashes.projection)
  })

  it('validates compiled bundle output against strict nested bundleSchema and rejects NaN/Infinity', () => {
    const compiled = compileScene(createSyntheticSpikeDocument())
    expect(compiled.bundle).not.toBeNull()
    const check = validateBundleSchema(compiled.bundle)
    expect(check.ok).toBe(true)

    const badDoc = toEditableSceneDocument(createSyntheticSpikeDocument())
    badDoc.spawns[0]!.point = { x: Number.NaN, y: 400 }
    expect(validateSceneDocumentSchema(freezeEditableSceneDocument(badDoc)).ok).toBe(false)

    const badBundle = structuredClone(compiled.bundle!) as unknown as {
      worldGeometry: { actorProfiles: unknown[] }
    }
    badBundle.worldGeometry.actorProfiles = [{ id: 'bad' }]
    expect(validateBundleSchema(badBundle).ok).toBe(false)

    const infBundle = structuredClone(compiled.bundle!) as unknown as {
      spawns: { projected: { x: number; y: number } }[]
    }
    infBundle.spawns[0]!.projected.x = Number.POSITIVE_INFINITY
    expect(validateBundleSchema(infBundle).ok).toBe(false)

    const floatCanvasDoc = toEditableSceneDocument(createSyntheticSpikeDocument())
    floatCanvasDoc.projection.canvas.width = 1024.5
    expect(validateSceneDocumentSchema(freezeEditableSceneDocument(floatCanvasDoc)).ok).toBe(false)

    const floatBundle = structuredClone(compiled.bundle!) as unknown as { zoneHeight: number }
    floatBundle.zoneHeight = 768.25
    expect(validateBundleSchema(floatBundle).ok).toBe(false)

    // Non-'none' visualBackdrop requires matching artSourceHashes.visualBackdrop and valid digest.
    const unboundImageDoc = toEditableSceneDocument(createSyntheticSpikeDocument())
    unboundImageDoc.visualBackdrop = {
      id: 'backdrop_custom',
      label: 'Custom backdrop',
      kind: 'imageDataUrl',
      imageDataUrl: 'data:image/png;base64,AAA=',
      artSha256: 'a'.repeat(64),
    }
    delete unboundImageDoc.artSourceHashes.visualBackdrop
    expect(validateSceneDocumentSchema(freezeEditableSceneDocument(unboundImageDoc)).ok).toBe(false)
  })
})
