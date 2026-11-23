// Phaser 4 2.5D Breakthrough Arena renderer for Phases I-III without overworld coupling.

import Phaser from 'phaser'
import type { SkillSlotId } from '@/core/contracts/combat'
import {
  BREAKTHROUGH_ARENA_DIMENSIONS,
  type BreakthroughArenaCommand,
  type BreakthroughArenaSnapshot,
} from '@/core/contracts/breakthrough'
import { WORLD_25D_GROUND_Y_RATIO, type CompassDirection } from '@/core/foundation/spatial25d'
import { createPhaserSpriteHostAdapter } from '@/game/world/WuxiaPhaserBridge'
import {
  createEmptyAssetCatalog,
  loadPublishedAssetCatalog,
  type PublishedAssetCatalog,
} from '@/presentation/assets/WuxiaAssetCatalogLoader'
import { velocityToCompassDirection } from '@/presentation/assets/wuxiaSpritePack'
import {
  WuxiaSpritePackLoader,
  type LoadedWuxiaSpritePack,
} from '@/presentation/assets/WuxiaSpritePackLoader'

const SLOT_KEYS: readonly (readonly [number, SkillSlotId])[] = [
  [Phaser.Input.Keyboard.KeyCodes.ONE, 'auto'],
  [Phaser.Input.Keyboard.KeyCodes.TWO, 'special'],
  [Phaser.Input.Keyboard.KeyCodes.THREE, 'agile'],
  [Phaser.Input.Keyboard.KeyCodes.FOUR, 'ultimate'],
]

function loadArenaImage(url: string): Promise<HTMLImageElement> {
  if (typeof Image === 'undefined') {
    return Promise.reject(new Error('Image constructor unavailable'))
  }
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => (img.naturalWidth > 0 ? resolve(img) : reject(new Error('Empty arena image')))
    img.onerror = () => reject(new Error(`Failed to load arena texture: ${url}`))
    img.src = url
  })
}

function destroyIfPresent(obj: object | null | undefined): void {
  if (obj && 'destroy' in obj && typeof obj.destroy === 'function') {
    obj.destroy()
  }
}

export class BreakthroughArenaRenderer {
  private readonly scene: Phaser.Scene
  private readonly onCommand: (cmd: BreakthroughArenaCommand, dtSeconds?: number) => void
  private readonly playerPackId: string
  private readonly floorRoot: Phaser.GameObjects.Container
  private readonly dynamicGraphics: Phaser.GameObjects.Graphics
  private readonly playerShadow: Phaser.GameObjects.Ellipse
  private readonly playerSprite: Phaser.GameObjects.Sprite
  private readonly bossShadow: Phaser.GameObjects.Ellipse
  private readonly bossSprite: Phaser.GameObjects.Sprite
  private readonly sealPromptText: Phaser.GameObjects.Text

  private catalog: PublishedAssetCatalog = createEmptyAssetCatalog()
  private spriteLoader: WuxiaSpritePackLoader | null = null
  private playerPack: LoadedWuxiaSpritePack | null = null
  private bossPack: LoadedWuxiaSpritePack | null = null
  private lastPlayerVisualSig = ''
  private lastBossVisualSig = ''
  private playerMoving = false
  private playerFacing: CompassDirection = 'south'
  private bossFacing: CompassDirection = 'south'
  private lastBossPos: { x: number; y: number } | null = null
  private simClockSec = 0
  private lastDirSig = '0,0'
  private keyMap: {
    readonly w: Phaser.Input.Keyboard.Key
    readonly a: Phaser.Input.Keyboard.Key
    readonly s: Phaser.Input.Keyboard.Key
    readonly d: Phaser.Input.Keyboard.Key
    readonly space: Phaser.Input.Keyboard.Key
    readonly z: Phaser.Input.Keyboard.Key
    readonly x: Phaser.Input.Keyboard.Key
    readonly c: Phaser.Input.Keyboard.Key
    readonly skills: readonly { readonly key: Phaser.Input.Keyboard.Key; readonly slot: SkillSlotId }[]
  } | null = null
  private destroyed = false

