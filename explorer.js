/* ── Radical Explorer — explorer.js ──
   Bug fix #6: clicking same kanji/radical again highlights existing panel
   instead of opening a duplicate.
── */
const RADICAL_CHARS={"Ground":"一","Two":"二","Person":"人","Leg":"儿","Enter":"入","Hat":"亠","Mouth":"口","Sun":"日","Moon":"月","Tree":"木","Water":"水","Fire":"火","Earth":"土","Metal":"金","Mountain":"山","River":"川","Door":"門","Eye":"目","Hand":"手","Heart":"心","Power":"力","Woman":"女","Child":"子","Field":"田","Stone":"石","Rice":"米","Foot":"足","Sword":"刀","Arrow":"矢","Bow":"弓","Big":"大","Small":"小","Middle":"中","Above":"上","Below":"下","King":"王","Shell":"貝","Insect":"虫","Fish":"魚","Bird":"鳥","Grass":"草","Rain":"雨","Wind":"風","Cloud":"雲","Bamboo":"竹","Thread":"糸","Ear":"耳","Nose":"鼻","Bone":"骨","Meat":"肉","Skin":"皮","Hair":"毛","Tooth":"歯","Tongue":"舌","Father":"父","Mother":"母","Friend":"友","Heaven":"天","Spirit":"気","Life":"生","Death":"死","Old":"老","Book":"本","Forest":"森","Spring":"春","Summer":"夏","Autumn":"秋","Winter":"冬","White":"白","Black":"黒","Red":"赤","Blue":"青","Long":"長","High":"高","Morning":"朝","Evening":"夕","Night":"夜","East":"東","West":"西","South":"南","North":"北","Town":"町","Village":"村","Country":"国","Island":"島","Sea":"海","Lake":"湖","Gold":"金","Silver":"銀","Iron":"鉄","Flower":"花","Leaf":"葉","Cow":"牛","Horse":"馬","Sheep":"羊","Dog":"犬","Pig":"豚","Tiger":"虎","Dragon":"龍","Snake":"蛇","Ice":"冫","Knife":"刂","Cross":"十","Soil":"土","Scholar":"士","Go":"行","Stop":"止","Roof":"宀","Inch":"寸","Work":"工","Self":"己","Text":"文","Square":"方","Lack":"欠","Weapon":"殳","Steam":"气","Claw":"爪","Slice":"片","Dark":"玄","Sweet":"甘","Sick":"疒","Spear":"矛","Grain":"禾","Cave":"穴","Stand":"立","Feather":"羽","Boat":"舟","Color":"色","Blood":"血","Clothes":"衣","See":"見","Horn":"角","Word":"言","Valley":"谷","Beans":"豆","Run":"走","Body":"身","Cart":"車","Gate":"門","Sound":"音","Head":"頁","Fly":"飛","Eat":"食","Ghost":"鬼","Deer":"鹿","Rat":"鼠","Person2":"亻","Grass2":"艹","Heart2":"忄","Hand2":"扌","Water2":"氵","Fire2":"灬"};

let panels=[], nextPanelId=1;

function explorerOpen(char) {
  panels=[{type:'kanji',value:char,id:nextPanelId++}];
  renderAllPanels();
}

/* Fix #6: check for duplicate before pushing */
function pushKanjiPanel(char) {
  const existing = panels.findIndex(p => p.type==='kanji' && p.value===char);
  if (existing !== -1) { flashPanel(existing); return; }
  panels.push({type:'kanji',value:char,id:nextPanelId++});
  renderAllPanels(); scrollRight();
}
function pushRadicalPanel(radical) {
  const existing = panels.findIndex(p => p.type==='radical' && p.value===radical);
  if (existing !== -1) { flashPanel(existing); return; }
  panels.push({type:'radical',value:radical,id:nextPanelId++});
  renderAllPanels(); scrollRight();
}

function flashPanel(index) {
  /* scroll to it, flash highlight */
  scrollRight();
  const chain=document.getElementById('explorerChain');
  if (!chain) return;
  const panelEls=chain.querySelectorAll('.explorer-panel');
  const el=panelEls[index];
  if (!el) return;
  // Scroll the known chain container directly, scoped explicitly rather
  // than relying on scrollIntoView's automatic ancestor walk.
  chain.scrollTo({
    left: el.offsetLeft - (chain.clientWidth - el.clientWidth) / 2,
    behavior: 'smooth'
  });
  el.classList.add('panel-flash');
  setTimeout(()=>el.classList.remove('panel-flash'),900);
}

function closePanel(id) {
  panels=panels.filter(p=>p.id!==id); renderAllPanels();
}

function renderAllPanels() {
  const chain=document.getElementById('explorerChain'); if(!chain) return;
  chain.innerHTML='';
  if (!panels.length) {
    chain.innerHTML='<div class="explorer-empty">Select a kanji to explore its radical connections →</div>';
    return;
  }
  panels.forEach(p => chain.appendChild(p.type==='kanji' ? buildKanjiPanel(p) : buildRadicalPanel(p)));
}
function scrollRight() {
  requestAnimationFrame(()=>{ const c=document.getElementById('explorerChain'); if(c) c.scrollLeft=c.scrollWidth; });
}

