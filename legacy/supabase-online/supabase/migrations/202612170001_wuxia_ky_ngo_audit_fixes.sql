-- =============================================================================
-- Wuxia Ky Ngo & Zone Unlock Flag Alignment (Audit 8A/8B Wave 1)
-- Aligns dong_phu_vo_luong_son secret zone unlock flag on the server boundary
-- with src/data/maps/dongPhuVoLuongSonZoneManifest.ts (ky_ngo_7b_opened_cavern).
-- =============================================================================

CREATE OR REPLACE FUNCTION public._ky_ngo_zone_unlock_flag(p_zone_id TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE p_zone_id
    WHEN 'vo_luong_son' THEN 'unlocked_vo_luong_son'
    WHEN 'dong_phu_vo_luong_son' THEN 'ky_ngo_7b_opened_cavern'
    WHEN 'dao_hiep_khach' THEN 'unlocked_dao_hiep_khach'
    ELSE NULL
  END;
$$;

REVOKE ALL ON FUNCTION public._ky_ngo_zone_unlock_flag(TEXT) FROM PUBLIC, anon, authenticated;