  constructor(
    scene: Phaser.Scene,
    onCommand: (cmd: BreakthroughArenaCommand, dtSeconds?: number) => void,
    playerSpritePackId = 'vo_mon_nam_ba026',
  ) {
    this.scene = scene
    this.onCommand = onCommand
    this.playerPackId = playerSpritePackId
    this.floorRoot = scene.add.container(0, 0)

    const daisGraphics = scene.add.graphics()
    this.drawArenaBoundsFallback(daisGraphics)
    this.dynamicGraphics = scene.add.graphics()
    this.floorRoot.add([daisGraphics, this.dynamicGraphics])

    // Keep shadows, actors, and prompts directly on the Scene display list for real Y-depth sorting.
    this.playerShadow = scene.add.ellipse(0, 0, 44, 44 * WORLD_25D_GROUND_Y_RATIO, 0x050807, 0.52)
    this.playerSprite = scene.add.sprite(0, 0, '__DEFAULT')
    this.playerSprite.setOrigin(0.5, 0.8582)
    this.playerSprite.setVisible(false)

    this.bossShadow = scene.add.ellipse(0, 0, 56, 56 * WORLD_25D_GROUND_Y_RATIO, 0x050807, 0.56)
    this.bossSprite = scene.add.sprite(0, 0, '__DEFAULT')
    this.bossSprite.setOrigin(0.5, 0.8582)
    this.bossSprite.setVisible(false)

    this.sealPromptText = scene.add.text(0, 0, '', {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '15px',
      fontStyle: 'bold',
      color: '#ffd87a',
      stroke: '#0b0f0d',
      strokeThickness: 4,
    })
    this.sealPromptText.setOrigin(0.5, 1)
    this.sealPromptText.setDepth(2000)

    this.bindKeys()
    void this.initAssetsAsync(daisGraphics)
  }

  private drawArenaBoundsFallback(g: Phaser.GameObjects.Graphics): void {
    const { width, height, daisCenter, daisRadiusPx } = BREAKTHROUGH_ARENA_DIMENSIONS
    g.fillStyle(0x101512, 1)
    g.fillRect(0, 0, width, height)

    const ry = daisRadiusPx * WORLD_25D_GROUND_Y_RATIO
    g.fillStyle(0x28322c, 1)
    g.fillEllipse(daisCenter.x, daisCenter.y, daisRadiusPx * 2, ry * 2)
    g.lineStyle(4, 0x9c8452, 0.9)
    g.strokeEllipse(daisCenter.x, daisCenter.y, daisRadiusPx * 2, ry * 2)
    g.lineStyle(2, 0x4f6457, 0.75)
    g.strokeEllipse(daisCenter.x, daisCenter.y, daisRadiusPx * 1.25, ry * 1.25)
  }

  private async initAssetsAsync(daisGraphics: Phaser.GameObjects.Graphics): Promise<void> {
    this.catalog = await loadPublishedAssetCatalog()
    if (this.destroyed) return
    this.spriteLoader = new WuxiaSpritePackLoader(createPhaserSpriteHostAdapter(this.scene))

    const bossPackId = 'boss_tam_ma_tong_su'
    const [pPack, bPack] = await Promise.all([
      this.spriteLoader.loadPack(this.playerPackId, 0x4b7f6e, {
        skipManifestFetch: !this.catalog.spritePacks.has(this.playerPackId),
      }),
      this.spriteLoader.loadPack(bossPackId, 0x993d4b, {
        skipManifestFetch: !this.catalog.spritePacks.has(bossPackId),
      }),
    ])
    if (this.destroyed) return
    this.playerPack = pPack
    this.bossPack = bPack
    this.lastPlayerVisualSig = ''
    this.lastBossVisualSig = ''

    if (this.catalog.maps.has('arena_breakthrough_dais')) {
      try {
        const img = await loadArenaImage('assets/maps/arena_breakthrough_dais/ground.png')
        if (this.destroyed) return
        const key = 'arena_breakthrough_dais_ground'
        if (!this.scene.textures.exists(key)) {
          const tex = this.scene.textures.addImage(key, img)
          tex?.setFilter(Phaser.Textures.FilterMode.LINEAR)
        }
        if (this.scene.textures.exists(key)) {
          const spriteImg = this.scene.add.image(0, 0, key).setOrigin(0, 0)
          this.floorRoot.addAt(spriteImg, 0)
          daisGraphics.setVisible(false)
        }
      } catch {
        // Retain stone bounds fallback when arena ground texture is unpublished.
      }
    }
  }

