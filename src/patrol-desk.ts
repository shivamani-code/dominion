import type {PatrolCareer} from './patrol-career.ts';
import {dispatchChapters,headingTo,screenPoint,type PatrolStoryFrame,type Guide} from './patrol-story.ts';
import './patrol-desk.css';
import {CAMPAIGN_ACTS,RADIO_ROUTES,contactCount,ENCOUNTER_SHORT,encounterName,assignedEnemy,serviceRank} from './patrol-campaign.ts';
type NodeRef=HTMLElement;
const txt=(n:NodeRef,t:string)=>{if(n.textContent!==t)n.textContent=t};
const phaseName=(unit:PatrolStoryFrame['air']['units'][number])=>{const phase=(unit as typeof unit&{phase?:string}).phase;return phase==='guarding'?['guarding','Guarded']:phase==='warning'?['warning','Incoming']:phase==='exposed'?['exposed','Exposed']:phase==='stasis'?['stasis','Stasis']:phase==='bound'?['bound','Bound']:undefined};
const message=(s:string)=>s==='aid'?'A call was answered and an actual street actor was restored.':s==='intercept'?'A hostile interceptor was brought down over the district.':s==='clear'?'The watch found the airspace already clear.':'';
/** A presentation of simulated actors and durable dispatch checkpoints. The
 * waypoint is an explicit navigation marker, not a through-wall interact prompt. */
