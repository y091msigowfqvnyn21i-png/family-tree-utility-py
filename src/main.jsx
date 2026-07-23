import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { parseGedcom, exportGedcom, personName } from './gedcom.js';
import './styles.css';

const STORE = 'family-tree-utility-v1';
const emptyData = () => ({ people:{}, families:{}, sources:{}, warnings:[], meta:{} });
const uid = p => p + Math.random().toString(36).slice(2, 10);

function App() {
  const [data, setData] = useState(emptyData);
  const [selectedId, setSelectedId] = useState('');
  const [rootId, setRootId] = useState('');
  const [collapsed, setCollapsed] = useState(new Set());
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('Import a GEDCOM file or load a saved JSON project.');

  useEffect(() => {
    const saved = localStorage.getItem(STORE);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        setData(parsed.data || emptyData()); setRootId(parsed.rootId || Object.keys(parsed.data?.people || {})[0] || ''); setSelectedId(parsed.rootId || Object.keys(parsed.data?.people || {})[0] || ''); setCollapsed(new Set(parsed.collapsed || []));
        setStatus('Loaded the last saved browser copy.');
      } catch {}
    }
  }, []);

  const peopleList = useMemo(() => Object.values(data.people).sort((a,b) => personName(a).localeCompare(personName(b))), [data]);
  const selected = selectedId ? data.people[selectedId] : null;
  const root = rootId || peopleList[0]?.id || '';
  const filtered = peopleList.filter(p => personName(p).toLowerCase().includes(query.toLowerCase()) || p.id.includes(query));

  function persist(next=data, nextRoot=rootId, nextCollapsed=collapsed) {
    localStorage.setItem(STORE, JSON.stringify({ data: next, rootId: nextRoot, collapsed:[...nextCollapsed] }));
  }
  function updateData(mutator, msg='Updated.') {
    setData(prev => { const next = structuredClone(prev); mutator(next); repair(next); persist(next); return next; });
    setStatus(msg);
  }

  async function importGed(e) {
    const file = e.target.files?.[0]; if (!file) return;
    const text = await file.text();
    const parsed = parseGedcom(text);
    const first = Object.keys(parsed.people)[0] || '';
    setData(parsed); setRootId(first); setSelectedId(first); setCollapsed(new Set());
    persist(parsed, first, new Set());
    setStatus(`Imported ${Object.keys(parsed.people).length} people and ${Object.keys(parsed.families).length} families from ${file.name}.`);
    e.target.value = '';
  }

  async function loadJson(e) {
    const file = e.target.files?.[0]; if (!file) return;
    const parsed = JSON.parse(await file.text());
    const next = parsed.data || parsed;
    repair(next);
    const first = parsed.rootId || Object.keys(next.people || {})[0] || '';
    setData(next); setRootId(first); setSelectedId(first); setCollapsed(new Set(parsed.collapsed || [])); persist(next, first, new Set(parsed.collapsed || []));
    setStatus(`Loaded ${file.name}.`); e.target.value = '';
  }

  function download(name, content, type='text/plain') {
    const blob = new Blob([content], { type }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href=url; a.download=name; a.click(); URL.revokeObjectURL(url);
  }
  function exportJson() { download('family-tree-project.json', JSON.stringify({ data, rootId, collapsed:[...collapsed] }, null, 2), 'application/json'); }
  function exportGed() { download('family-tree-export.ged', exportGedcom(data)); }
  function exportHtml() { download('visible-family-tree.html', '<!doctype html><html><head><meta charset="utf-8"><title>Visible Family Tree</title><style>'+allCss()+'</style></head><body><div class="export-only">'+document.querySelector('.tree-canvas')?.innerHTML+'</div></body></html>', 'text/html'); }
  function printPdf() { window.print(); }

  function savePerson(form) {
    updateData(next => {
      const id = form.id || uid('I');
      const old = next.people[id] || { id, names:[], events:[], links:[], media:[], parentFamilyIds:[], spouseFamilyIds:[] };
      next.people[id] = { ...old, ...form, id };
      if (!rootId) setRootId(id);
      setSelectedId(id);
    }, 'Person saved.');
  }
  async function attachPhoto(file) {
    if (!selected || !file) return;
    const photo = await fileToDataUrl(file);
    updateData(next => { next.people[selected.id].photo = photo; }, 'Photo saved into the project.');
  }
  function deletePerson() {
    if (!selected || !confirm(`Delete ${personName(selected)}?`)) return;
    updateData(next => {
      delete next.people[selected.id];
      Object.values(next.families).forEach(f => { f.parents = f.parents.filter(id => id !== selected.id); f.children = f.children.filter(id => id !== selected.id); });
      setSelectedId(Object.keys(next.people)[0] || ''); setRootId(Object.keys(next.people)[0] || '');
    }, 'Person deleted.');
  }
  function addRelationship(type, a, b) {
    if (!a || !b || a === b) return;
    updateData(next => {
      if (type === 'parent') {
        let fam = Object.values(next.families).find(f => f.parents.includes(a) && f.children.includes(b));
        if (!fam) { fam = { id:uid('F'), parents:[a], children:[b], events:[], notes:'' }; next.families[fam.id] = fam; }
      } else {
        let fam = Object.values(next.families).find(f => f.parents.includes(a) && f.parents.includes(b));
        if (!fam) { fam = { id:uid('F'), parents:[a,b], children:[], events:[], notes:'' }; next.families[fam.id] = fam; }
      }
    }, 'Relationship added.');
  }
  function removeRelationship(type, a, b) {
    updateData(next => {
      Object.values(next.families).forEach(f => {
        if (type === 'parent' && f.parents.includes(a)) f.children = f.children.filter(id => id !== b);
        if (type === 'spouse' && f.parents.includes(a) && f.parents.includes(b)) f.parents = f.parents.filter(id => id !== a && id !== b);
      });
    }, 'Relationship removed.');
  }

  return <>
    <header className="topbar"><div><h1>FamilyTreeUtility</h1><p>GEDCOM 5.5.1 import/export, MacFamilyTree-safe parsing, photos, editable relationships, and visible-view export.</p></div><div className="stats"><b>{peopleList.length}</b> people <b>{Object.keys(data.families).length}</b> families</div></header>
    <main className="shell">
      <aside className="side no-print">
        <Card title="Files">
          <label className="upload">Import GEDCOM<input type="file" accept=".ged,.gedcom,text/plain" onChange={importGed}/></label>
          <button onClick={exportGed}>Export GEDCOM</button><button onClick={exportJson}>Save project JSON</button>
          <label className="upload">Load project JSON<input type="file" accept=".json" onChange={loadJson}/></label>
          <button onClick={() => { persist(); setStatus('Saved in browser local storage.'); }}>Save in browser</button>
        </Card>
        <Card title="Find & root">
          <input placeholder="Search people" value={query} onChange={e=>setQuery(e.target.value)}/>
          <select value={root} onChange={e=>{setRootId(e.target.value); persist(data, e.target.value, collapsed)}}>{peopleList.map(p => <option key={p.id} value={p.id}>{personName(p)}</option>)}</select>
          <div className="scroll-list">{filtered.slice(0,160).map(p => <button className={p.id===selectedId?'chosen':''} key={p.id} onClick={()=>setSelectedId(p.id)}>{personName(p)}<small>{p.birthDate || p.id}</small></button>)}</div>
        </Card>
        <PersonEditor person={selected} onSave={savePerson} onPhoto={attachPhoto} onDelete={deletePerson}/>
        <RelationshipEditor people={peopleList} onAdd={addRelationship} onRemove={removeRelationship}/>
        <Card title="View export">
          <button onClick={()=>{setCollapsed(new Set()); persist(data, rootId, new Set());}}>Expand all</button>
          <button onClick={()=>{const s = new Set(Object.keys(data.people)); setCollapsed(s); persist(data, rootId, s);}}>Collapse all</button>
          <button onClick={exportHtml}>Export visible HTML</button><button onClick={printPdf}>Export visible PDF</button>
          <p className="hint">PDF uses your browser print dialog. Choose “Save as PDF”. Collapsed branches stay hidden.</p>
        </Card>
        {data.warnings?.length ? <Card title="Import notes"><p className="hint">{data.warnings.length} minor GEDCOM lines were skipped safely.</p></Card> : null}
      </aside>
      <section className="workspace"><div className="status no-print">{status}</div><div className="tree-canvas"><Tree data={data} id={root} selectedId={selectedId} setSelectedId={setSelectedId} collapsed={collapsed} setCollapsed={(s)=>{setCollapsed(s); persist(data, rootId, s)}}/></div></section>
    </main>
  </>;
}

