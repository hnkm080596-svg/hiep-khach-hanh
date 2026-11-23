// Shared Phaser 4 sprite host adapter for the lazy Breakthrough Arena scene.

import type Phaser from 'phaser'
import type {
  SpriteAnimManagerLike,
  SpriteHostAdapter,
  SpriteTextureLike,
  SpriteTextureManagerLike,
} from '@/presentation/assets/WuxiaSpritePlaceholder'

export function createPhaserSpriteHostAdapter(scene: Phaser.Scene): SpriteHostAdapter {
  const textures: SpriteTextureManagerLike = {
    exists: (key: string) => scene.textures.exists(key),
    get: (key: string) => scene.textures.get(key) as SpriteTextureLike | undefined,
    addSpriteSheet: (key, source, config) => {
      if (scene.textures.exists(key)) {
        return (scene.textures.get(key) as SpriteTextureLike | undefined) ?? null
      }
      if (source instanceof HTMLImageElement) {
        return scene.textures.addSpriteSheet(key, source, config) as SpriteTextureLike | null
      }
      return null
    },
    addCanvas: (key, source, skipCache) => {
      if (scene.textures.exists(key)) {
        return (scene.textures.get(key) as SpriteTextureLike | undefined) ?? null
      }
      return scene.textures.addCanvas(key, source, skipCache) as SpriteTextureLike | null
    },
  }

  const anims: SpriteAnimManagerLike = {
    exists: (key: string) => scene.anims.exists(key),
    create: (config) => {
      const mutableFrames: Phaser.Types.Animations.AnimationFrame[] = config.frames.map((f) => ({
        key: f.key,
        frame: f.frame,
      }))
      return scene.anims.create({
        key: config.key,
        frames: mutableFrames,
        frameRate: config.frameRate,
        repeat: config.repeat,
      })
    },
  }

  return { textures, anims }
}
