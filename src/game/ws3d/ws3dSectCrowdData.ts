// Stationary animated training disciples for Shaolin Moc Nhan courts and Wudang Taiji courtyard.

import type { CompassDirection } from '@/core/foundation/spatial25d'

const SECT_DISCIPLE_PACK_BY_ZONE: Readonly<Record<string, readonly string[]>> = {
  sect_tung_son_thieu_lam: ['crowd_thieu_lam_de_tu'],
  sect_vo_dang: ['crowd_vo_dang_de_tu'],
}

export interface SectDiscipleSpec {
  readonly id: string
  readonly zoneId: string
  readonly packId: string
  readonly pose: 'drill_martial'
  readonly wx: number
  readonly wz: number
  readonly facing: CompassDirection
  readonly phaseSeedId: string
}

const SECT_TRAINING_DISCIPLES: Readonly<Record<string, readonly SectDiscipleSpec[]>> = {
  sect_tung_son_thieu_lam: [
    {
      id: 'tl_disciple_w1',
      zoneId: 'sect_tung_son_thieu_lam',
      packId: 'crowd_thieu_lam_de_tu',
      pose: 'drill_martial',
      wx: -22.5,
      wz: 8.55,
      facing: 'north',
      phaseSeedId: 'tl_drill_w1_01',
    },
    {
      id: 'tl_disciple_w2',
      zoneId: 'sect_tung_son_thieu_lam',
      packId: 'crowd_thieu_lam_de_tu',
      pose: 'drill_martial',
      wx: -17.5,
      wz: 8.55,
      facing: 'north',
      phaseSeedId: 'tl_drill_w2_07',
    },
    {
      id: 'tl_disciple_w3',
      zoneId: 'sect_tung_son_thieu_lam',
      packId: 'crowd_thieu_lam_de_tu',
      pose: 'drill_martial',
      wx: -22.5,
      wz: 14.55,
      facing: 'north',
      phaseSeedId: 'tl_drill_w3_13',
    },
    {
      id: 'tl_disciple_w4',
      zoneId: 'sect_tung_son_thieu_lam',
      packId: 'crowd_thieu_lam_de_tu',
      pose: 'drill_martial',
      wx: -17.5,
      wz: 14.55,
      facing: 'north',
      phaseSeedId: 'tl_drill_w4_19',
    },
    {
      id: 'tl_disciple_e1',
      zoneId: 'sect_tung_son_thieu_lam',
      packId: 'crowd_thieu_lam_de_tu',
      pose: 'drill_martial',
      wx: 11.5,
      wz: 8.55,
      facing: 'north',
      phaseSeedId: 'tl_drill_e1_23',
    },
    {
      id: 'tl_disciple_e2',
      zoneId: 'sect_tung_son_thieu_lam',
      packId: 'crowd_thieu_lam_de_tu',
      pose: 'drill_martial',
      wx: 16.5,
      wz: 8.55,
      facing: 'north',
      phaseSeedId: 'tl_drill_e2_29',
    },
    {
      id: 'tl_disciple_e3',
      zoneId: 'sect_tung_son_thieu_lam',
      packId: 'crowd_thieu_lam_de_tu',
      pose: 'drill_martial',
      wx: 11.5,
      wz: 14.55,
      facing: 'north',
      phaseSeedId: 'tl_drill_e3_37',
    },
    {
      id: 'tl_disciple_e4',
      zoneId: 'sect_tung_son_thieu_lam',
      packId: 'crowd_thieu_lam_de_tu',
      pose: 'drill_martial',
      wx: 16.5,
      wz: 14.55,
      facing: 'north',
      phaseSeedId: 'tl_drill_e4_43',
    },
  ],
  sect_vo_dang: [
    {
      id: 'vd_disciple_nw',
      zoneId: 'sect_vo_dang',
      packId: 'crowd_vo_dang_de_tu',
      pose: 'drill_martial',
      wx: -3.6,
      wz: 14.5,
      facing: 'north',
      phaseSeedId: 'vd_taiji_nw_03',
    },
    {
      id: 'vd_disciple_ne',
      zoneId: 'sect_vo_dang',
      packId: 'crowd_vo_dang_de_tu',
      pose: 'drill_martial',
      wx: 3.6,
      wz: 14.5,
      facing: 'north',
      phaseSeedId: 'vd_taiji_ne_11',
    },
    {
      id: 'vd_disciple_sw',
      zoneId: 'sect_vo_dang',
      packId: 'crowd_vo_dang_de_tu',
      pose: 'drill_martial',
      wx: -3.6,
      wz: 19.5,
      facing: 'north',
      phaseSeedId: 'vd_taiji_sw_17',
    },
    {
      id: 'vd_disciple_se',
      zoneId: 'sect_vo_dang',
      packId: 'crowd_vo_dang_de_tu',
      pose: 'drill_martial',
      wx: 3.6,
      wz: 19.5,
      facing: 'north',
      phaseSeedId: 'vd_taiji_se_23',
    },
    {
      id: 'vd_disciple_w',
      zoneId: 'sect_vo_dang',
      packId: 'crowd_vo_dang_de_tu',
      pose: 'drill_martial',
      wx: -6.2,
      wz: 16.5,
      facing: 'north',
      phaseSeedId: 'vd_taiji_w_31',
    },
    {
      id: 'vd_disciple_e',
      zoneId: 'sect_vo_dang',
      packId: 'crowd_vo_dang_de_tu',
      pose: 'drill_martial',
      wx: 6.2,
      wz: 16.5,
      facing: 'north',
      phaseSeedId: 'vd_taiji_e_37',
    },
    {
      id: 'vd_disciple_nl',
      zoneId: 'sect_vo_dang',
      packId: 'crowd_vo_dang_de_tu',
      pose: 'drill_martial',
      wx: -1.8,
      wz: 12.8,
      facing: 'north',
      phaseSeedId: 'vd_taiji_nl_41',
    },
    {
      id: 'vd_disciple_nr',
      zoneId: 'sect_vo_dang',
      packId: 'crowd_vo_dang_de_tu',
      pose: 'drill_martial',
      wx: 1.8,
      wz: 12.8,
      facing: 'north',
      phaseSeedId: 'vd_taiji_nr_47',
    },
  ],
}

export function getSectDisciplesForZone(zoneId: string): readonly SectDiscipleSpec[] {
  return SECT_TRAINING_DISCIPLES[zoneId] ?? []
}

export function getSectCrowdKeepPackIds(zoneId: string): readonly string[] {
  return SECT_DISCIPLE_PACK_BY_ZONE[zoneId] ?? []
}