function Card({title, children}) { return <section className="card"><h2>{title}</h2>{children}</section>; }
function PersonEditor({person, onSave, onPhoto, onDelete}) {
  const [form, setForm] = useState({});
  useEffect(() => setForm(person || { id:'', givenName:'', surname:'', gender:'U', birthDate:'', birthPlace:'', deathDate:'', deathPlace:'', nickname:'', clan:'', occupation:'', notes:'' }), [person]);
  const set = (k,v) => setForm(f => ({...f, [k]:v}));
  return <Card title="Person editor"><label>Given<input value={form.givenName||''} onChange={e=>set('givenName',e.target.value)}/></label><label>Surname<input value={form.surname||''} onChange={e=>set('surname',e.target.value)}/></label><label>Gender<select value={form.gender||'U'} onChange={e=>set('gender',e.target.value)}><option>U</option><option>M</option><option>F</option><option>X</option></select></label><label>Birth date<input value={form.birthDate||''} onChange={e=>set('birthDate',e.target.value)}/></label><label>Birth place<input value={form.birthPlace||''} onChange={e=>set('birthPlace',e.target.value)}/></label><label>Death date<input value={form.deathDate||''} onChange={e=>set('deathDate',e.target.value)}/></label><label>Death place<input value={form.deathPlace||''} onChange={e=>set('deathPlace',e.target.value)}/></label><label>Nickname<input value={form.nickname||''} onChange={e=>set('nickname',e.target.value)}/></label><label>Clan / gotra<input value={form.clan||''} onChange={e=>set('clan',e.target.value)}/></label><label>Occupation<input value={form.occupation||''} onChange={e=>set('occupation',e.target.value)}/></label><label>Notes<textarea rows="4" value={form.notes||''} onChange={e=>set('notes',e.target.value)}/></label><label>Photo<input type="file" accept="image/*" onChange={e=>onPhoto(e.target.files?.[0])}/></label><div className="row"><button onClick={()=>onSave(form)}>Save</button><button onClick={()=>setForm({ id:'', givenName:'', surname:'', gender:'U' })}>New</button><button className="danger" onClick={onDelete}>Delete</button></div></Card>;
}
function RelationshipEditor({people, onAdd, onRemove}) { const [a,setA]=useState(''), [b,setB]=useState(''), [type,setType]=useState('parent'); useEffect(()=>{ if(people[0]&&!a)setA(people[0].id); if(people[1]&&!b)setB(people[1].id);},[people]); return <Card title="Relationships"><select value={a} onChange={e=>setA(e.target.value)}>{people.map(p=><option key={p.id} value={p.id}>{personName(p)}</option>)}</select><select value={type} onChange={e=>setType(e.target.value)}><option value="parent">A is parent of B</option><option value="spouse">A is spouse/partner of B</option></select><select value={b} onChange={e=>setB(e.target.value)}>{people.map(p=><option key={p.id} value={p.id}>{personName(p)}</option>)}</select><div className="row"><button onClick={()=>onAdd(type,a,b)}>Add</button><button className="danger" onClick={()=>onRemove(type,a,b)}>Remove</button></div></Card>; }
function Tree({data, id, selectedId, setSelectedId, collapsed, setCollapsed}) { if(!id || !data.people[id]) return <p>No root person selected.</p>; return <ul className="tree"><TreeNode data={data} id={id} seen={new Set()} selectedId={selectedId} setSelectedId={setSelectedId} collapsed={collapsed} setCollapsed={setCollapsed}/></ul>; }
function TreeNode({data,id,seen,selectedId,setSelectedId,collapsed,setCollapsed}) { const p=data.people[id]; if(!p) return null; const kids = childrenOf(data,id).filter(k=>!seen.has(k)); const spouses = spousesOf(data,id).map(s=>personName(s)).join(', '); const isCollapsed = collapsed.has(id); function toggle(e){ e.stopPropagation(); const n = new Set(collapsed); n.has(id)?n.delete(id):n.add(id); setCollapsed(n); } return <li className={isCollapsed?'collapsed':''}><div className={'person-card '+(selectedId===id?'selected':'')} onClick={()=>setSelectedId(id)}><button className="twisty" onClick={toggle}>{isCollapsed?'+':'−'}</button><img src={p.photo || avatar(p.gender)} /><div><b>{personName(p)}</b><span>{[p.birthDate&&`b. ${p.birthDate}`, p.deathDate&&`d. ${p.deathDate}`].filter(Boolean).join(' • ')}</span>{spouses && <em>Partner: {spouses}</em>}</div></div>{!isCollapsed && kids.length ? <ul>{kids.map(k=><TreeNode key={k} data={data} id={k} seen={new Set([...seen,id])} selectedId={selectedId} setSelectedId={setSelectedId} collapsed={collapsed} setCollapsed={setCollapsed}/>)}</ul> : null}</li>; }
function childrenOf(data,id){ return [...new Set(Object.values(data.families).filter(f=>f.parents.includes(id)).flatMap(f=>f.children))]; }
function spousesOf(data,id){ return Object.values(data.families).filter(f=>f.parents.includes(id)).flatMap(f=>f.parents.filter(pid=>pid!==id).map(pid=>data.people[pid]).filter(Boolean)); }
function repair(data){ data.people ||= {}; data.families ||= {}; Object.values(data.people).forEach(p=>{p.parentFamilyIds=[]; p.spouseFamilyIds=[]; p.names ||= []; p.events ||= []; p.links ||= []; p.media ||= [];}); Object.values(data.families).forEach(f=>{f.parents=[...new Set((f.parents||[]).filter(id=>data.people[id]))]; f.children=[...new Set((f.children||[]).filter(id=>data.people[id]))]; f.parents.forEach(id=>data.people[id].spouseFamilyIds.push(f.id)); f.children.forEach(id=>data.people[id].parentFamilyIds.push(f.id));}); }
function fileToDataUrl(file){ return new Promise((res,rej)=>{const r=new FileReader(); r.onload=()=>res(r.result); r.onerror=rej; r.readAsDataURL(file);}); }
function avatar(g='U'){ const t = g==='F'?'♀':g==='M'?'♂':'♡'; return 'data:image/svg+xml;utf8,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" rx="60" fill="#efd8bd"/><text x="60" y="72" text-anchor="middle" font-size="52" fill="#8b4e2f">${t}</text></svg>`); }
function allCss(){ return [...document.styleSheets].map(s=>{try{return [...s.cssRules].map(r=>r.cssText).join('\n')}catch{return ''}}).join('\n'); }

createRoot(document.getElementById('root')).render(<App />);
