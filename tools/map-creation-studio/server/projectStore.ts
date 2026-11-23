// Disk persistence + JSONL CAS approval store for MCS projects (R0 ADR-006, SPEC 10.1/16).
// Layout per project (<projectsRoot>/<sceneId>/):
//   source/scene.json
//   source/navigation.json
//   approvals/ledger.jsonl
//   approvals/.lock
//   compiled/<publishRevision>/bundle.json
// Node-only module: never imported by browser bundle (enforced by mcsImportBoundary.test.ts).

import {
  appendFileSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
  writeSync,
} from 'node:fs'
import { join } from 'node:path'
import { compileScene, validateCrossScenePortalContracts } from '../src/compiler/compile'
import type { CompiledMapRuntimeBundle } from '../src/compiler/bundleTypes'
import {
  createSyntheticAnnexDocument,
  createSyntheticSpikeDocument,
  SYNTHETIC_ANNEX_SCENE_ID,
  SYNTHETIC_SCENE_ID,
} from '../fixtures/syntheticSpike'
import {
  computeDomainHashes,
  mergeSceneDocument,
  sha256Hex,
  splitSceneDocument,
  stableStringify,
  type DomainHashes,
  type SceneDocument,
} from '../src/domain/sceneDocument'
import {
  validateBundleSchema,
  validateSceneDocumentSchema,
  validateSplitNavigationSchema,
  validateSplitSceneMetaSchema,
} from '../src/domain/schema'

const SCENE_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{1,63}$/
const STALE_LOCK_MS = 5 * 60 * 1000

export class ProjectStoreError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'ProjectStoreError'
  }
}

export interface ApprovalLedgerEntry {
  readonly id: string
  readonly sceneId: string
  readonly stage: 'G2_NAVIGATION'
  readonly action: 'FREEZE_NAVIGATION' | 'CHANGE_REQUEST'
  readonly artifactSha256: string
  readonly walkHash: string
  readonly projectionHash: string
  readonly revision: number
  readonly expectedRevision: number
  readonly expectedWalkHash: string
  readonly idempotencyKey: string
  readonly reviewer: 'user'
  readonly reason: string
  readonly recordedAt: string
}

export interface ProjectSummary {
  readonly sceneId: string
  readonly revision: number
  readonly navigationStatus: SceneDocument['navigationStatus']
  readonly walkHash: string
}

export interface LoadedProject {
  readonly doc: SceneDocument
  readonly hashes: DomainHashes
  readonly ledger: readonly ApprovalLedgerEntry[]
}

export function assertValidSceneId(sceneId: string): void {
  if (!SCENE_ID_PATTERN.test(sceneId)) {
    throw new ProjectStoreError(
      400,
      'INVALID_SCENE_ID',
      `Invalid sceneId '${sceneId}'. Must match ${SCENE_ID_PATTERN.source}`,
    )
  }
}

function projectDirs(projectsRoot: string, sceneId: string) {
  assertValidSceneId(sceneId)
  const root = join(projectsRoot, sceneId)
  return {
    root,
    sourceDir: join(root, 'source'),
    sceneMetaPath: join(root, 'source', 'scene.json'),
    navigationPath: join(root, 'source', 'navigation.json'),
    approvalsDir: join(root, 'approvals'),
    ledgerPath: join(root, 'approvals', 'ledger.jsonl'),
    lockPath: join(root, 'approvals', '.lock'),
    compiledDir: join(root, 'compiled'),
  }
}

function writeFileAtomic(targetPath: string, content: string): void {
  const tmpPath = `${targetPath}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`
  try {
    writeFileSync(tmpPath, content, 'utf8')
    renameSync(tmpPath, targetPath)
  } catch (error) {
    try {
      if (existsSync(tmpPath)) unlinkSync(tmpPath)
    } catch {
      // Ignore cleanup error on failed atomic write.
    }
    throw error
  }
}

function parseJsonFile(filePath: string, errorCode: string): unknown {
  const rawText = readFileSync(filePath, 'utf8')
  try {
    return JSON.parse(rawText) as unknown
  } catch {
    throw new ProjectStoreError(422, errorCode, `Malformed JSON in ${filePath}`)
  }
}

