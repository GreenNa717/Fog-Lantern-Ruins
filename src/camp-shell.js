/** One visible mode at a time. Route state never affects the game simulation. */
export function mountCampShell(lobby) {
  const tabs=[...lobby.querySelectorAll('[data-camp-tab]')];
  const doc=lobby.ownerDocument;
  const pages=new Map(tabs.map(tab=>[tab.dataset.campTab,doc.getElementById(tab.getAttribute('aria-controls'))]));
  let current='solo';
  function show(next,{focus=false}={}){
    if(!pages.has(next))return false;
    const changed=next!==current;
    current=next;lobby.dataset.campPage=next;
    for(const tab of tabs){
      const selected=tab.dataset.campTab===next;
      tab.tabIndex=selected?0:-1;tab.setAttribute('aria-selected',String(selected));
      pages.get(tab.dataset.campTab).hidden=!selected;
      if(selected&&focus)tab.focus({preventScroll:true});
    }
    if(changed)lobby.scrollTop=0;
    return true;
  }
  for(const [i,tab] of tabs.entries()){
    tab.addEventListener('click',()=>show(tab.dataset.campTab));
    tab.addEventListener('keydown',e=>{
      const next=({ArrowLeft:(i+tabs.length-1)%tabs.length,ArrowRight:(i+1)%tabs.length,Home:0,End:tabs.length-1})[e.key];
      if(next===undefined)return;
      e.preventDefault();show(tabs[next].dataset.campTab,{focus:true});
    });
  }
  return {show};
}
