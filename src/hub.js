import './hub.css';
import {BUILDS,LEVELS,normalizeProgress,progressionStage,buildEffects,purchaseBuild,selectBuild,grantRun} from './progression.js';

export const PROGRESS_KEY='fog-lantern-v3-camp';
export const SETTINGS_KEY='fog-lantern-v3-controls';
export const DEFAULT_BINDINGS=Object.freeze({
  up:Object.freeze(['KeyW','ArrowUp']), left:Object.freeze(['KeyA','ArrowLeft']),
  down:Object.freeze(['KeyS','ArrowDown']), right:Object.freeze(['KeyD','ArrowRight']),
  attack:Object.freeze(['KeyJ']), technique:Object.freeze(['KeyK']), jump:Object.freeze(['Space']), interact:Object.freeze(['KeyE']),
  dash:Object.freeze(['ShiftLeft','ShiftRight']), skill:Object.freeze(['KeyQ']),
  bag:Object.freeze(['KeyI']), menu:Object.freeze(['Escape']),
});
const NAMES={up:'向上',left:'向左',down:'向下',right:'向右',attack:'斩击',technique:'武技',jump:'跳跃',interact:'交互',dash:'闪避',skill:'灯焰震击',bag:'行囊',menu:'远征菜单'};
const ACTIONS=Object.keys(DEFAULT_BINDINGS);
const PAGES={home:['主菜单','远征指挥台'],pause:['远征菜单','远征进行中'],progress:['成长','旅人成长'],shop:['商城','营地商城'],settings:['设置','操作设置']};
const LABEL={Space:'空格',Escape:'Esc',ShiftLeft:'左 Shift',ShiftRight:'右 Shift',ArrowUp:'↑',ArrowLeft:'←',ArrowDown:'↓',ArrowRight:'→'};
const SHORT={ShiftLeft:'Shift',ShiftRight:'Shift'};
const validCode=v=>typeof v==='string'&&/^(?:Key[A-Z]|Digit[0-9]|Numpad[0-9]|Space|ShiftLeft|ShiftRight|ArrowUp|ArrowLeft|ArrowDown|ArrowRight)$/.test(v);
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function defaults(){return Object.fromEntries(ACTIONS.map(k=>[k,[...DEFAULT_BINDINGS[k]]]));}
function parseJSON(storage,key){try{return JSON.parse(storage?.getItem(key)??'null');}catch{return null;}}
function saveJSON(storage,key,value){try{storage?.setItem(key,JSON.stringify(value));return !!storage;}catch{return false;}}
function storageOrNull(w){try{return w?.localStorage??null;}catch{return null;}}
export function normalizeSettings(value){
  const all=defaults(),proposal=value?.bindings;
  if(!proposal||typeof proposal!=='object')return {bindings:all};
  // Give every valid disjoint saved remap priority over its default slot.
  const used=new Set();
  for(const action of ACTIONS){
    const raw=proposal[action];
    const chosen=Array.isArray(raw)?[...new Set(raw)].filter(c=>validCode(c)||(action==='menu'&&c==='Escape')).slice(0,2):[];
    if(chosen.length&&chosen.every(c=>!used.has(c))){all[action]=chosen;chosen.forEach(c=>used.add(c));}
    else all[action]=null;
  }
  for(const action of ACTIONS){
    if(all[action])continue;
    const fallback=[...DEFAULT_BINDINGS[action]].filter(x=>!used.has(x));
    if(!fallback.length){
      const reserved=new Set(ACTIONS.flatMap(k=>DEFAULT_BINDINGS[k]));
      fallback.push(...['KeyH','KeyB','KeyX','KeyC','KeyK','KeyL','KeyN','KeyP','KeyU','KeyY'].filter(c=>!reserved.has(c)&&!used.has(c)).slice(0,1));
    }
    all[action]=fallback;
    fallback.forEach(c=>used.add(c));
  }
  return {bindings:all};
}
export function bindControl(settings,action,code){
  const s=normalizeSettings(settings);
  if(!ACTIONS.includes(action)||!validCode(code))return {ok:false,reason:'unsupported',settings:s};
  const conflict=ACTIONS.find(a=>a!==action&&s.bindings[a].includes(code));
  if(conflict)return {ok:false,reason:'conflict',conflict,settings:s};
  return {ok:true,settings:{bindings:{...s.bindings,[action]:[code]}}};
}
function keyName(code,short=false){return (short&&SHORT[code])||LABEL[code]||code?.replace(/^Key/,'').replace(/^Digit/,'').replace(/^Numpad/,'小键盘 ')||'未绑定';}
function makePlanTitle(v){return BUILDS[v.equipped]?.name??'游灯';}