function withFileLock<T>(
  lockPath: string,
  fn: () => T,
  nowMs: () => number = Date.now,
): T {
  const lockToken = `${process.pid}:${nowMs()}:${Math.random().toString(16).slice(2, 10)}`
  const tryOpenExclusive = (): number => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const fd = openSync(lockPath, 'wx')
        try {
          writeSync(fd, `${lockToken}\n`)
        } catch {
          // Stamp write is best-effort metadata; lock ownership rests on exclusive openSync.
        }
        return fd
      } catch (error: unknown) {
        const code = (error as NodeJS.ErrnoException).code
        if (code !== 'EEXIST') throw error
        let ageMs = 0
        try {
          ageMs = nowMs() - statSync(lockPath).mtimeMs
        } catch {
          // Lock vanished concurrently; retry open.
          continue
        }
        if (ageMs > STALE_LOCK_MS) {
          // Atomically claim stale lock and verify claimed mtime before unlink so a fresh lock is never dropped.
          const claimPath = `${lockPath}.stale-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`
          try {
            renameSync(lockPath, claimPath)
            let claimedFresh = false
            try {
              claimedFresh = nowMs() - statSync(claimPath).mtimeMs <= STALE_LOCK_MS
            } catch {
              claimedFresh = false
            }
            if (claimedFresh) {
              try {
                renameSync(claimPath, lockPath)
              } catch {
                // Best-effort restore on race.
              }
              throw new ProjectStoreError(409, 'LOCKED_BUSY', 'Approval lock held by another active writer')
            }
            try {
              unlinkSync(claimPath)
            } catch {
              // Ignore best-effort claim cleanup.
            }
            continue
          } catch (claimErr: unknown) {
            if (claimErr instanceof ProjectStoreError) throw claimErr
            // Another writer already stole or released the lock.
            continue
          }
        }
        throw new ProjectStoreError(409, 'LOCKED_BUSY', 'Approval lock held by another active writer')
      }
    }
    throw new ProjectStoreError(409, 'LOCKED_BUSY', 'Approval lock held by another active writer')
  }

  const fd = tryOpenExclusive()
  try {
    return fn()
  } finally {
    try {
      closeSync(fd)
    } catch {
      // Ignore close failure if fd already released.
    }
    try {
      if (existsSync(lockPath) && readFileSync(lockPath, 'utf8').trim() === lockToken) {
        unlinkSync(lockPath)
      }
    } catch {
      // Ignore best-effort lock cleanup error.
    }
  }
}

function readLedger(ledgerPath: string): ApprovalLedgerEntry[] {
  if (!existsSync(ledgerPath)) return []
  const raw = readFileSync(ledgerPath, 'utf8')
  const entries: ApprovalLedgerEntry[] = []
  const lines = raw.split(/\r?\n/)
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!.trim()
    if (!line) continue
    try {
      entries.push(JSON.parse(line) as ApprovalLedgerEntry)
    } catch {
      throw new ProjectStoreError(500, 'CORRUPT_LEDGER', `Malformed JSONL entry at line ${i + 1}`)
    }
  }
  return entries
}

export function listProjects(projectsRoot: string): ProjectSummary[] {
  if (!existsSync(projectsRoot)) return []
  const summaries: ProjectSummary[] = []
  for (const entry of readdirSync(projectsRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || !SCENE_ID_PATTERN.test(entry.name)) continue
    const dirs = projectDirs(projectsRoot, entry.name)
    if (!existsSync(dirs.sceneMetaPath) || !existsSync(dirs.navigationPath)) continue
    try {
      const loaded = loadProject(projectsRoot, entry.name)
      summaries.push({
        sceneId: loaded.doc.sceneId,
        revision: loaded.doc.revision,
        navigationStatus: loaded.doc.navigationStatus,
        walkHash: loaded.hashes.walk,
      })
    } catch {
      // Isolate corrupt project folders so other valid projects remain listable.
      continue
    }
  }
  return summaries.sort((a, b) => a.sceneId.localeCompare(b.sceneId))
}