  private bindKeys(): void {
    const kb = this.scene.input.keyboard
    if (!kb) return
    const codes = Phaser.Input.Keyboard.KeyCodes
    this.keyMap = {
      w: kb.addKey(codes.W, false),
      a: kb.addKey(codes.A, false),
      s: kb.addKey(codes.S, false),
      d: kb.addKey(codes.D, false),
      space: kb.addKey(codes.SPACE, false),
      z: kb.addKey(codes.Z, false),
      x: kb.addKey(codes.X, false),
      c: kb.addKey(codes.C, false),
      skills: SLOT_KEYS.map(([code, slot]) => ({ key: kb.addKey(code, false), slot })),
    }
  }

  public pollInputs(deltaMs = 16.6667): void {
    if (!this.keyMap || this.destroyed) return
    const k = this.keyMap
    const dtSeconds = Math.min(0.1, Math.max(0.016, deltaMs * 0.001))
    const dx = (k.d.isDown ? 1 : 0) - (k.a.isDown ? 1 : 0)
    const dy = (k.s.isDown ? 1 : 0) - (k.w.isDown ? 1 : 0)
    const sig = `${dx},${dy}`

    if (dx !== 0 || dy !== 0) {
      this.playerMoving = true
      this.playerFacing = velocityToCompassDirection(dx, dy, this.playerFacing)
      this.lastDirSig = sig
      this.onCommand({ kind: 'move_direction', dx, dy }, dtSeconds)
    } else {
      this.playerMoving = false
      if (this.lastDirSig !== '0,0') {
        this.lastDirSig = '0,0'
        this.onCommand({ kind: 'move_direction', dx: 0, dy: 0 }, dtSeconds)
      }
    }

    if (Phaser.Input.Keyboard.JustDown(k.space)) {
      this.onCommand({ kind: 'focus_ward_or_parry' }, dtSeconds)
    }
    if (Phaser.Input.Keyboard.JustDown(k.z)) {
      this.onCommand({ kind: 'channel_seal', seal: 'M1' }, dtSeconds)
    }
    if (Phaser.Input.Keyboard.JustDown(k.x)) {
      this.onCommand({ kind: 'channel_seal', seal: 'M2' }, dtSeconds)
    }
    if (Phaser.Input.Keyboard.JustDown(k.c)) {
      this.onCommand({ kind: 'channel_seal', seal: 'M3' }, dtSeconds)
    }
    for (const item of k.skills) {
      if (Phaser.Input.Keyboard.JustDown(item.key)) {
        this.onCommand({ kind: 'cast_skill', slotId: item.slot, aimPoint: null }, dtSeconds)
      }
    }
  }

  public update(snapshot: BreakthroughArenaSnapshot, dtMs: number): void {
    if (this.destroyed) return
    this.simClockSec += Math.max(0, dtMs) * 0.001

    this.lastPlayerVisualSig = this.syncActorSprite(
      this.playerSprite,
      this.playerShadow,
      this.playerPack,
      snapshot.playerPosition,
      this.playerMoving ? 'walk' : 'idle',
      this.playerFacing,
      this.lastPlayerVisualSig,
    )

    const bossMoved =
      this.lastBossPos !== null &&
      Math.hypot(
        snapshot.bossPosition.x - this.lastBossPos.x,
        snapshot.bossPosition.y - this.lastBossPos.y,
      ) > 0.25
    this.bossFacing = velocityToCompassDirection(
      snapshot.playerPosition.x - snapshot.bossPosition.x,
      snapshot.playerPosition.y - snapshot.bossPosition.y,
      this.bossFacing,
    )
    this.lastBossPos = { x: snapshot.bossPosition.x, y: snapshot.bossPosition.y }

    this.lastBossVisualSig = this.syncActorSprite(
      this.bossSprite,
      this.bossShadow,
      this.bossPack,
      snapshot.bossPosition,
      bossMoved ? 'walk' : 'idle',
      this.bossFacing,
      this.lastBossVisualSig,
    )

    this.renderPhaseTelegraphs(snapshot)
  }

