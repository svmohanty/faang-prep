
const $$ = (sel, ctx=document)=>Array.from(ctx.querySelectorAll(sel));
const $ = (sel, ctx=document)=>ctx.querySelector(sel);

const colors = {
  dsa:'#58a6ff', system_design:'#f85149', tech_stack:'#f2cc60', fundamentals:'#2ea043', resume:'#bf7af0'
};

// ---------- Persistence ----------
const STORE_KEY = 'faang-prep-progress-v2';
function loadStore(){
  try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}'); } catch { return {}; }
}
function saveStore(state){ localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
function resetStore(){ localStorage.removeItem(STORE_KEY); }

// Export/Import
$('#exportBtn').addEventListener('click', ()=>{
  const data = new Blob([localStorage.getItem(STORE_KEY)||'{}'], {type:'application/json'});
  const url = URL.createObjectURL(data);
  const a = document.createElement('a');
  a.href = url; a.download = 'faang-prep-progress.json'; a.click(); URL.revokeObjectURL(url);
});
$('#importInput').addEventListener('change', (e)=>{
  const file = e.target.files[0]; if(!file) return;
  const reader = new FileReader();
  reader.onload = ()=>{ localStorage.setItem(STORE_KEY, reader.result); location.reload(); };
  reader.readAsText(file);
});
$('#resetBtn').addEventListener('click', ()=>{ if(confirm('Reset all local progress?')){ resetStore(); location.reload(); } });

// ---------- Data Load ----------
async function j(path){ const r = await fetch(path); return r.json(); }
async function loadAll(){
  // sample first 9 days listed; full set can be generated locally
  const dayPaths = [1,2,3].map(i=>`data/days/day${String(i).padStart(2,'0')}.json`);
  const days = await Promise.all(dayPaths.map(j));

  const modules = {};
  for(const k of ['dsa','system_design','tech_stack','fundamentals','resume']){
    modules[k] = await j(`data/modules/${k}/index.json`);
  }

  const state = loadStore();
  renderDashboard(days[0], modules, state);
  renderModules(modules, state);
  renderDays(days, state);
  setupTabs();
}
function ring(el, percent, label){
  const size = 140, stroke = 12, r = (size - stroke)/2, c = 2*Math.PI*r;
  el.innerHTML = `<div class="ring">
    <svg width="${size}" height="${size}">
      <circle cx="${size/2}" cy="${size/2}" r="${r}" stroke="#21262d" stroke-width="${stroke}" fill="none"/>
      <circle cx="${size/2}" cy="${size/2}" r="${r}" stroke="${colors[label]||'#58a6ff'}" stroke-width="${stroke}" fill="none"
        stroke-dasharray="${c}" stroke-dashoffset="${c*(1-percent)}" stroke-linecap="round"/>
    </svg>
    <div class="label"><div style="font-size:22px">${Math.round(percent*100)}%</div><div style="color:#8b949e">${(label||'').replace('_',' ')}</div></div>
  </div>`;
}

// ---------- Progress math ----------
function topicPercent(topic, state, modSlug){
  const key = `${modSlug}:${topic.slug}`;
  const doneSet = new Set(state[key]?.done||[]);
  const total = topic.questions.length;
  const done = topic.questions.filter(q=>doneSet.has(q.id)).length;
  return total ? done/total : 0;
}
function modulePercent(mod, state){
  const totals = mod.topics.map(t=>topicPercent(t, state, mod.slug));
  if(!totals.length) return 0;
  return totals.reduce((a,b)=>a+b,0)/totals.length;
}

// ---------- Dashboard ----------
function renderDashboard(today, modules, state){
  const or = $('#overallRings'); or.innerHTML='';
  for(const key of Object.keys(modules)){
    const m = modules[key];
    const div = document.createElement('div');
    ring(div, modulePercent(m, state), key);
    or.appendChild(div);
  }

  const dsaDone = (today.targets.dsa.problems||[]).every(p=>getDayProblem(today.id, p.id, state));
  const simpleDone = ['system_design','tech_stack','fundamentals','resume'].every(k=> getDaySimple(today.id, k, state));
  const allCatsDone = dsaDone && simpleDone;

  const warnings = $('#warnings'); warnings.innerHTML='';
  if(!allCatsDone){
    const w = document.createElement('div'); w.className='warning';
    w.textContent = 'Daily requirement not met: finish all categories to count this day.';
    warnings.appendChild(w);
  }

  const list = $('#todayTasks'); list.innerHTML='';
  const addTask = (title, meta, checked, onToggle, link=null)=>{
    const li = document.createElement('li'); li.className='task';
    li.innerHTML = `<div class="meta"><input type="checkbox" ${checked?'checked':''}/>
      <strong>${title}</strong><span class="badge">${meta}</span></div>${link?`<a href="${link}" target="_blank">Open</a>`:''}`;
    $('input', li).addEventListener('change', e=> onToggle(e.target.checked));
    list.appendChild(li);
  };

  today.targets.dsa.problems.forEach(p=> addTask(p.title, `${p.difficulty} • ${p.importance}`, getDayProblem(today.id, p.id, state), (val)=>{ setDayProblem(today.id, p.id, val, state); renderDashboard(today, modules, state); }, p.link));
  [['system_design','System Design'],['tech_stack','Tech Stack'],['fundamentals','Fundamentals'],['resume','Resume/Notes']]
    .forEach(([k,label])=>{
      const obj = today.targets[k];
      addTask(obj.task, `${obj.importance} • ${label}`, getDaySimple(today.id,k,state), (val)=>{ setDaySimple(today.id,k,val,state); renderDashboard(today,modules,state); }, obj.link);
    });

  $('#streak').innerHTML = `<div class="badge">🔥 Streak: <strong>${calcStreak(state)}</strong> days</div>`;
  $('#deadlines').innerHTML = `<div class="badge">⏰ Today: ${today.date}</div>`;
}

// ---------- Day state helpers ----------
function getState(state){ if(!state.days) state.days = {}; return state.days; }
function getDayObj(dayId, state){ const s = getState(state); if(!s[dayId]) s[dayId] = { done:{}, problems:{} }; return s[dayId]; }
function getDayProblem(dayId, qid, state){ return !!getDayObj(dayId,state).problems[qid]; }
function setDayProblem(dayId, qid, val, state){ getDayObj(dayId,state).problems[qid] = !!val; saveStore(state); }
function getDaySimple(dayId, key, state){ return !!getDayObj(dayId,state).done[key]; }
function setDaySimple(dayId, key, val, state){ getDayObj(dayId,state).done[key] = !!val; saveStore(state); }
function calcStreak(state){
  // count consecutive completed days (requires all categories checked)
  let s = 0; const d = state.days||{};
  // naive: just number of days with all categories true
  for(const dayId of Object.keys(d)){
    const o = d[dayId];
    const ok = ['system_design','tech_stack','fundamentals','resume'].every(k=>o.done[k]) && Object.values(o.problems||{}).every(Boolean);
    if(ok) s++;
  }
  return s;
}

// ---------- Modules ----------
function renderModules(modules, state){
  const grid = $('#moduleGrid'); grid.innerHTML='';
  Object.values(modules).forEach(m=>{
    const card = document.createElement('div'); card.className='card';
    const pct = modulePercent(m, state);
    card.innerHTML = `<h3>${m.name}</h3><div class="rings"></div><div class="badge">${m.topics.length} topics</div>`;
    ring($('.rings',card), pct, m.slug);
    card.addEventListener('click', ()=> openModuleDetail(m, state));
    grid.appendChild(card);
  });
}

function openModuleDetail(mod, state){
  $('#moduleDetail').classList.remove('hidden');
  $('#modTitle').textContent = mod.name;
  $('#modRing').innerHTML=''; ring($('#modRing'), modulePercent(mod, state), mod.slug);
  const list = $('#topicList'); list.innerHTML='';
  mod.topics.forEach(t=>{
    const c = document.createElement('div'); c.className='card';
    c.innerHTML = `<div class="topic-pill"><strong>${t.title}</strong><span class="badge">${Math.round(topicPercent(t,state,mod.slug)*100)}%</span></div>
                   <div style="margin-top:8px;color:#8b949e">${t.questions.length} questions</div>`;
    c.addEventListener('click', ()=> openTopicDetail(mod, t, state));
    list.appendChild(c);
  });
}
$('#closeModule').addEventListener('click', ()=> $('#moduleDetail').classList.add('hidden'));

function openTopicDetail(mod, topic, state){
  $('#topicDetail').classList.remove('hidden');
  $('#topicTitle').textContent = `${mod.name} • ${topic.title}`;
  const list = $('#questionList'); list.innerHTML='';
  const key = `${mod.slug}:${topic.slug}`;
  const doneSet = new Set((loadStore()[key]?.done) || []);
  topic.questions.forEach(q=>{
    const li = document.createElement('li'); li.className='task';
    const checked = doneSet.has(q.id);
    li.innerHTML = `<div class="meta"><input type="checkbox" ${checked?'checked':''}/>
      <strong>${q.title}</strong>
      <span class="badge">${q.difficulty}</span>
      <span class="badge">${q.importance}</span></div>
      ${q.link?`<a href="${q.link}" target="_blank">Open</a>`:''}`;
    $('input', li).addEventListener('change', e=>{
      const st = loadStore();
      if(!st[key]) st[key] = { done:[], notes:'' };
      const set = new Set(st[key].done);
      e.target.checked ? set.add(q.id) : set.delete(q.id);
      st[key].done = Array.from(set); saveStore(st);
      // Update % on the fly
      $('#modRing').innerHTML=''; ring($('#modRing'), modulePercent(mod, st), mod.slug);
      $$('#topicList .card .badge').forEach((b, idx)=>{ b.textContent = Math.round(topicPercent(mod.topics[idx], st, mod.slug)*100)+'%'; });
    });
    list.appendChild(li);
  });

  // notes
  const st = loadStore(); if(!st[key]) st[key] = { done:[], notes:'' };
  $('#topicNotes').value = st[key].notes || '';
  $('#saveTopicNotes').onclick = ()=>{ const st2 = loadStore(); if(!st2[key]) st2[key]={done:[],notes:''}; st2[key].notes = $('#topicNotes').value; saveStore(st2); alert('Saved'); };
}
$('#closeTopic').addEventListener('click', ()=> $('#topicDetail').classList.add('hidden'));

// ---------- Days ----------
function renderDays(days, state){
  const grid = $('#dayList'); grid.innerHTML='';
  days.forEach(d=>{
    const card = document.createElement('div'); card.className='card';
    const dsaOk = (d.targets.dsa.problems||[]).every(p=>getDayProblem(d.id, p.id, state));
    const ok = dsaOk && ['system_design','tech_stack','fundamentals','resume'].every(k=>getDaySimple(d.id,k,state));
    card.innerHTML = `<h3>Day ${String(d.id).padStart(2,'0')}</h3>
      <div class="badge">${d.date}</div>
      <div class="badge" style="margin-left:8px">${ok? '✅ Complete' : '❗ Incomplete'}</div>`;
    card.addEventListener('click', ()=> openDayDetail(d, state));
    grid.appendChild(card);
  });
}

function openDayDetail(day, state){
  $('#dayDetail').classList.remove('hidden');
  $('#dayTitle').textContent = `Day ${String(day.id).padStart(2,'0')} • ${day.date}`;
  const ul = $('#dayTasks'); ul.innerHTML='';
  const add = (title, meta, checked, setFn, link=null)=>{
    const li = document.createElement('li'); li.className='task';
    li.innerHTML = `<div class="meta"><input type="checkbox" ${checked?'checked':''}/>
      <strong>${title}</strong><span class="badge">${meta}</span></div>${link?`<a href="${link}" target="_blank">Open</a>`:''}`;
    $('input', li).addEventListener('change', e=>{ setFn(e.target.checked); renderDays([day], state); });
    ul.appendChild(li);
  };
  day.targets.dsa.problems.forEach(p=> add(p.title, `${p.difficulty} • ${p.importance}`, getDayProblem(day.id,p.id,state), (v)=>{ setDayProblem(day.id,p.id,v,state); } , p.link));
  [['system_design','System Design'],['tech_stack','Tech Stack'],['fundamentals','Fundamentals'],['resume','Resume/Notes']]
    .forEach(([k,label])=>{
      const obj = day.targets[k];
      add(obj.task, `${obj.importance} • ${label}`, getDaySimple(day.id,k,state), (v)=>{ setDaySimple(day.id,k,v,state); }, obj.link);
    });
}
$('#closeDay').addEventListener('click', ()=> $('#dayDetail').classList.add('hidden'));

// ---------- Tabs ----------
function setupTabs(){
  $$('.tab').forEach(b=> b.addEventListener('click', ()=>{
    $$('.tab').forEach(x=>x.classList.remove('active')); b.classList.add('active');
    $$('.view').forEach(v=>v.classList.remove('active')); $('#'+b.dataset.view).classList.add('active');
  }));
}

loadAll();