function reconcileDocWithLedger(
  doc: SceneDocument,
  hashes: DomainHashes,
  ledger: readonly ApprovalLedgerEntry[],
): { readonly doc: SceneDocument; readonly hashes: DomainHashes } {
  let curDoc = doc
  for (const entry of ledger) {
    if (
      entry.action === 'FREEZE_NAVIGATION' &&
      curDoc.navigationStatus !== 'locked' &&
      entry.revision === curDoc.revision &&
      hashes.walk === entry.walkHash
    ) {
      curDoc = { ...curDoc, navigationStatus: 'locked' }
    } else if (
      entry.action === 'CHANGE_REQUEST' &&
      curDoc.navigationStatus === 'locked' &&
      entry.expectedRevision === curDoc.revision &&
      hashes.walk === entry.walkHash
    ) {
      curDoc = { ...curDoc, navigationStatus: 'draft', revision: entry.revision }
    }
  }
  return curDoc === doc ? { doc, hashes } : { doc: curDoc, hashes: computeDomainHashes(curDoc) }
}

export function loadProject(projectsRoot: string, sceneId: string): LoadedProject {
  const dirs = projectDirs(projectsRoot, sceneId)
  if (!existsSync(dirs.sceneMetaPath) || !existsSync(dirs.navigationPath)) {
    throw new ProjectStoreError(404, 'PROJECT_NOT_FOUND', `Project '${sceneId}' does not exist`)
  }
  const metaRaw = parseJsonFile(dirs.sceneMetaPath, 'INVALID_SCENE_META')
  const navRaw = parseJsonFile(dirs.navigationPath, 'INVALID_NAVIGATION_FILE')
  const metaCheck = validateSplitSceneMetaSchema(metaRaw)
  if (!metaCheck.ok) {
    throw new ProjectStoreError(422, 'INVALID_SCENE_META', metaCheck.errors.join('; '))
  }
  const navCheck = validateSplitNavigationSchema(navRaw)
  if (!navCheck.ok) {
    throw new ProjectStoreError(422, 'INVALID_NAVIGATION_FILE', navCheck.errors.join('; '))
  }
  let merged: SceneDocument
  try {
    merged = mergeSceneDocument(metaCheck.value, navCheck.value)
  } catch (error: unknown) {
    throw new ProjectStoreError(
      422,
      'INVALID_SCENE_DOCUMENT',
      error instanceof Error ? error.message : 'Split document merge failed',
    )
  }
  const docCheck = validateSceneDocumentSchema(merged)
  if (!docCheck.ok) {
    throw new ProjectStoreError(422, 'INVALID_SCENE_DOCUMENT', docCheck.errors.join('; '))
  }
  const ledger = readLedger(dirs.ledgerPath)
  const rawHashes = computeDomainHashes(docCheck.value)
  const reconciled = reconcileDocWithLedger(docCheck.value, rawHashes, ledger)
  return {
    doc: reconciled.doc,
    hashes: reconciled.hashes,
    ledger,
  }
}

export interface SaveProjectDraftOptions {
  readonly expectedWalkHash?: string
  readonly expectedProjectionHash?: string
  readonly lockTimeMs?: () => number
}

