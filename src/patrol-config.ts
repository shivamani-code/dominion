import {browserCareer,type PatrolSettings} from './patrol-career.ts';
export function patrolDefaults(s:PatrolSettings){
 return {patrol:'1',map:'town10',quality:s.quality,physics:'cpu',feel:'1',sandbox:'1',world:'1',traffic:'1',pedestrians:'1',
  cityDamage:'1',cityShells:'2',freecast:s.freecast?'1':'0',time:s.time,mute:s.muted?'1':'0',pressure:s.pressure?'1':'0',
  render:'webgl',opt:'1',pack:'1',foliageCull:'1',harbour:'1'};
}
/** Translate the short entry address once for modules with legacy URL options. */
function prepare(){
 if(typeof window==='undefined')return;
 const original=new URL(location.href),url=new URL(original),q=url.searchParams;
 if(q.get('patrol')!=='1'&&(q.size!==0||q.has('mission')))return;
 if(q.has('mission'))return;
 const career=browserCareer(),defaults=patrolDefaults(career.state.settings);
 for(const [k,v] of Object.entries(defaults))if(!q.has(k))q.set(k,v);
 history.replaceState(null,'',url);
 document.documentElement.classList.add('city-patrol');
 return {career,shorten(){history.replaceState(null,'',original)},initial:original};
}
export const patrolBoot=prepare();