  private syncActorSprite(
    sprite: Phaser.GameObjects.Sprite,
    shadow: Phaser.GameObjects.Ellipse,
    pack: LoadedWuxiaSpritePack | null,
    pos: { readonly x: number; readonly y: number },
    pose: string,
    facing: CompassDirection,
    prevSig: string,
  ): string {
    shadow.setPosition(pos.x, pos.y + 2)
    shadow.setDepth(Math.max(1, pos.y - 1))
    sprite.setPosition(pos.x, pos.y)
    sprite.setDepth(pos.y)
    if (!pack) return prevSig

    const visual = pack.resolvePoseVisual(pose, facing)
    const sig = `${pack.packId}:${visual.action}:${visual.direction}:${visual.textureKey ?? 'none'}:${visual.animKey ?? 'static'}`
    if (sig === prevSig || !visual.textureKey || !this.scene.textures.exists(visual.textureKey)) {
      return prevSig
    }
    sprite.setVisible(true)
    if (sprite.anims && visual.animKey && this.scene.anims.exists(visual.animKey)) {
      if (sprite.anims.currentAnim?.key !== visual.animKey) {
        sprite.anims.play(visual.animKey, true)
      }
    } else {
      sprite.anims?.stop?.()
      sprite.setTexture(visual.textureKey)
    }
    sprite.setScale(visual.displayScale)
    sprite.setOrigin(visual.footPivot.x, visual.footPivot.y)
    return sig
  }

  private renderPhaseTelegraphs(snapshot: BreakthroughArenaSnapshot): void {
    const g = this.dynamicGraphics
    g.clear()
    const { daisCenter } = BREAKTHROUGH_ARENA_DIMENSIONS

    if (snapshot.playerWard > 0) {
      g.lineStyle(2, 0x6c9dad, 0.85)
      g.strokeEllipse(
        snapshot.playerPosition.x,
        snapshot.playerPosition.y,
        54,
        54 * WORLD_25D_GROUND_Y_RATIO,
      )
    }

    if (snapshot.phase === 'inner_fire' && snapshot.innerFireRingRadiusPx > 0) {
      g.lineStyle(3, 0xb85842, 0.88)
      g.strokeEllipse(
        daisCenter.x,
        daisCenter.y,
        snapshot.innerFireRingRadiusPx * 2,
        snapshot.innerFireRingRadiusPx * 2 * WORLD_25D_GROUND_Y_RATIO,
      )
      for (const node of snapshot.qiNodes) {
        const pulse = 22 + Math.sin(this.simClockSec * 5) * 3
        g.fillStyle(0x5e8f7b, 0.28)
        g.fillEllipse(node.x, node.y, pulse * 2, pulse * 2 * WORLD_25D_GROUND_Y_RATIO)
        g.lineStyle(2, 0x8fb8a6, 0.9)
        g.strokeEllipse(node.x, node.y, pulse * 2, pulse * 2 * WORLD_25D_GROUND_Y_RATIO)
      }
    }

    if (snapshot.phase === 'grandmaster_phantom' && snapshot.parryWindowRemainingSec > 0) {
      g.lineStyle(4, 0xc8ab68, 0.95)
      g.strokeEllipse(
        snapshot.bossPosition.x,
        snapshot.bossPosition.y,
        96,
        96 * WORLD_25D_GROUND_Y_RATIO,
      )
    }

    if (snapshot.phase === 'mind_demon' && snapshot.expectedMindDemonSeal) {
      this.sealPromptText.setText(snapshot.expectedMindDemonSeal)
      this.sealPromptText.setPosition(snapshot.bossPosition.x, snapshot.bossPosition.y - 110)
      this.sealPromptText.setVisible(true)
    } else {
      this.sealPromptText.setVisible(false)
    }
  }

  public destroy(): void {
    this.destroyed = true
    this.spriteLoader?.clearCache()
    this.floorRoot.destroy(true)
    destroyIfPresent(this.playerShadow)
    destroyIfPresent(this.bossShadow)
    destroyIfPresent(this.playerSprite)
    destroyIfPresent(this.bossSprite)
    destroyIfPresent(this.sealPromptText)
  }
}