export function createPatrolDesk(el:HTMLElement,career:PatrolCareer,closeMenu:()=>void,openDispatch:()=>void=()=>{},onRecover?:()=>boolean,onRestart?:()=>void){
 el.dataset.patrol='yes';
 const q=<E extends HTMLElement=HTMLElement>(s:string)=>el.querySelector<E>(s)!;
 const card=document.createElement('div');card.className='dp-field';card.hidden=true;
 card.innerHTML='<small class="dp-tag"></small><strong class="dp-title"></strong><span class="dp-copy"></span><span class="dp-bearing"></span><small class="dp-difficulty" hidden></small><small class="dp-contact-count" hidden></small><div class="dp-roster" hidden aria-label="Live enemy types"></div><small class="dp-battle-objectives" hidden></small><small class="dp-world-bearing" hidden></small><small class="dp-phase" hidden></small><div class="dp-contact-meter" hidden><i></i></div><i class="dp-progress" hidden><b></b></i>';
 const marker=document.createElement('span');marker.className='dp-pin';marker.setAttribute('aria-hidden','true');marker.hidden=true;
 const worldPin=document.createElement('span');worldPin.className='dp-world-pin';worldPin.hidden=true;worldPin.setAttribute('aria-hidden','true');worldPin.innerHTML='<i></i><b>Q</b>';
 const bossHud=document.createElement('div');bossHud.className='dp-boss';bossHud.hidden=true;bossHud.innerHTML='<small>The Regent</small><b></b><small class=dp-boss-phase hidden></small><i><span></span></i>';
 const armor=document.createElement('div');armor.className='dp-hull';armor.setAttribute('role','meter');armor.setAttribute('aria-label','Doom armor integrity');armor.setAttribute('aria-valuemin','0');armor.setAttribute('aria-valuemax','100');armor.innerHTML='<span>ARMOR</span><i><b></b></i><strong>100</strong>';
 const intro=document.createElement('div');intro.className='dp-intro';intro.hidden=true;intro.innerHTML='<small>MUSEUM DISTRICT</small><b>City Watch</b><span>OPEN PATROL</span>';
 const live=document.createElement('div');live.className='dp-announcement';live.setAttribute('role','status');live.setAttribute('aria-live','polite');live.setAttribute('aria-atomic','true');
 const dispatch=document.createElement('button');dispatch.type='button';dispatch.dataset.action='dispatch';dispatch.setAttribute('aria-label','Open city dispatch');dispatch.innerHTML='<span>J</span> Dispatch';
 const tab=dispatch.cloneNode(true) as HTMLButtonElement;tab.textContent='Dispatch';
 q('.dw-actions').prepend(dispatch);q('.dw-tabs').append(tab);
 const dossier=document.createElement('section');dossier.dataset.panel='dispatch';dossier.className='dp-dossier';dossier.hidden=true;
 dossier.innerHTML='<small class="dp-eyebrow">DISTRICT RADIO / OPTIONAL STORY</small><h3>The Last Crossing</h3><p class="dp-story-deck">An interceptor patrol is circling the museum. Down on the street, the late shift is still trying to get home.</p><ol class="dp-beats"></ol><p class="dp-note"></p><button type="button" class="dp-answer"></button><small class="dp-save"></small>';
 const ol=dossier.querySelector('ol')!;
 for(let i=1;i<=3;i++){const row=document.createElement('li');row.innerHTML='<span>0'+i+'</span><div><b></b><p></p></div>';txt(row.querySelector('b')!,dispatchChapters[i].title);txt(row.querySelector('p')!,dispatchChapters[i].description);ol.appendChild(row)}
 q('.dw-manual').append(dossier);const campaignUI=createCampaignUI(el,dossier,career,closeMenu,openDispatch,onRecover,onRestart);q('.dw-status').prepend(armor);el.append(card,marker,worldPin,bossHud,intro,live);
 txt(q('.dw-brand small'),'CITY WATCH');txt(q('.ds-curtain .ds-kicker'),'MUSEUM DISTRICT / CITY WATCH');
 const label=q('.dp-tag'),title=q('.dp-title'),copy=q('.dp-copy'),bearing=q('.dp-bearing'),progress=q('.dp-progress'),bar=q('.dp-progress b'),meter=q('.dp-hull b'),hull=q('.dp-hull strong'),answer=q<HTMLButtonElement>('.dp-answer'),save=q('.dp-save');
 let frame:PatrolStoryFrame|undefined,reported='',lastChapter=career.state.dispatch.chapter,endedAt=0,timer=0,health=-1;
 const report=()=>{campaignUI.report();const d=career.state.dispatch;
  const t=d.chapter===4?'The crossing is open. Free patrol continues.':d.chapter===0?'No dispatch is active. The city is yours to patrol.':d.onDuty?'On the line. You can leave the call and resume from this chapter.':'Radio on standby. Your chapter checkpoint is retained.';
  txt(q('.dp-note'),(d.chapter>=3?message(d.resolution)+' ':'')+t);
  txt(answer,d.chapter===4?'Return to free roam':d.chapter===0?'Answer the call':d.onDuty?'Put story on hold':'Resume the call');
  txt(save,'J: Dispatch   /   P: Pause   /   '+({conflict:'Session only (save conflict)',session:'Session only',restored:'Previous local record restored',saved:'Local checkpoint'} as Record<string,string>)[career.mode()]);
  for(let i=0;i<ol.children.length;i++){const li=ol.children[i] as HTMLElement,stage=i+1;li.dataset.state=d.chapter>stage?'done':d.chapter===stage?'current':'future';if(d.chapter===stage)li.setAttribute('aria-current','step');else li.removeAttribute('aria-current')}
 };
 const announce=(text:string)=>{if(text!==reported){txt(live,text);reported=text}};
 const choose=(e:Event)=>{e.preventDefault();e.stopPropagation();if(career.state.dispatch.chapter<4){if(career.state.campaign.onDuty)career.campaign.action();career.dispatch.action();}report();if(career.state.dispatch.onDuty){const c=dispatchChapters[career.state.dispatch.chapter];announce(c.tag+'. '+c.title+'. '+c.description)}closeMenu();if(frame)render(frame)};
 answer.addEventListener('click',choose);report();
 function ready(){intro.hidden=false;clearTimeout(timer);timer=window.setTimeout(()=>intro.hidden=true,1800)}
 function notice(text:string){announce(text)}
 function render(f:PatrolStoryFrame){
  frame=f;const now=performance.now();career.campaign.step(f,now);const campaign=career.campaign.view();const c=campaign.record.onDuty;campaignUI.sync(f,campaign);if(!c)career.dispatch.step(f,now);
  const {record:r,target,instruction,progress:walk}=career.dispatch.view(),chapter=dispatchChapters[r.chapter];
  const hp=Math.min(100,Math.max(0,Math.round(f.armor)));if(hp!==health){health=hp;meter.style.transform='scaleX('+hp/100+')';armor.setAttribute('aria-valuenow',''+hp);armor.dataset.critical=String(hp<=28);txt(hull,''+hp)}
  if(lastChapter!==r.chapter){lastChapter=r.chapter;announce(chapter.title+'. '+chapter.description);if(r.chapter===4)endedAt=now;report()}
  if(q<HTMLDialogElement>('.dw-manual').open)report();
  const distress=f.care.incidents.find(v=>v.id===f.care.near);
  const aid=!!distress&&!c,ending=endedAt>0&&now-endedAt<9500;
  let tracked:Guide|undefined=c?campaign.target:target;
  card.hidden=!(aid||r.onDuty||ending||c);marker.hidden=true;card.dataset.storyActor=tracked?.id??'';card.dataset.storyKind=tracked?.kind??'';card.dataset.actor='';card.dataset.campaignStage=c?campaign.record.stage:'';card.dataset.campaignAct=c?String(campaign.record.act+1):'';card.dataset.wave=c?String(campaign.record.wave+1):'';card.dataset.waves=c?String(campaign.waves):'';card.dataset.queued=c?String(campaign.queued):'';card.dataset.liveContacts=c?String(campaign.activeCount):'';card.dataset.difficulty=c?campaign.difficulty:'';worldPin.hidden=true;bossHud.hidden=true;const physical=c?campaign.worldGoal:undefined,worldBearing=q('.dp-world-bearing');worldBearing.hidden=!physical;card.dataset.worldObjective=physical?.label??'';if(physical){const p=physical.position,d=Math.round(Math.hypot(p.x-f.player.x,p.z-f.player.z));txt(worldBearing,'WORLD TARGET / '+headingTo(f.player,p)+' '+d+' m');if(f.camera&&!f.paused&&tracked?.label!==physical.label){const pt=screenPoint({...p,y:p.y+.55},f.camera);if(pt&&d>3.6){worldPin.hidden=false;worldPin.style.left=pt.u*100+'%';worldPin.style.top=pt.v*100+'%'}}}
  if(c&&campaign.difficulty==='extreme'){const spec=career.campaign.encounter(),boss=f.air.units.find(a=>a.hp>0&&assignedEnemy(spec,a.id)?.kind==='gunship');if(boss){bossHud.hidden=false;
    const cfg=boss as typeof boss&{phaseIndex?:number;pattern?:string;charge?:number};
    txt(bossHud.querySelector('small')!,'The Regent  ·  '+(['I','II','III'][(cfg.phaseIndex??1)-1]));
    const ph=cfg.pattern==='rupture'&&cfg.charge?['warning','Lift off or evade']:phaseName(boss),phaseText=bossHud.querySelector<HTMLElement>('.dp-boss-phase')!;phaseText.hidden=!ph;bossHud.dataset.phase=ph?.[0]??'';if(ph)txt(phaseText,ph[1]);txt(bossHud.querySelector('b')!,Math.round(boss.hp)+' / '+Math.round(boss.maxHp??boss.hp));(bossHud.querySelector('i span') as HTMLElement).style.transform='scaleX('+Math.max(0,Math.min(1,boss.hp/(boss.maxHp??boss.hp)))+')'}}
  const difficulty=q('.dp-difficulty'),roster=q('.dp-roster');difficulty.hidden=!c;roster.hidden=!c||!campaign.roster.length;
  if(c){txt(difficulty,'THREAT LEVEL / '+campaign.difficulty.toUpperCase());if(!roster.hidden){const sig=campaign.roster.map(r=>r.kind+':'+r.remaining+'/'+r.total).join('|');if(roster.dataset.signature!==sig){roster.dataset.signature=sig;roster.replaceChildren(...campaign.roster.map(r=>{const e=document.createElement('span');e.dataset.kind=r.kind;e.dataset.remaining=String(r.remaining);e.dataset.total=String(r.total);e.dataset.cleared=String(r.remaining===0);e.textContent=ENCOUNTER_SHORT[r.kind]+' '+r.remaining+'/'+r.total;e.title=encounterName(r.kind)+' remaining';return e}))}}}
  const count=q('.dp-contact-count'),contactMeter=q('.dp-contact-meter'),phaseText=q('.dp-phase');phaseText.hidden=true;count.hidden=!c||campaign.record.stage==='transit';contactMeter.hidden=true;count.hidden=true;const objectives=q('.dp-battle-objectives');objectives.hidden=!c||!campaign.objectives.length;if(!objectives.hidden){const rows=campaign.objectives.map(x=>({label:x.goal.label,kind:x.goal.kind,passed:x.passed,text:(x.passed?'✓ ':'')+x.goal.label+': '+(x.goal.kind==='road'?x.roadDepth.toFixed(2)+' m fractured':x.structure+'/'+x.goal.pieces+' parts · '+x.causal+'/'+x.goal.support+' support')}));const sig=JSON.stringify(rows);if(objectives.dataset.signature!==sig){objectives.dataset.signature=sig;objectives.replaceChildren(...rows.map(r=>{const row=document.createElement('span');row.dataset.objectiveLabel=r.label;row.dataset.objectiveKind=r.kind;row.dataset.objectivePassed=String(r.passed);row.textContent=r.text;return row}))}}if(!count.hidden)txt(count,'WING '+(campaign.record.wave+1)+'/'+campaign.waves+' · '+campaign.neutralized+'/'+campaign.contacts+' down · '+campaign.score.toLocaleString('en-US')+' pts');
  if(card.hidden){progress.hidden=true;return}
  const assist=aid&&distress!;
  const activeAct=CAMPAIGN_ACTS[campaign.record.act];
  const unmet=campaign.objectives.find(x=>!x.passed);
  const sheet:{tag:string;title:string;copy:string}=c?{tag:activeAct.number+' / '+activeAct.district,title:campaign.record.stage==='transit'?'Reach '+activeAct.district:campaign.record.stage==='break'?(activeAct.id==='waterfront'?'Deny landing zone':unmet?.goal.kind==='road'?'Fracture marked road':'Collapse marked stronghold'):campaign.neutralized>=campaign.contacts?'Secure the district':(activeAct.id==='waterfront'&&campaign.record.wave===campaign.waves-1?'Defeat the Regent  ':'Defeat hostiles  ')+campaign.neutralized+'/'+campaign.contacts,copy:campaign.record.stage==='break'?'Hold Q, aim and release':campaign.record.stage==='secure'&&campaign.queued>0&&campaign.activeCount===0?'Reinforcements arriving':''}:{tag:chapter.tag,title:chapter.title,copy:instruction||chapter.description};
  if(assist){
   const i=assist,kind=i.kind==='rescue'?'person':'vehicle';sheet.tag='CIVIL RESPONSE / IN REACH';sheet.title=kind==='person'?'Civilian needs you':'Vehicle disabled';
   sheet.copy=f.care.working?'Keep holding E. Stay close.':'Hold E to '+(kind==='person'?'give aid.':'restore the vehicle.');
   tracked={kind,id:i.id,position:{x:i.point[0],y:i.point[1],z:i.point[2]},label:kind==='person'?'Civilian':'Vehicle'};
  }else if(ending&&!c){sheet.tag='DISPATCH CLOSED';sheet.title='The crossing is open';sheet.copy='The late shift is moving again. Free patrol continues.'}
  txt(label,sheet.tag);txt(title,sheet.title);txt(copy,sheet.copy);
  const frac=!c&&f.care.working?f.care.progress:!aid&&c?campaign.progress:!aid&&r.chapter===3?walk:0;progress.hidden=!c&&frac<=0||c&&campaign.record.stage==='transit';bar.style.transform='scaleX('+Math.max(0,Math.min(1,frac))+')';
  if(!tracked){txt(bearing,'');return}
  card.dataset.actor=tracked.id??'';
  if(c&&tracked.kind==='air'){const unit=f.air.units.find(x=>x.id===tracked!.id);if(unit){const kind=assignedEnemy(career.campaign.encounter(),unit.id)?.kind??'drone',ph=phaseName(unit),bossFocus=kind==='gunship'&&!bossHud.hidden;phaseText.hidden=!ph||bossFocus;phaseText.dataset.phase=ph?.[0]??'';if(ph)txt(phaseText,ph[1]);contactMeter.hidden=bossFocus;count.hidden=bossFocus;contactMeter.firstElementChild!.setAttribute('style','transform:scaleX('+Math.max(0,Math.min(1,unit.hp/(unit.maxHp??100)))+')');txt(count,ENCOUNTER_SHORT[kind]);count.dataset.hp=String(Math.round(unit.hp));count.dataset.maxHp=String(Math.round(unit.maxHp??100));}}
  const pt=tracked.position,dist=Math.hypot(pt.x-f.player.x,pt.y-f.player.y,pt.z-f.player.z);
  txt(bearing,c?Math.round(dist)+' m '+headingTo(f.player,pt):Math.round(dist)+' m '+headingTo(f.player,pt));
  if(f.camera&&!f.paused){
   const screen=screenPoint({x:pt.x,y:pt.y+(tracked.kind==='air'?1.1:tracked.kind==='site'?1.0:1.8),z:pt.z},f.camera);
   if(screen&&dist>3.6){marker.hidden=false;marker.dataset.kind=tracked.kind;marker.style.left=(screen.u*100)+'%';marker.style.top=(screen.v*100)+'%'}
  }
 }
 return {ready,notice,render,report,dispose(){campaignUI.dispose();clearTimeout(timer);answer.removeEventListener('click',choose);for(const e of [card,marker,worldPin,bossHud,armor,intro,live,dispatch,tab,dossier])e.remove();delete el.dataset.patrol}};
}



