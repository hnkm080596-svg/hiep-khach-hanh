// Backend 1A factory returning local authoritative stubs for async WWM cloud port and outfit gacha.

import { LocalWuxiaCloudStub, type WuxiaCloudPortV3 } from '@/core/cloud/WuxiaCloudPortV3'
import { LocalOutfitGachaRpc } from '@/core/cosmetic/LocalOutfitGachaRpc'
import type { OutfitGachaPort } from '@/core/cosmetic/OutfitGachaPort'

export function createWuxiaCloudPort(): WuxiaCloudPortV3 {
  return new LocalWuxiaCloudStub()
}

export function createOutfitGachaPort(): OutfitGachaPort {
  return new LocalOutfitGachaRpc()
}

export const defaultWuxiaCloudPortV3: WuxiaCloudPortV3 = createWuxiaCloudPort()