export function mountHub({root=globalThis.document?.querySelector('#shell'),onAction=()=>{},onPauseChange=()=>{},storage}={}){
  if(!root?.ownerDocument)throw new Error('缺少游戏菜单容器。');
  if(root.querySelector('[data-fog-hub]'))throw new Error('游戏菜单已挂载。');
  const doc=root.ownerDocument,w=doc.defaultView;
  const store=storage===undefined?storageOrNull(w):storage;
  let controls=normalizeSettings(parseJSON(store,SETTINGS_KEY));
  let progress=normalizeProgress(parseJSON(store,PROGRESS_KEY));
  let menu=null,origin=null,capture=null,opener=null,blocked=[],disposed=false;
  let queue=Promise.resolve(), pending=false;
  const nav=doc.createElement('nav');
  nav.className='fog-hub-lobby';nav.setAttribute('aria-label','营地菜单');
  nav.innerHTML='<span class="fh-nav-title">营地导览 <small data-fh-glance></small></span><div class="fh-nav-links"><button type="button" data-hub-open="home">主菜单</button><button type="button" data-hub-open="progress">成长</button><button type="button" data-hub-open="shop">营地商城</button><button type="button" data-hub-open="settings">设置</button></div>';
  const utilityBar=root.querySelector('#campUtilities');
  if(utilityBar){
    nav.querySelector('.fh-nav-links').innerHTML='<button type="button" data-hub-open="progress">成长</button><button type="button" data-hub-open="shop">营地商店</button>';
    utilityBar.append(nav);
  } else {
  const entry=root.querySelector('#lobby .entry');
  if(entry)entry.insertAdjacentElement('afterend',nav);else (root.querySelector('#lobby')||root).append(nav);
  }
  const overlay=doc.createElement('div');
  overlay.className='fog-hub';overlay.dataset.fogHub='';overlay.hidden=true;
  overlay.innerHTML='<section class="fh-sheet" role="dialog" aria-modal="true" aria-labelledby="fog-hub-title"><header class="fh-header"><div><span class="fh-kicker">灰苔档案 · CAMP JOURNAL</span><h2 id="fog-hub-title" tabindex="-1"></h2></div><button type="button" data-hub-action="close" class="fh-close" aria-label="关闭菜单">×</button></header><nav class="fh-tabs" aria-label="营地功能"></nav><div class="fh-content"></div><p role="status" aria-live="polite" class="fh-notice"></p></section>';
  root.append(overlay);
  const sheet=overlay.querySelector('.fh-sheet'),title=overlay.querySelector('h2'),tabs=overlay.querySelector('.fh-tabs');
  const content=overlay.querySelector('.fh-content'),notice=overlay.querySelector('.fh-notice'),glance=nav.querySelector('[data-fh-glance]');

  function refresh(){
    const p=parseJSON(store,PROGRESS_KEY);
    if(p)progress=normalizeProgress(p);
    const s=parseJSON(store,SETTINGS_KEY);
    if(s)controls=normalizeSettings(s);
  }
  function badge(){
    const st=progressionStage(progress);
    glance.textContent='Lv. '+st.level+' · '+makePlanTitle(progress)+' · '+progress.coins+' 雾币';
  }
  function showNotice(s=''){notice.textContent=s;}
  function focusTitle(){try{title.focus({preventScroll:true});}catch{title.focus();}}
  function pathCard(id,mode){
    const b=BUILDS[id],owned=progress.owned.includes(id),selected=progress.equipped===id;
    let cta='';
    if (mode==='shop'&&!owned) {
      cta='<button class="fh-btn fh-gold" type="button" data-buy-build="'+id+'"'+(progress.coins<b.cost||pending?' disabled':'')+'>'+b.cost+' 雾币购买</button>';
      if(progress.coins<b.cost)cta+='<small class="fh-reason">还差 '+(b.cost-progress.coins)+' 雾币</small>';
    } else if(owned) {
      cta=selected?'<span class="fh-tag fh-active">当前流派</span>':'<button class="fh-btn" type="button" data-equip-build="'+id+'"'+(pending?' disabled':'')+'>下次远征装备</button>';
    } else cta='<button class="fh-btn" type="button" data-hub-page="shop">去商城 · '+b.cost+' 雾币</button>';
    return '<article class="fh-build'+(selected?' active':'')+'"><div class="fh-emblem" aria-hidden="true">'+b.symbol+'</div><div><h3>'+b.name+'</h3><small>'+b.style+'</small><p>'+b.hint+'</p></div><div class="fh-buy">'+cta+'</div></article>';
  }
  function buildCards(page){return Object.keys(BUILDS).map(id=>pathCard(id,page)).join('');}
  function feeHint(){return '<aside class="fh-note"><strong>仅限游戏内雾币</strong><p>击败小怪或通关单人远征会获得雾币和经验；每次通关额外获得 18 雾币；未通关时已击败的怪物也计入奖励。这里没有充值、抽奖或真实支付。流派与等级加成从下一次单人远征生效，不改变联机数值。</p></aside>';}
  function render(){
    if(!menu||disposed)return;
    const currentTab=origin==='pause'&&['home','pause'].includes(menu)?'pause':menu;
    title.textContent=PAGES[menu][1];
    tabs.innerHTML=[origin==='pause'?'pause':'home','progress','shop','settings'].map(m=>'<button type="button" data-hub-page="'+m+'"'+(m===currentTab?' aria-current="page"':'')+'>'+PAGES[m][0]+'</button>').join('');
    if(menu==='home'||menu==='pause'){
      const st=progressionStage(progress);
      content.innerHTML='<div class="fh-intro"><span class="fh-chapter">ARCHIVE 10</span><h3>'+ (menu==='pause'?'深雾歇脚':'回到沉灯营地')+'</h3><p>'+ (menu==='pause'?'检查操作和营地装备。单人模式会暂停，联机队友的远征继续。':'决定下一次远征的流派、检查键位，或翻阅旅人生涯。')+'</p><div class="fh-metrics"><span><b>Lv. '+st.level+'</b> '+st.current.label+'</span><span><b>'+progress.coins+'</b> 雾币</span><span><b>'+makePlanTitle(progress)+'</b> 当前流派</span></div></div><div class="fh-tiles"><button class="fh-btn fh-gold" type="button" data-hub-action="'+(menu==='pause'?'resume':'solo')+'">'+(menu==='pause'?'继续远征':'按大厅选择出发')+'</button><button class="fh-btn" type="button" data-hub-page="progress">查看成长路线</button><button class="fh-btn" type="button" data-hub-page="shop">前往营地商城</button><button class="fh-btn" type="button" data-hub-page="settings">调整操作</button></div>'+(menu==='pause'?'<div class="fh-foot"><button type="button" class="fh-btn" data-hub-action="leave">结束本局，返回营地</button></div>':'');
    } else if(menu==='progress'){
      const st=progressionStage(progress);
      const perks=['起始状态','体力上限 +6','攻击 +2','体力上限再 +4','攻击再 +2','体力上限再 +4'];
      const guide='<div class="fh-section-title"><div><small>VERTICAL PROGRESSION</small><h3>纵向成长 · 等级</h3></div><span class="fh-tag">Lv. '+st.level+'</span></div>';
      content.innerHTML=guide+'<p class="fh-copy">通过单人远征经验永久提高基础体力和攻击。当前 '+progress.xp+' 经验'+(st.next?' · 再 '+st.needed+' 经验升级。':' · 已达到最高等级。')+'</p><progress class="fh-meter" aria-label="等级经验进度" max="1" value="'+st.fraction+'"></progress><ol class="fh-track">'+LEVELS.map((l,i)=>'<li'+(i<st.level?' class="done"':'')+'><span>Lv.'+(i+1)+'</span><b>'+l.label+'</b><small>'+perks[i]+' · '+l.xp+' XP</small></li>').join('')+'</ol><div class="fh-section-title"><div><small>HORIZONTAL BUILDS</small><h3>横向路线 · 选择流派</h3></div><span class="fh-tag">'+progress.owned.length+'/4</span></div><p class="fh-copy">逐风、护火、炽灯各有取舍，不是顺序升级。可随时切换已解锁路线，下次单人远征生效。</p><div class="fh-build-list">'+buildCards('progress')+'</div>';
    } else if(menu==='shop'){
      content.innerHTML='<div class="fh-section-title"><div><small>LANTERN EXCHANGE</small><h3>营地教习 · 流派训练</h3></div><span class="fh-tag fh-gilded">'+progress.coins+' 雾币</span></div><p class="fh-copy">永久解锁；购买不会自动替换当前流派。</p><div class="fh-build-list">'+buildCards('shop')+'</div>'+feeHint();
    } else if(menu==='settings'){
      content.innerHTML='<div class="fh-section-title"><div><small>INPUT & DISPLAY</small><h3>键盘与触屏</h3></div><span class="fh-tag">本机保存</span></div><p class="fh-copy">点一项后按新键。按 Esc 取消，冲突时保留旧键。武技：地面是蓄力重斩，闪避后是突刺，跳起后是落地震斩。触屏用「重斩／突刺／坠斩」键，鼠标左键仍用于普通斩击。</p><div class="fh-bind-grid">'+ACTIONS.map(a=>'<div class="fh-binding"><span>'+NAMES[a]+'</span><button type="button" class="fh-key'+(capture===a?' capturing':'')+'" data-bind-action="'+a+'" aria-label="改键：'+NAMES[a]+'"><span>'+ (capture===a?'请按新键':controls.bindings[a].map(x=>esc(keyName(x))).join(' / '))+'</span><small>'+ (capture===a?'Esc 取消':'改键')+'</small></button></div>').join('')+'</div><div class="fh-settings-actions"><button type="button" class="fh-btn" data-hub-action="reset-bindings">恢复默认键位</button>'+ (origin==='pause'?'<button type="button" class="fh-btn" data-hub-action="toggle-audio">切换声音</button><button type="button" class="fh-btn" data-hub-action="toggle-graphics">切换 2D／3D</button>':'')+'</div>';
    }
    badge();
  }
  function blockFollowing(){
    blocked=Array.from(root.children).filter(n=>n!==overlay);
    blocked=blocked.map(n=>[n,n.inert]);for(const [n] of blocked)n.inert=true;
  }
  function open(page='home'){
    if(disposed||!Object.hasOwn(PAGES,page))return;
    if(!menu){origin=page==='pause'||!!root.querySelector('#hud:not(.hidden)')?'pause':'home';opener=doc.activeElement;blockFollowing();}
    menu=page;capture=null;overlay.hidden=false;refresh();showNotice();render();sheet.scrollTop=0;focusTitle();onPauseChange(true,page);
  }
  function close(){
    if(!menu)return;
    menu=null;origin=null;capture=null;overlay.hidden=true;
    for(const [n,state] of blocked)n.inert=state;blocked=[];
    if(opener?.isConnected)opener.focus({preventScroll:true});
    opener=null;onPauseChange(false,null);
  }
  async function mutate(op){
    const work=async()=>{
      if(disposed)return {ok:false,reason:'disposed'};
      refresh();
      const result=op(progress);
      if(result.ok){
        // One state write commits both the balance and its purchased entitlement.
        progress=normalizeProgress(result.profile);
        result.saved=saveJSON(store,PROGRESS_KEY,progress);
      }
      badge();
      return result;
    };
    // Web Locks serializes purchases across tabs within the same browser storage partition.
    const execute=()=>w?.navigator?.locks?.request?w.navigator.locks.request('fog-lantern-v3-camp-write',work):work();
    const job=queue.then(execute);
    queue=job.catch(()=>{});
    return job;
  }
  async function shopAction(type,id){
    if(pending)return;
    pending=true;
    try{
      const result=await mutate(p=>type==='buy'?purchaseBuild(p,id):selectBuild(p,id));
      showNotice(result.ok?(type==='buy'?'已解锁「'+BUILDS[id].name+'」，可以选择装备。':'已选择「'+BUILDS[id].name+'」，下次单人远征生效。')+(result.saved?'':' 当前浏览器无法保存，仅本次打开生效。'):result.reason==='funds'?'雾币不足。完成单人远征后可获得雾币。':'该流派当前无法操作。');
    }catch{showNotice('未能保存此次变更，请稍后再试。');}
    finally {pending=false;if(menu)render();}
  }
  function bindingLabel(action){
    const v=controls.bindings[action]??[];
    return [...new Set(v.map(x=>keyName(x,true)))].join('/');
  }
  function matches(action,event){
    return !menu&&!event?.defaultPrevented&&!event?.isComposing&&!event?.ctrlKey&&!event?.metaKey&&!event?.altKey && Boolean(controls.bindings[action]?.includes(event?.code));
  }
  function navClick(e){const b=e.target.closest?.('[data-hub-open]');if(b)open(b.dataset.hubOpen);}
  function overlayClick(e){
    if(e.target===overlay){close();return;}
    const b=e.target.closest?.('button');
    if(!b||b.disabled)return;
    if(b.dataset.hubPage){open(b.dataset.hubPage);return;}
    if(b.dataset.buyBuild){void shopAction('buy',b.dataset.buyBuild);return;}
    if(b.dataset.equipBuild){void shopAction('equip',b.dataset.equipBuild);return;}
    if(b.dataset.bindAction){
      capture=b.dataset.bindAction;showNotice('正在为「'+NAMES[capture]+'」选择新键。');
      render();content.querySelector('[data-bind-action="'+capture+'"]')?.focus();
      return;
    }
    const op=b.dataset.hubAction;
    if(op==='reset-bindings'){
      capture=null;controls={bindings:defaults()};saveJSON(store,SETTINGS_KEY,controls);
      render();showNotice('已恢复默认键位。');content.querySelector('[data-hub-action="reset-bindings"]')?.focus();return;
    }
    if(op==='close')close();
    else if(op){if(['resume','solo','leave'].includes(op))close();onAction(op);}
  }
  function keydown(e){
    if(!menu)return;
    if(capture){
      e.preventDefault();e.stopImmediatePropagation();
      if(e.repeat||e.isComposing)return;
      const action=capture;
      if(e.code==='Escape'){capture=null;showNotice('已取消改键。');render();content.querySelector('[data-bind-action="'+action+'"]')?.focus();return;}
      if(e.altKey||e.ctrlKey||e.metaKey){showNotice('请按单个可用按键，不要使用系统快捷键。');return;}
      const b=bindControl(controls,action,e.code);
      if(!b.ok){showNotice(b.reason==='conflict'?'「'+keyName(e.code)+'」已用于'+NAMES[b.conflict]+'，请选择别的键。':'此键不能用于游戏。请用字母、数字、方向键、空格或 Shift。');return;}
      controls=b.settings;const saved=saveJSON(store,SETTINGS_KEY,controls);
      capture=null;render();
      showNotice(NAMES[action]+'已改为「'+keyName(e.code)+'」。'+(saved?'':'当前浏览器无法保存，关闭页面后将恢复默认。'));
      content.querySelector('[data-bind-action="'+action+'"]')?.focus();
      return;
    }
    if(e.code==='Escape'||(controls.bindings.menu.includes(e.code)&&!e.ctrlKey&&!e.metaKey&&!e.altKey)){
      e.preventDefault();e.stopImmediatePropagation();close();return;
    }
    if(e.code==='Tab'){
      const nodes=Array.from(sheet.querySelectorAll('button:not([disabled]),[href],[tabindex="0"]'));
      if(!nodes.length)return;
      const first=nodes[0],last=nodes.at(-1),at=doc.activeElement;
      if(e.shiftKey&&(at===first||!nodes.includes(at))){e.preventDefault();last.focus();}
      else if(!e.shiftKey&&(at===last||!nodes.includes(at))){e.preventDefault();first.focus();}
    }
  }
  function storageChanged(e){if(e.key===PROGRESS_KEY||e.key===SETTINGS_KEY){refresh();badge();if(menu&&!capture)render();}}
  nav.addEventListener('click',navClick);overlay.addEventListener('click',overlayClick);
  doc.addEventListener('keydown',keydown,true);w?.addEventListener('storage',storageChanged);
  badge();
  return {
    open,close,isOpen:()=>menu!==null,
    settings:()=>({bindings:Object.fromEntries(ACTIONS.map(a=>[a,[...controls.bindings[a]]]))}),
    profile:()=>normalizeProgress(progress),
    equipBuild:id=>mutate(p=>selectBuild(p,id)),
    awardRun:run=>mutate(p=>grantRun(p,run)),
    getBuild:()=>buildEffects(progress),
    bindingLabel,matches,
    destroy(){if(disposed)return;close();disposed=true;doc.removeEventListener('keydown',keydown,true);w?.removeEventListener('storage',storageChanged);nav.remove();overlay.remove();}
  };
}
