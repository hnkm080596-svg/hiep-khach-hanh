import {it,expect} from 'vitest'
import {computeTrainingDrillOutcome,createInitialDuongThanhState,type TrainingDrillId} from '../duong-thanh/DuongThanhSystem'
import {createInitialLayer0BaseStats,createInitialWeaponMasteries} from '../stats/CompactRealmCaps'
import {evaluateAutomaticRealmProgress} from '../stats/SelfCultivatedStats'
import {createInitialBodyChaptersV3State,computeBodyChapterStepCost,computeBodyCombatExpCost,computeMeridianUpgradeCost,computeOrganUpgradeCost,getActiveSequentialMeridian,getActiveSequentialOrgan,upgradeMeridianRank,upgradeOrganRank,checkCuuChuyenPrereq,checkKimCangPrereq} from '../body/BodyMeridiansV3'
import {createInitialXinfaPersistedState} from '../xinfa/XinfaContracts'
import {computeTotalPermanentChuThienPerSec} from '../xinfa/TalentGraph'
import {startNodeLearningJob,settleMatureLearningJobs} from '../xinfa/XinfaLearningJobs'
import {getMaxSubScrollSlots} from '../xinfa/XinfaDeck'
import {XINFA_SCROLLS_BY_ID} from '../../data/xinfa/xinfaCatalogV3'
import {SessionCoordinator} from './SessionCoordinator'
import {TimeAuthority} from '../idle/TimeAuthority'
const base=1760500000000
const seq=(d:TrainingDrillId,n:number)=>Array(n).fill(d) as TrainingDrillId[]
it('models transparent restricted progression policies using production formulas',()=>{
 const profiles=[
 {name:'martial',drills:[...seq('dien_vo_binh_khi',8),...seq('nganh_cong',2),...seq('khinh_cong',2)],body:false},
 {name:'internal',drills:[...seq('noi_cong',6),...seq('doc_sach_ngo_dao',4),...seq('dien_vo_binh_khi',2)],body:false},
 {name:'body',drills:[...seq('nganh_cong',8),...seq('noi_cong',2),...seq('dien_vo_binh_khi',2)],body:true},
 ]
 const out: { profile: string; hours: number; milestones: Record<string, number>; rows: unknown[] }[]=[]
 for(const p of profiles)for(const hours of [8, 32 / 3]){
  const stats=createInitialLayer0BaseStats();Object.assign(stats,{genGu:4,tiLi:4,shenFa:2,wuXing:5,fuYuan:5})
  const mastery=createInitialWeaponMasteries()
  const mood=createInitialDuongThanhState(base)
  const body=createInitialBodyChaptersV3State()
  const xf=createInitialXinfaPersistedState('skill_basic_kiem_phap')
  const scroll=XINFA_SCROLLS_BY_ID.get('co_ban_noi_cong')!,root=scroll.nodes.find(n=>n.isRoot)!
  // session starts root level 1; keep actual deck and state to obtain initial generation rate
  const s=new SessionCoordinator({timeAuthority:new TimeAuthority({wallNow:()=>base,monotonicNow:()=>base}),random:()=>0.99})
  s.startNewCharacter({characterName:'Balance Model',originId:'vo_gia',gender:'male',wuXing:5,fuYuan:5,hairId:'default',outfitId:'default'})
  const initial=s.getDetachedSlices()
  Object.assign(xf,structuredClone(initial.xinfaV3!))
  Object.assign(mastery,initial.unitStatsV3?.layer0WeaponMasteries??{})
  let insight=0,total=0,xp=0,bodySpent=0,rootSpent=0
  const milestones: Record<string, number>={},rows=[]; let currentRealm='postnatal'
  for(let day=1;day<=180;day++){
    const generated=computeTotalPermanentChuThienPerSec(xf,XINFA_SCROLLS_BY_ID,getMaxSubScrollSlots(evaluateAutomaticRealmProgress({layer0BaseStats:stats,layer0WeaponMasteries:mastery,totalInsightGained:total},body,xf).selfStats.neiLi))*hours*3600*(1+0.005*stats.wuXing)
    // Explicit assumptions: recurring 400 insight/80 XP/day is claimed, 6 starter dungeon wins in each cohort, no loot or combat loss assumptions.
    const income=generated+400; total+=income; insight+=income; xp+=1080+80
    for(const drillId of p.drills){
      const g=computeTrainingDrillOutcome({state:mood,drillId,targetWeaponKey:'kiem',status:'awarded',currentBaseStats:stats,currentWeaponMasteries:mastery,nowMs:base+day*86400000})
      for(const [k,v] of Object.entries(g.statGains)) stats[k as keyof typeof stats]=Math.min(k==='wuXing'?200:300, stats[k as keyof typeof stats]+v)
      for(const [k,v] of Object.entries(g.weaponMasteryGains)) mastery[k as keyof typeof mastery]=Math.min(200,mastery[k as keyof typeof mastery]+v)
    }
    const studyIds=day>=2?['co_ban_noi_cong','vo_dang_noi_dan_tam_phap','bk_vd_than_mon_thap_tam_kiem']:['co_ban_noi_cong']
    // Conditional progression model: rank and contribution deliberately assumed acquired, title gates enforced.
    if (currentRealm!=='postnatal' && day>=7) studyIds.push('vo_dang_cuu_duong_cong','bk_vd_chan_vo_that_tiet_kiem')
    if (['grandmaster','great_grandmaster'].includes(currentRealm) && day>=20) studyIds.push('vo_dang_thai_cuc_than_cong')
    if (currentRealm==='great_grandmaster' && day>=35) studyIds.push('vo_dang_thuan_duong_vo_cuc','bk_vd_thai_cuc_kiem')
    for(const id of studyIds)if(!xf.ownedScrollIds.includes(id))xf.ownedScrollIds.push(id)
    // All builds permitted entry-level sect manuals on D2 (conditional access assumption, no higher-tier acquisition).
    // Body keeps starter root priority, then channels all remaining funds to body upgrades.
    const ids=p.body?[...studyIds.filter(id=>id.startsWith('vo_dang')).reverse(),'co_ban_noi_cong']:p.name==='internal'?[...studyIds.filter(id=>id.startsWith('vo_dang')).reverse(),'co_ban_noi_cong',...studyIds.filter(id=>id.startsWith('bk_'))]:[...studyIds.filter(id=>id.startsWith('bk_')).reverse(),...studyIds.filter(id=>id.startsWith('vo_dang')).reverse(),'co_ban_noi_cong']
    let t=base+day*86400000
    for(let j=0;j<90;j++){
      let progressed=false
      for(const id of ids){
        if(!studyIds.includes(id))continue
        const sc=XINFA_SCROLLS_BY_ID.get(id)!
        for(const node of sc.nodes){
          if(p.body&&!node.isRoot)continue
          const result=startNodeLearningJob({state:xf,scrollId:id,nodeId:node.nodeId,availableInsight:insight,availableCombatExp:xp,wuXing:stats.wuXing,wuXingDiscountRate:Math.min(.2,stats.wuXing*.001),activeSectId:'vo_dang',conditionCtx:{layer0BaseStats:stats,layer0WeaponMasteries:mastery},nowMs:t})
          if(!result.ok||!result.job)continue
          insight-=result.paidInsight??0;xp-=result.paidCombatExp??0;rootSpent+=result.paidInsight??0;t=result.job.endsAtMs;settleMatureLearningJobs(xf,t);progressed=true;break
        }
        if(progressed)break
      }
      if(!progressed||t>base+day*86400000+3600000)break
    }
    {
      const equipped = studyIds.filter(id=>{const a=XINFA_SCROLLS_BY_ID.get(id)!;return a.manualCategory==='heart_method' && (xf.scrollGraphsById[id]?.nodeLevels[a.nodes.find(n=>n.isRoot)!.nodeId]??0)>0}).sort((a,b)=>XINFA_SCROLLS_BY_ID.get(b)!.tier-XINFA_SCROLLS_BY_ID.get(a)!.tier)
      if(equipped.length){xf.xinfaDeck.mainScrollId=equipped[0]!;xf.xinfaDeck.subScrollIds=equipped.slice(1,1+getMaxSubScrollSlots(evaluateAutomaticRealmProgress({layer0BaseStats:stats,layer0WeaponMasteries:mastery,totalInsightGained:total},body,xf).selfStats.neiLi))}

    }
    const graph=xf.scrollGraphsById[scroll.scrollId]!
    if(p.body)for(let i=0;i<250;i++){
      let cost=0;let apply=()=>{}
      const mer=getActiveSequentialMeridian(body),organ=getActiveSequentialOrgan(body)
      if(body.toiCotLevel<24){cost=computeBodyChapterStepCost('toi_cot',body.toiCotLevel+1);apply=()=>{body.toiCotLevel++}}
      else if(mer){const result=upgradeMeridianRank({state:structuredClone(body),meridianId:mer.meridianId});if(!result.ok)break;cost=computeMeridianUpgradeCost(mer.targetRank);apply=()=>{upgradeMeridianRank({state:body,meridianId:mer.meridianId})}}
      else if(checkCuuChuyenPrereq(body).ok){cost=computeBodyChapterStepCost('cuu_chuyen',body.cuuChuyenStep+1);apply=()=>{body.cuuChuyenStep++}}
      else if(organ){const result=upgradeOrganRank({state:structuredClone(body),organId:organ.organId});if(!result.ok)break;cost=computeOrganUpgradeCost(organ.targetRank);apply=()=>{upgradeOrganRank({state:body,organId:organ.organId})}}
      else if(checkKimCangPrereq(body).ok){cost=computeBodyChapterStepCost('kim_cang',body.kimCangLevel+1);apply=()=>{body.kimCangLevel++}}
      else break
      const c=computeBodyCombatExpCost(cost);if(cost<=0||insight<cost||xp<c)break
      insight-=cost;xp-=c;bodySpent+=cost;apply()
    }
    const realm=evaluateAutomaticRealmProgress({layer0BaseStats:stats,layer0WeaponMasteries:mastery,totalInsightGained:total},body,xf)
    currentRealm=realm.resolvedRealmId
    if(!milestones[realm.resolvedRealmId])milestones[realm.resolvedRealmId]=day
    if([1,7,30,90,150,180].includes(day))rows.push({day,total:Math.round(total),insight:Math.round(insight),xp,root:graph.nodeLevels[root.nodeId],rootSpent,bodySpent,stats:{...stats},mastery:mastery.kiem,realm:realm.resolvedRealmId,score:realm.attainmentScore,selfStats:realm.selfStats,body:structuredClone(body),generated})
  }
  out.push({profile:p.name,hours,milestones,rows})
 }
 console.info('[Balance progression: equivalent cultivation hours, equal combat clears]', JSON.stringify(out.map(x=>({profile:x.profile,hours:x.hours,milestones:x.milestones}))))
 expect(out).toHaveLength(6)
 for (const row of out) {
   expect(row.milestones.innate).toBeGreaterThanOrEqual(4)
   expect(row.milestones.grandmaster).toBeGreaterThanOrEqual(18)
   expect(row.milestones.great_grandmaster).toBeGreaterThanOrEqual(55)
   expect(row.milestones.great_grandmaster).toBeLessThanOrEqual(180)
 }
 const ordinary = out.filter(x => x.hours === 8).map(x => x.milestones.great_grandmaster!)
 expect(Math.max(...ordinary) / Math.min(...ordinary)).toBeLessThan(1.7)
},120000)