export function saveProjectDraft(
  projectsRoot: string,
  rawDoc: unknown,
  lockTimeMsOrOptions?: (() => number) | SaveProjectDraftOptions,
): { readonly doc: SceneDocument; readonly hashes: DomainHashes } {
  const options =
    typeof lockTimeMsOrOptions === 'function'
      ? { lockTimeMs: lockTimeMsOrOptions }
      : (lockTimeMsOrOptions ?? {})
  const lockTimeMs = options.lockTimeMs
  const expectedWalkHash = options.expectedWalkHash
  const expectedProjectionHash = options.expectedProjectionHash
  const docCheck = validateSceneDocumentSchema(rawDoc)
  if (!docCheck.ok) {
    throw new ProjectStoreError(400, 'INVALID_SCENE_DOCUMENT', docCheck.errors.join('; '))
  }
  const doc = docCheck.value
  const dirs = projectDirs(projectsRoot, doc.sceneId)
  if (doc.navigationStatus === 'locked') {
    throw new ProjectStoreError(
      400,
      'USE_FREEZE_ENDPOINT',
      'Draft saves cannot directly set navigationStatus="locked"; use freezeNavigation',
    )
  }

  mkdirSync(dirs.sourceDir, { recursive: true })
  mkdirSync(dirs.approvalsDir, { recursive: true })

  return withFileLock(
    dirs.lockPath,
    () => {
      if (existsSync(dirs.sceneMetaPath) && existsSync(dirs.navigationPath)) {
        const existing = loadProject(projectsRoot, doc.sceneId)
        if (existing.doc.navigationStatus === 'locked') {
          throw new ProjectStoreError(
            409,
            'NAVIGATION_LOCKED',
            `Navigation for '${doc.sceneId}' is locked at rev ${existing.doc.revision}; submit a Change Request first`,
          )
        }
        if (doc.revision < existing.doc.revision) {
          throw new ProjectStoreError(
            409,
            'STALE_REVISION',
            `Draft revision ${doc.revision} is behind stored revision ${existing.doc.revision}`,
          )
        }
        if (expectedWalkHash && existing.hashes.walk !== expectedWalkHash) {
          throw new ProjectStoreError(
            409,
            'DRAFT_CONFLICT',
            `Draft CAS walkHash mismatch: expected ${expectedWalkHash.slice(0, 12)}, disk has ${existing.hashes.walk.slice(0, 12)}`,
          )
        }
        if (expectedProjectionHash && existing.hashes.projection !== expectedProjectionHash) {
          throw new ProjectStoreError(
            409,
            'DRAFT_CONFLICT',
            `Draft CAS projectionHash mismatch: expected ${expectedProjectionHash.slice(0, 12)}, disk has ${existing.hashes.projection.slice(0, 12)}`,
          )
        }
      }
      const { sceneMeta, navigation } = splitSceneDocument(doc)
      writeFileAtomic(dirs.navigationPath, `${JSON.stringify(navigation, null, 2)}\n`)
      writeFileAtomic(dirs.sceneMetaPath, `${JSON.stringify(sceneMeta, null, 2)}\n`)
      return { doc, hashes: computeDomainHashes(doc) }
    },
    lockTimeMs,
  )
}

export interface FreezeNavigationParams {
  readonly sceneId: string
  readonly expectedRevision: number
  readonly expectedWalkHash: string
  readonly expectedProjectionHash?: string
  readonly idempotencyKey: string
}

export interface FreezeNavigationResult {
  readonly entry: ApprovalLedgerEntry
  readonly doc: SceneDocument
  readonly bundle: CompiledMapRuntimeBundle
  readonly idempotentReplay: boolean
}

