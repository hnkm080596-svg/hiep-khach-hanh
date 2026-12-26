export function isActorProtectedByButterflyOrGrace(
  player: {
    readonly spiritButterflyActive?: boolean
    readonly postReformGraceSec?: number
    readonly travelDepartureImmunitySec?: number
  } | null | undefined,
): boolean {
  if (!player) return false
  return (
    Boolean(player.spiritButterflyActive) ||
    (player.postReformGraceSec ?? 0) > 0 ||
    (player.travelDepartureImmunitySec ?? 0) > 0
  )
}