function buildKanjiPanel(pd) {
  const char=pd.value, data=KANJI_DATA.find(k=>k.k===char);
  const panel=document.createElement('div'); panel.className='explorer-panel';
  const cb=document.createElement('button'); cb.className='exp-panel-close'; cb.textContent='✕'; cb.onclick=()=>closePanel(pd.id); panel.appendChild(cb);
  if (!data) { panel.innerHTML+=`<div class="exp-empty">No data for ${char}</div>`; return panel; }

  const on=(data.on||[]).join('、')||'—', kun=(data.kun||[]).join('、')||'—';
  const hdr=document.createElement('div'); hdr.className='exp-header';
  hdr.innerHTML=`<div class="exp-kanji">${char}</div><div class="exp-info"><div class="exp-meaning">${(data.m||[]).join(' · ')||'—'}</div><div class="exp-readings"><span class="exp-rdg-label">音</span><span class="exp-rdg">${on}</span><span class="exp-rdg-label" style="margin-left:6px">訓</span><span class="exp-rdg">${kun}</span></div><div class="exp-pills"><span class="meta-pill level">N${data.l}</span>${data.s?`<span class="meta-pill">${data.s}画</span>`:''}</div><button class="exp-add-btn" onclick="explorerAddToFamily('${char}')">+ add to family</button></div>`;
  panel.appendChild(hdr);

  if ((data.r||[]).length) {
    const sec=document.createElement('div'); sec.className='exp-section';
    sec.innerHTML='<div class="exp-section-label">Radicals <span class="exp-section-hint">· click to browse all kanji using it</span></div>';
    const list=document.createElement('div'); list.className='exp-radical-list';
    (data.r||[]).forEach(rad => {
      const ch=RADICAL_CHARS[rad]||'';
      const cnt=KANJI_DATA.filter(k=>k.k!==char&&(k.r||[]).includes(rad)).length;
      const pill=document.createElement('div'); pill.className='exp-radical-pill';
      if (ch) pill.innerHTML=`<span class="rad-pill-char">${ch}</span><span class="rad-pill-name">${rad}</span><span class="rad-pill-count">${cnt}</span>`;
      else    pill.innerHTML=`<span class="rad-pill-name">${rad}</span><span class="rad-pill-nochar">no glyph</span><span class="rad-pill-count">${cnt}</span>`;
      pill.onclick=()=>pushRadicalPanel(rad);
      list.appendChild(pill);
    });
    sec.appendChild(list); panel.appendChild(sec);
  }

  const related=getRelated(char,data.r||[]);
  const relSec=document.createElement('div'); relSec.className='exp-section';
  relSec.innerHTML='<div class="exp-section-label">Related kanji <span class="exp-section-hint">· shared radicals</span></div>';
  if (related.length) {
    const grid=document.createElement('div'); grid.className='exp-related-grid';
    related.forEach(({k,shared})=>{ const card=document.createElement('div'); card.className='exp-rel-card'; card.innerHTML=`<span class="exp-rel-kanji">${k.k}</span><span class="exp-rel-meaning">${(k.m||['?'])[0]}</span><span class="exp-rel-shared">${shared.join('·')}</span>`; card.onclick=()=>pushKanjiPanel(k.k); grid.appendChild(card); });
    relSec.appendChild(grid);
  } else relSec.innerHTML+='<div class="exp-empty" style="padding:7px 0">No related kanji found</div>';
  panel.appendChild(relSec);
  return panel;
}

function buildRadicalPanel(pd) {
  const radical=pd.value, ch=RADICAL_CHARS[radical]||'';
  const kanji=KANJI_DATA.filter(k=>(k.r||[]).includes(radical));
  const panel=document.createElement('div'); panel.className='explorer-panel';
  const cb=document.createElement('button'); cb.className='exp-panel-close'; cb.textContent='✕'; cb.onclick=()=>closePanel(pd.id); panel.appendChild(cb);
  const hdr=document.createElement('div'); hdr.className='exp-header exp-radical-header';
  hdr.innerHTML=`<div class="exp-radical-title">${ch?`<div class="rad-display">${ch}</div>`:''}<div class="rad-info"><div class="rad-name-text">${radical}</div><div class="rad-sub">Radical · ${kanji.length} kanji</div></div></div>`;
  panel.appendChild(hdr);
  const sec=document.createElement('div'); sec.className='exp-section';
  sec.innerHTML='<div class="exp-section-label">All kanji with this radical</div>';
  [5,4,3,2,1].forEach(lvl => {
    const grp=kanji.filter(k=>k.l===lvl); if(!grp.length) return;
    const gDiv=document.createElement('div'); gDiv.className='exp-level-group'; gDiv.innerHTML=`<div class="exp-level-label">N${lvl}</div>`;
    const grid=document.createElement('div'); grid.className='exp-related-grid';
    grp.forEach(k=>{ const card=document.createElement('div'); card.className='exp-rel-card'; card.innerHTML=`<span class="exp-rel-kanji">${k.k}</span><span class="exp-rel-meaning">${(k.m||['?'])[0]}</span>`; card.onclick=()=>pushKanjiPanel(k.k); grid.appendChild(card); });
    gDiv.appendChild(grid); sec.appendChild(gDiv);
  });
  panel.appendChild(sec);
  return panel;
}

function getRelated(char,radicals) {
  if (!radicals.length) return [];
  const rs=new Set(radicals);
  return KANJI_DATA.filter(k=>k.k!==char&&(k.r||[]).some(r=>rs.has(r))).map(k=>({k,shared:(k.r||[]).filter(r=>rs.has(r))})).sort((a,b)=>b.shared.length-a.shared.length||b.k.l-a.k.l).slice(0,36);
}

function explorerAddToFamily(char) {
  if (typeof addToFamily==='function') {
    if (currentKanji&&char===currentKanji.k) { showToast('Already the anchor'); return; }
    addToFamily(char); showToast(`Added ${char} to family`);
  }
}