export function freezeNavigation(
  projectsRoot: string,
  params: FreezeNavigationParams,
  lockTimeMs?: () => number,
): FreezeNavigationResult {
  const dirs = projectDirs(projectsRoot, params.sceneId)
  if (!params.idempotencyKey.trim()) {
    throw new ProjectStoreError(400, 'MISSING_IDEMPOTENCY_KEY', 'idempotencyKey is required')
  }
  if (!existsSync(dirs.sceneMetaPath)) {
    throw new ProjectStoreError(404, 'PROJECT_NOT_FOUND', `Project '${params.sceneId}' does not exist`)
  }
  mkdirSync(dirs.approvalsDir, { recursive: true })

  return withFileLock(
    dirs.lockPath,
    () => {
      const current = loadProject(projectsRoot, params.sceneId)
      const existingIndex = current.ledger.findIndex((e) => e.idempotencyKey === params.idempotencyKey)
      const existingByKey = existingIndex >= 0 ? current.ledger[existingIndex]! : undefined
      if (existingByKey) {
        if (
          existingByKey.action !== 'FREEZE_NAVIGATION' ||
          existingByKey.expectedRevision !== params.expectedRevision ||
          existingByKey.expectedWalkHash !== params.expectedWalkHash ||
          (params.expectedProjectionHash !== undefined &&
            existingByKey.projectionHash !== params.expectedProjectionHash)
        ) {
          throw new ProjectStoreError(
            409,
            'IDEMPOTENCY_CONFLICT',
            `Idempotency key '${params.idempotencyKey}' already used for incompatible mutation`,
          )
        }
        const isLatestLedgerEntry = existingIndex === current.ledger.length - 1
        if (
          !isLatestLedgerEntry ||
          current.doc.revision !== existingByKey.revision ||
          current.hashes.walk !== existingByKey.walkHash ||
          current.hashes.projection !== existingByKey.projectionHash
        ) {
          throw new ProjectStoreError(
            409,
            'IDEMPOTENCY_STATE_DRIFT',
            'Idempotency key belongs to a superseded or drifted revision; freeze using current revision',
          )
        }
        const compiledExisting = compileScene(current.doc)
        if (!compiledExisting.report.ok || !compiledExisting.bundle) {
          throw new ProjectStoreError(409, 'IDEMPOTENCY_STATE_DRIFT', 'Stored document no longer compiles cleanly')
        }
        const lockedDoc: SceneDocument =
          current.doc.navigationStatus === 'locked'
            ? current.doc
            : { ...current.doc, navigationStatus: 'locked' }
        const diskMeta = parseJsonFile(dirs.sceneMetaPath, 'INVALID_SCENE_META') as {
          navigationStatus?: string
          revision?: number
        }
        const publishDir = join(dirs.compiledDir, compiledExisting.bundle.publishRevision)
        const bundlePath = join(publishDir, 'bundle.json')
        if (
          diskMeta.navigationStatus !== 'locked' ||
          diskMeta.revision !== lockedDoc.revision ||
          !existsSync(bundlePath)
        ) {
          mkdirSync(publishDir, { recursive: true })
          if (!existsSync(bundlePath)) {
            writeFileAtomic(bundlePath, `${JSON.stringify(compiledExisting.bundle, null, 2)}\n`)
          }
          const { sceneMeta } = splitSceneDocument(lockedDoc)
          writeFileAtomic(dirs.sceneMetaPath, `${JSON.stringify(sceneMeta, null, 2)}\n`)
        }
        return {
          entry: existingByKey,
          doc: lockedDoc,
          bundle: compiledExisting.bundle,
          idempotentReplay: true,
        }
      }

      if (current.doc.navigationStatus === 'locked') {
        throw new ProjectStoreError(409, 'ALREADY_LOCKED', `Project '${params.sceneId}' navigation is already locked`)
      }
      if (
        current.doc.revision !== params.expectedRevision ||
        current.hashes.walk !== params.expectedWalkHash ||
        (params.expectedProjectionHash && current.hashes.projection !== params.expectedProjectionHash)
      ) {
        throw new ProjectStoreError(
          409,
          'CAS_MISMATCH',
          `Expected rev=${params.expectedRevision}, walkHash=${params.expectedWalkHash.slice(0, 12)} but disk has rev=${current.doc.revision}, walkHash=${current.hashes.walk.slice(0, 12)}`,
        )
      }

      const compiled = compileScene(current.doc)
      if (!compiled.report.ok || !compiled.bundle) {
        throw new ProjectStoreError(
          422,
          'COMPILE_FAILED',
          compiled.report.errors.map((e) => e.message).join('; '),
        )
      }
      const bundleCheck = validateBundleSchema(compiled.bundle)
      if (!bundleCheck.ok) {
        throw new ProjectStoreError(500, 'INVALID_BUNDLE', bundleCheck.errors.join('; '))
      }

      if (compiled.bundle.portals.some((p) => p.targetSceneId !== compiled.bundle!.sceneId)) {
        const peerBundles = new Map<string, CompiledMapRuntimeBundle>([
          [compiled.bundle.sceneId, compiled.bundle],
        ])
        const queue: string[] = compiled.bundle.portals
          .map((p) => p.targetSceneId)
          .filter((id) => id !== compiled.bundle!.sceneId)
        while (queue.length > 0) {
          const peerId = queue.shift()!
          if (peerBundles.has(peerId)) continue
          let peerBundle: CompiledMapRuntimeBundle | null = null
          let peerExistsOnDisk = false
          if (SCENE_ID_PATTERN.test(peerId)) {
            const peerDirs = projectDirs(projectsRoot, peerId)
            if (existsSync(peerDirs.sceneMetaPath) || existsSync(peerDirs.navigationPath)) {
              peerExistsOnDisk = true
              const loadedPeer = loadProject(projectsRoot, peerId)
              const peerCompiled = compileScene(loadedPeer.doc)
              if (!peerCompiled.report.ok || !peerCompiled.bundle) {
                throw new ProjectStoreError(
                  422,
                  'PORTAL_CONTRACT_FAILED',
                  `Peer scene '${peerId}' on disk failed compilation: ${peerCompiled.report.errors.map((e) => e.message).join('; ')}`,
                )
              }
              peerBundle = peerCompiled.bundle
            }
          }
          if (!peerBundle && !peerExistsOnDisk && (peerId === SYNTHETIC_SCENE_ID || peerId === SYNTHETIC_ANNEX_SCENE_ID)) {
            const synthDoc =
              peerId === SYNTHETIC_SCENE_ID
                ? createSyntheticSpikeDocument()
                : createSyntheticAnnexDocument()
            const synthCompiled = compileScene(synthDoc)
            if (synthCompiled.report.ok && synthCompiled.bundle) {
              peerBundle = synthCompiled.bundle
            }
          }
          if (peerBundle) {
            peerBundles.set(peerBundle.sceneId, peerBundle)
            for (const p of peerBundle.portals) {
              if (!peerBundles.has(p.targetSceneId)) queue.push(p.targetSceneId)
            }
          }
        }
        const portalErrors = validateCrossScenePortalContracts(peerBundles)
        if (portalErrors.length > 0) {
          throw new ProjectStoreError(
            422,
            'PORTAL_CONTRACT_FAILED',
            portalErrors.map((e) => e.message).join('; '),
          )
        }
      }

      const lockedDoc: SceneDocument = { ...current.doc, navigationStatus: 'locked' }
      const { sceneMeta } = splitSceneDocument(lockedDoc)
      const publishDir = join(dirs.compiledDir, compiled.bundle.publishRevision)
      mkdirSync(publishDir, { recursive: true })
      const bundleJson = `${JSON.stringify(compiled.bundle, null, 2)}\n`
      const artifactSha256 = sha256Hex(stableStringify(compiled.bundle))

      writeFileAtomic(join(publishDir, 'bundle.json'), bundleJson)

      const entry: ApprovalLedgerEntry = {
        id: `apr_${sha256Hex(`${params.sceneId}:${params.idempotencyKey}:${Date.now()}`).slice(0, 12)}`,
        sceneId: params.sceneId,
        stage: 'G2_NAVIGATION',
        action: 'FREEZE_NAVIGATION',
        artifactSha256,
        walkHash: current.hashes.walk,
        projectionHash: current.hashes.projection,
        revision: lockedDoc.revision,
        expectedRevision: params.expectedRevision,
        expectedWalkHash: params.expectedWalkHash,
        idempotencyKey: params.idempotencyKey,
        reviewer: 'user',
        reason: 'User locked G2 navigation topology',
        recordedAt: new Date().toISOString(),
      }
      appendFileSync(dirs.ledgerPath, `${JSON.stringify(entry)}\n`, 'utf8')
      writeFileAtomic(dirs.sceneMetaPath, `${JSON.stringify(sceneMeta, null, 2)}\n`)

      return { entry, doc: lockedDoc, bundle: compiled.bundle, idempotentReplay: false }
    },
    lockTimeMs,
  )
}