type CampaignView=ReturnType<PatrolCareer['campaign']['view']>;
function createCampaignUI(el:HTMLElement,dossier:HTMLElement,career:PatrolCareer,closeMenu:()=>void,openDispatch:()=>void,onRecover?:()=>boolean,onRestart?:()=>void){
 const group=document.createElement('section');group.className='dp-covenant';group.dataset.campaignTab='yes';
 group.innerHTML='<header><small>CAMPAIGN / THREE SIEGES + FINALE</small><h3>The Iron Covenant</h3><p>The Regent has turned the city’s avenues into landing strips. Break his three siege lines and bring down his carrier at the waterfront. Keep fire away from civilians and traffic to earn the City Protector rank.</p></header><div class="dp-escalation"><span>EASY</span><i></i><span>MEDIUM</span><i></i><span>HARD</span><i></i><span>EXTREME</span></div><ol class="dp-acts"></ol><div class="dp-covenant-result" hidden></div><div class="dp-dispatch-live" hidden><small>Current battle</small><p></p></div><div class="dp-campaign-actions"><button type="button" class="dp-campaign-choice">Begin The Iron Covenant</button><button type="button" class="dp-campaign-restart" hidden>Restart story / reset district</button><small class="dp-campaign-note"></small></div>';
 const acts=group.querySelector('ol')!,results=group.querySelector<HTMLElement>('.dp-covenant-result')!,choice=group.querySelector<HTMLButtonElement>('.dp-campaign-choice')!,note=group.querySelector<HTMLElement>('.dp-campaign-note')!;
 for(const a of CAMPAIGN_ACTS){
  const li=document.createElement('li');li.innerHTML='<span class="dp-act-n"></span><div><small></small><b></b><p></p></div><strong></strong>';
  txt(li.querySelector('.dp-act-n')!,a.number);txt(li.querySelector('small')!,a.difficulty.toUpperCase()+' / '+a.district);li.dataset.difficulty=a.difficulty;txt(li.querySelector('b')!,a.name);txt(li.querySelector('p')!,a.signal);txt(li.querySelector('strong')!,contactCount(a)+' CONTACTS');acts.appendChild(li);
 }
 dossier.prepend(group);
 const compass=document.createElement('div');compass.className='dp-compass';compass.hidden=true;compass.innerHTML='<span class="dp-azimuth"></span><i></i><b class="dp-compass-target"></b>';
 const map=document.createElement('div');map.className='dp-roadmap';map.hidden=true;map.innerHTML='<small>ROUTE RADAR <b>N ↑</b></small><svg viewBox="0 0 184 162" aria-label="North up city road map"></svg><span class="dp-map-caption">Road · sidewalk · objective</span>';
 const svg=map.querySelector('svg')!,NS='http://www.w3.org/2000/svg';
 const xy=(p:{x:number;z:number})=>({x:(p.x+70)*1.10+7,y:(p.z+94)*1.06+5});
 function circle(cls:string,r:number){const n=document.createElementNS(NS,'circle');n.setAttribute('class',cls);n.setAttribute('r',String(r));svg.appendChild(n);return n}
 function at(n:SVGElement,p:{x:number;z:number}){const q=xy(p);n.style.display='';n.setAttribute('cx',String(Math.min(177,Math.max(7,q.x))));n.setAttribute('cy',String(Math.min(155,Math.max(7,q.y))))}
 for(const [type,routes] of [['road',RADIO_ROUTES.roads],['walk',RADIO_ROUTES.walks]] as const)for(const route of routes){const path=document.createElementNS(NS,'polyline');path.setAttribute('class','dp-map-'+type);path.setAttribute('points',route.map(([x,z])=>{const q=xy({x,z});return q.x.toFixed(1)+','+q.y.toFixed(1)}).join(' '));svg.appendChild(path)}
 for(const a of CAMPAIGN_ACTS){const n=circle('dp-map-district',4);at(n,{x:a.site[0],z:a.site[2]});const l=document.createElementNS(NS,'text'),p=xy({x:a.site[0],z:a.site[2]});l.setAttribute('x',String(p.x+5));l.setAttribute('y',String(p.y-4));l.textContent=a.number;svg.appendChild(l)}
 const mark=circle('dp-map-goal',5),threats=Array.from({length:6},()=>circle('dp-map-foe',3));
 const me=document.createElementNS(NS,'path');me.setAttribute('class','dp-map-me');me.setAttribute('d','M0 -5 3.5 4 0 2 -3.5 4 Z');svg.appendChild(me);
 const banner=document.createElement('div');banner.className='dp-chapter-banner';banner.hidden=true;banner.innerHTML='<small></small><strong></strong><p></p>';
 const breach=document.createElement('div');breach.className='dp-breach';breach.hidden=true;breach.innerHTML='<small>ARMOR INTEGRITY LOST</small><strong>Not finished.</strong><p>Restore your armor and return to the people you were protecting.</p><button type="button" class="dp-recover">Y · Restore armor</button>';
 const recover=breach.querySelector<HTMLButtonElement>('button')!;
 if(!onRecover){recover.disabled=true;recover.textContent='Press T to reset district'}
 const restore=(e?:Event)=>{e?.preventDefault();e?.stopPropagation();if(onRecover?.()){breach.hidden=true;return true}return false};
 recover.addEventListener('click',restore);const recoveryKey=(e:KeyboardEvent)=>{if(e.code==='KeyY'&&!e.repeat&&!breach.hidden&&onRecover){e.preventDefault();e.stopImmediatePropagation();restore()}};window.addEventListener('keydown',recoveryKey,true);
 el.append(compass,map,banner,breach);
 let previous=career.state.campaign.stage,previousAct=career.state.campaign.act,previousWave=career.state.campaign.wave,bannerTimer=0;const restart=group.querySelector<HTMLButtonElement>('.dp-campaign-restart')!;restart.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(!onRestart)return;closeMenu();onRestart();career.campaign.restart();report()});
 const report=()=>{
  const r=career.state.campaign,view=career.campaign.view(),current=group.querySelector<HTMLElement>('.dp-dispatch-live')!;
  current.hidden=!r.onDuty;if(r.onDuty)txt(current.querySelector('p')!,view.difficulty.toUpperCase()+' / '+view.neutralized+'/'+view.contacts+' defeated. Wave '+(r.wave+1)+'/'+view.waves+' · '+view.activeCount+' active, '+view.queued+' reserve. '+view.roster.map(v=>ENCOUNTER_SHORT[v.kind]+' '+v.remaining+'/'+v.total).join(' · ')+'. '+view.objectives.map(v=>v.goal.label+': '+(v.passed?'complete':v.goal.kind==='road'?v.roadDepth.toFixed(2)+' m fractured':v.structure+'/'+v.goal.pieces+' parts, '+v.causal+'/'+v.goal.support+' supports')).join(' · ')+'. '+view.instruction);
  txt(choice,r.stage==='complete'?'Return to city':r.onDuty?'Stand down (save completed districts)':r.stage==='idle'?'Begin The Iron Covenant':'Resume The Iron Covenant');
  txt(note,r.stage==='complete'?'Patrol the city or restart the campaign.':r.onDuty?'Secure this district to save your progress.':'Optional story. Free patrol remains available. Completed districts are saved locally.');
  for(let i=0;i<acts.children.length;i++){const li=acts.children[i] as HTMLElement;li.dataset.state=i<r.results.length?'done':r.stage!=='idle'&&r.stage!=='complete'&&i===r.act?'current':'future';if(li.dataset.state==='current')li.setAttribute('aria-current','step');else li.removeAttribute('aria-current')}
  restart.hidden=r.stage!=='complete'||!onRestart;results.hidden=r.stage!=='complete';if(results.hidden){results.dataset.written='';results.innerHTML=''}group.dataset.victory=r.stage==='complete'?'yes':'no';
  if(r.stage==='complete'&&results.dataset.written!=='yes'){
   results.dataset.written='yes';results.innerHTML='<small>COVENANT FULFILLED</small><h4>The Regent has fallen.</h4><p>All four districts are secure. Return to the streets to help anyone left behind.</p><div class="dp-rank" aria-label="Campaign rank"></div><div class="dp-result-meters"></div><ul></ul>';
   const meters=results.querySelector('.dp-result-meters')!,list=results.querySelector('ul')!,sum=r.results.reduce((a,v)=>({kills:a.kills+v.neutralized,collapse:a.collapse+v.structure,score:a.score+v.score}),{kills:0,collapse:0,score:0});
   const rank=results.querySelector<HTMLElement>('.dp-rank')!;const record=serviceRank(r.results);rank.textContent=record.rank+'  ·  '+record.losses+' collateral incidents  ·  '+record.breaches+' armor recoveries';
   for(const [value,label] of [[sum.kills,'hostiles defeated'],[sum.collapse,'fortification sections down'],[sum.score.toLocaleString('en-US'),'battle points']]){const node=document.createElement('span');node.innerHTML='<b></b><small></small>';txt(node.querySelector('b')!,String(value));txt(node.querySelector('small')!,String(label));meters.appendChild(node)}
   for(let i=0;i<r.results.length;i++){const row=r.results[i],node=document.createElement('li');node.innerHTML='<b></b><span></span>';txt(node.querySelector('b')!,CAMPAIGN_ACTS[i].difficulty.toUpperCase()+' / '+CAMPAIGN_ACTS[i].district);txt(node.querySelector('span')!,row.neutralized+' down · '+row.structure+' source parts / '+row.causal+' supports lost · '+row.roadDepth.toFixed(2)+' m fracture · '+row.score+' pts');list.appendChild(node)}
  }
 };
 choice.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(career.state.campaign.stage!=='complete'){if(career.state.dispatch.onDuty)career.dispatch.action();career.campaign.action();report()}closeMenu()});
 const showBanner=(a:typeof CAMPAIGN_ACTS[number],kind:'start'|'secure'|'reinforce'|'saved')=>{
  clearTimeout(bannerTimer);txt(banner.querySelector('small')!,kind==='saved'?'DISTRICT SECURED':kind==='reinforce'?'WAVE '+(career.state.campaign.wave+1)+' / '+a.waves.length:'ACT '+a.number+' / '+a.difficulty.toUpperCase());
  txt(banner.querySelector('strong')!,kind==='start'?a.name:kind==='secure'?'Siege begins':kind==='reinforce'?'Reinforcements':a.district+' secured');
  txt(banner.querySelector('p')!,kind==='start'?a.signal:kind==='secure'?a.secure:a.resolved);
  banner.hidden=true;void banner.offsetHeight;banner.hidden=false;bannerTimer=window.setTimeout(()=>banner.hidden=true,2300);
 };
 function sync(f:PatrolStoryFrame,v:CampaignView){
  const r=v.record;breach.hidden=f.armor>0;compass.hidden=!r.onDuty;map.hidden=!r.onDuty||!!el.parentElement?.querySelector('.battle-map');
  const a=CAMPAIGN_ACTS[r.act],changed=r.stage!==previous||r.act!==previousAct||r.wave!==previousWave;
  if(changed){
    if(r.stage==='complete'){report();openDispatch()}else if(r.onDuty&&r.act>previousAct)showBanner(a,'start');else if(r.onDuty&&r.stage==='transit'&&previous==='idle')showBanner(a,'start');else if(r.onDuty&&r.stage==='secure')showBanner(a,r.act===previousAct&&r.wave>previousWave?'reinforce':'secure');
    previous=r.stage;previousAct=r.act;previousWave=r.wave;report();
  }
  if(!r.onDuty)return;
  const m=f.camera?.matrixWorldInverse.elements,yaw=m?Math.atan2(-m[2],m[10]):0;
  const cardinal=['N','NE','E','SE','S','SW','W','NW'][(Math.round(yaw/(Math.PI/4))+8)%8];
  const goal=v.target;txt(compass.querySelector('.dp-azimuth')!,cardinal);txt(compass.querySelector('.dp-compass-target')!,goal?headingTo(f.player,goal.position)+' · '+Math.round(Math.hypot(goal.position.x-f.player.x,goal.position.z-f.player.z))+' m':a.district);
  const self=xy(f.player);me.setAttribute('transform','translate('+Math.max(7,Math.min(177,self.x)).toFixed(1)+' '+Math.max(7,Math.min(155,self.y)).toFixed(1)+') rotate('+(yaw*180/Math.PI).toFixed(1)+')');
  mark.style.display=goal?'':'none';if(goal)at(mark,goal.position);
  const alive=f.air.units.filter(x=>x.hp>0);for(let i=0;i<threats.length;i++){const unit=alive[i],dot=threats[i];dot.style.display=unit?'':'none';if(unit)at(dot,{x:unit.p[0],z:unit.p[2]})}
 }
 report();
 return {report,sync,dispose(){clearTimeout(bannerTimer);window.removeEventListener('keydown',recoveryKey,true);recover.removeEventListener('click',restore);for(const n of [group,compass,map,banner,breach])n.remove()}};
}