export interface ChangeRequestParams {
  readonly sceneId: string
  readonly expectedRevision: number
  readonly reason: string
  readonly idempotencyKey: string
}

export interface ChangeRequestResult {
  readonly entry: ApprovalLedgerEntry
  readonly doc: SceneDocument
  readonly idempotentReplay: boolean
}

export function requestNavigationChange(
  projectsRoot: string,
  params: ChangeRequestParams,
  lockTimeMs?: () => number,
): ChangeRequestResult {
  const dirs = projectDirs(projectsRoot, params.sceneId)
  const reason = params.reason.trim()
  if (!reason) {
    throw new ProjectStoreError(400, 'MISSING_REASON', 'Change request reason is required')
  }
  if (!params.idempotencyKey.trim()) {
    throw new ProjectStoreError(400, 'MISSING_IDEMPOTENCY_KEY', 'idempotencyKey is required')
  }
  if (!existsSync(dirs.sceneMetaPath)) {
    throw new ProjectStoreError(404, 'PROJECT_NOT_FOUND', `Project '${params.sceneId}' does not exist`)
  }
  mkdirSync(dirs.approvalsDir, { recursive: true })

  return withFileLock(
    dirs.lockPath,
    () => {
      const current = loadProject(projectsRoot, params.sceneId)
      const existingIndex = current.ledger.findIndex((e) => e.idempotencyKey === params.idempotencyKey)
      const existingByKey = existingIndex >= 0 ? current.ledger[existingIndex]! : undefined
      if (existingByKey) {
        if (
          existingByKey.action !== 'CHANGE_REQUEST' ||
          existingByKey.expectedRevision !== params.expectedRevision ||
          existingByKey.reason !== reason
        ) {
          throw new ProjectStoreError(
            409,
            'IDEMPOTENCY_CONFLICT',
            `Idempotency key '${params.idempotencyKey}' already used for incompatible request`,
          )
        }
        const isLatestLedgerEntry = existingIndex === current.ledger.length - 1
        const pendingPreUnlock =
          current.doc.navigationStatus === 'locked' &&
          current.doc.revision === existingByKey.expectedRevision
        const completedUnlock =
          current.doc.navigationStatus !== 'locked' &&
          current.doc.revision === existingByKey.revision
        if (!isLatestLedgerEntry || (!pendingPreUnlock && !completedUnlock)) {
          throw new ProjectStoreError(
            409,
            'IDEMPOTENCY_STATE_DRIFT',
            'Change Request idempotency key belongs to a superseded or drifted revision',
          )
        }
        const resultDoc: SceneDocument = {
          ...current.doc,
          navigationStatus: 'draft',
          revision: existingByKey.revision,
        }
        const diskMeta = parseJsonFile(dirs.sceneMetaPath, 'INVALID_SCENE_META') as {
          navigationStatus?: string
          revision?: number
        }
        if (diskMeta.navigationStatus === 'locked' || diskMeta.revision !== existingByKey.revision) {
          const { sceneMeta } = splitSceneDocument(resultDoc)
          writeFileAtomic(dirs.sceneMetaPath, `${JSON.stringify(sceneMeta, null, 2)}\n`)
        }
        return { entry: existingByKey, doc: resultDoc, idempotentReplay: true }
      }

      if (current.doc.navigationStatus !== 'locked') {
        throw new ProjectStoreError(400, 'NOT_LOCKED', `Project '${params.sceneId}' navigation is not locked`)
      }
      if (current.doc.revision !== params.expectedRevision) {
        throw new ProjectStoreError(
          409,
          'CAS_MISMATCH',
          `Expected rev=${params.expectedRevision} but disk has rev=${current.doc.revision}`,
        )
      }

      const unlockedDoc: SceneDocument = {
        ...current.doc,
        navigationStatus: 'draft',
        revision: current.doc.revision + 1,
      }
      const { sceneMeta } = splitSceneDocument(unlockedDoc)

      const entry: ApprovalLedgerEntry = {
        id: `chg_${sha256Hex(`${params.sceneId}:${params.idempotencyKey}:${Date.now()}`).slice(0, 12)}`,
        sceneId: params.sceneId,
        stage: 'G2_NAVIGATION',
        action: 'CHANGE_REQUEST',
        artifactSha256: current.hashes.walk,
        walkHash: current.hashes.walk,
        projectionHash: current.hashes.projection,
        revision: unlockedDoc.revision,
        expectedRevision: params.expectedRevision,
        expectedWalkHash: current.hashes.walk,
        idempotencyKey: params.idempotencyKey,
        reviewer: 'user',
        reason,
        recordedAt: new Date().toISOString(),
      }
      appendFileSync(dirs.ledgerPath, `${JSON.stringify(entry)}\n`, 'utf8')
      writeFileAtomic(dirs.sceneMetaPath, `${JSON.stringify(sceneMeta, null, 2)}\n`)

      return { entry, doc: unlockedDoc, idempotentReplay: false }
    },
    lockTimeMs,
  )
}
