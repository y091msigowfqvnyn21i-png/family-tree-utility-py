export const EVENT_TAGS = new Set(['BIRT','DEAT','CHR','CHRA','BAPM','BURI','CREM','ADOP','IMMI','NATU','GRAD','OCCU','RESI','EDUC','EVEN']);

export function parseGedcom(text) {
  const people = {};
  const families = {};
  const sources = {};
  const warnings = [];
  let current = null;
  let type = null;
  let activeEvent = null;
  let activeName = null;

  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  for (const rawLine of lines) {
    const raw = rawLine.trimEnd();
    if (!raw.trim()) continue;
    const parsed = parseLine(raw);
    if (!parsed) { warnings.push(`Skipped unreadable line: ${raw.slice(0,80)}`); continue; }
    const { level, pointer, tag, value } = parsed;

    if (level === 0) {
      activeEvent = null; activeName = null;
      if (pointer && tag === 'INDI') {
        type = 'INDI';
        current = people[cleanPointer(pointer)] = blankPerson(cleanPointer(pointer));
      } else if (pointer && tag === 'FAM') {
        type = 'FAM';
        current = families[cleanPointer(pointer)] = blankFamily(cleanPointer(pointer));
      } else if (pointer && tag === 'SOUR') {
        type = 'SOUR'; current = sources[cleanPointer(pointer)] = { id: cleanPointer(pointer), title: '' };
      } else { type = null; current = null; }
      continue;
    }

    if (!current) continue;

    if (type === 'INDI') {
      if (level === 1) {
        activeEvent = null; activeName = null;
        if (tag === 'NAME') {
          activeName = parseName(value);
          current.names.push(activeName);
          if (!current.givenName && activeName.givenName) current.givenName = activeName.givenName;
          if (!current.surname && activeName.surname) current.surname = activeName.surname;
        } else if (tag === 'SEX') current.gender = value || 'U';
        else if (tag === 'NICK') current.nickname = appendText(current.nickname, value);
        else if (tag === 'NOTE') current.notes = appendText(current.notes, value);
        else if (tag === 'FAMC') current.parentFamilyIds.push(cleanPointer(value));
        else if (tag === 'FAMS') current.spouseFamilyIds.push(cleanPointer(value));
        else if (tag === 'WWW') current.links.push(value);
        else if (tag === 'CLAN') current.clan = appendText(current.clan, value);
        else if (tag === 'OBJE') current.media.push({ file: cleanPointer(value), title: '' });
        else if (EVENT_TAGS.has(tag)) {
          activeEvent = { tag, label: eventLabel(tag), value: value || '', date: '', place: '', agency: '', note: '' };
          current.events.push(activeEvent);
          if (tag === 'OCCU' && value) current.occupation = appendText(current.occupation, value);
        }
      } else if (level >= 2) {
        if (activeName) {
          if (tag === 'GIVN') { activeName.givenName = value; if (!current.givenName) current.givenName = value; }
          if (tag === 'SURN') { activeName.surname = value; if (!current.surname) current.surname = value; }
          if (tag === 'TYPE') activeName.type = value;
        }
        if (activeEvent) {
          if (tag === 'DATE') activeEvent.date = value;
          if (tag === 'PLAC') activeEvent.place = value;
          if (tag === 'AGNC') activeEvent.agency = value;
          if (tag === 'NOTE') activeEvent.note = appendText(activeEvent.note, value);
        }
        if (tag === 'FILE' && current.media.length) current.media[current.media.length - 1].file = value;
        if (tag === 'TITL' && current.media.length) current.media[current.media.length - 1].title = value;
      }
    }

    if (type === 'FAM') {
      if (level === 1) {
        activeEvent = null;
        if (tag === 'HUSB' || tag === 'WIFE') current.parents.push(cleanPointer(value));
        else if (tag === 'CHIL') current.children.push(cleanPointer(value));
        else if (tag === 'NOTE') current.notes = appendText(current.notes, value);
        else if (tag === 'MARR' || tag === 'ENGA' || tag === 'DIV') {
          activeEvent = { tag, label: eventLabel(tag), date: '', place: '', note: '' };
          current.events.push(activeEvent);
        }
      } else if (level >= 2 && activeEvent) {
        if (tag === 'DATE') activeEvent.date = value;
        if (tag === 'PLAC') activeEvent.place = value;
        if (tag === 'NOTE') activeEvent.note = appendText(activeEvent.note, value);
      }
    }

    if (type === 'SOUR' && tag === 'TITL') current.title = value;
  }

  // normalize and repair links from both INDI and FAM directions
  for (const fam of Object.values(families)) {
    fam.parents = unique(fam.parents.filter(id => people[id]));
    fam.children = unique(fam.children.filter(id => people[id]));
    for (const id of fam.parents) people[id].spouseFamilyIds.push(fam.id);
    for (const id of fam.children) people[id].parentFamilyIds.push(fam.id);
  }
  for (const p of Object.values(people)) {
    p.parentFamilyIds = unique(p.parentFamilyIds.filter(fid => families[fid]));
    p.spouseFamilyIds = unique(p.spouseFamilyIds.filter(fid => families[fid]));
    p.birthDate = firstEvent(p, 'BIRT')?.date || '';
    p.birthPlace = firstEvent(p, 'BIRT')?.place || '';
    p.deathDate = firstEvent(p, 'DEAT')?.date || '';
    p.deathPlace = firstEvent(p, 'DEAT')?.place || '';
  }

  return { people, families, sources, warnings, meta: { importedAt: new Date().toISOString(), peopleCount: Object.keys(people).length, familyCount: Object.keys(families).length } };
}

function parseLine(line) {
  const m = line.match(/^(\d+)\s+(?:(@[^@]+@)\s+)?([^\s]+)(?:\s+(.*))?$/);
  if (!m) return null;
  return { level: Number(m[1]), pointer: m[2] || '', tag: m[3], value: m[4] || '' };
}
export function cleanPointer(v='') { return String(v).replace(/^@|@$/g, ''); }
function blankPerson(id) { return { id, givenName:'', surname:'', gender:'U', nickname:'', clan:'', occupation:'', notes:'', photo:'', names:[], events:[], links:[], media:[], parentFamilyIds:[], spouseFamilyIds:[] }; }
function blankFamily(id) { return { id, parents:[], children:[], events:[], notes:'' }; }
function parseName(value='') { const m = value.match(/(.*?)\/(.*?)\/(.*)?/); return { raw:value, givenName:m ? m[1].trim() : value.trim(), surname:m ? m[2].trim() : '', suffix:m ? (m[3]||'').trim() : '', type:'' }; }
function appendText(a='', b='') { return [a,b].filter(Boolean).join(a ? '\n' : ''); }
function unique(arr) { return [...new Set(arr.filter(Boolean))]; }
function firstEvent(p, tag) { return p.events.find(e => e.tag === tag); }
export function personName(p) { const n = `${p.givenName || ''} ${p.surname || ''}`.trim(); return n || p.names?.[0]?.raw?.replaceAll('/','').trim() || '(Unnamed)'; }
function eventLabel(tag) { return ({BIRT:'Birth',DEAT:'Death',CHR:'Christening',CHRA:'Adult christening',BAPM:'Baptism',BURI:'Burial',CREM:'Cremation',ADOP:'Adoption',IMMI:'Immigration',NATU:'Naturalization',GRAD:'Graduation',OCCU:'Occupation',RESI:'Residence',EDUC:'Education',MARR:'Marriage',ENGA:'Engagement',DIV:'Divorce',EVEN:'Event'})[tag] || tag; }

export function exportGedcom(data) {
  const lines = ['0 HEAD','1 SOUR WarmFamilyTreePro','1 GEDC','2 VERS 5.5.1','2 FORM LINEAGE-LINKED','1 CHAR UTF-8'];
  for (const p of Object.values(data.people || {})) {
    lines.push(`0 @${p.id}@ INDI`);
    lines.push(`1 NAME ${p.givenName || ''} /${p.surname || ''}/`);
    if (p.gender) lines.push(`1 SEX ${p.gender}`);
    emitEvent(lines, 'BIRT', p.birthDate, p.birthPlace);
    emitEvent(lines, 'DEAT', p.deathDate, p.deathPlace);
    if (p.nickname) lines.push(`1 NICK ${oneLine(p.nickname)}`);
    if (p.clan) lines.push(`1 CLAN ${oneLine(p.clan)}`);
    if (p.occupation) lines.push(`1 OCCU ${oneLine(p.occupation)}`);
    if (p.notes) lines.push(`1 NOTE ${oneLine(p.notes)}`);
    unique(p.parentFamilyIds || []).forEach(fid => lines.push(`1 FAMC @${fid}@`));
    unique(p.spouseFamilyIds || []).forEach(fid => lines.push(`1 FAMS @${fid}@`));
  }
  for (const f of Object.values(data.families || {})) {
    lines.push(`0 @${f.id}@ FAM`);
    const parents = unique(f.parents || []);
    parents.forEach((id, i) => lines.push(`1 ${i === 0 ? 'HUSB' : 'WIFE'} @${id}@`));
    unique(f.children || []).forEach(id => lines.push(`1 CHIL @${id}@`));
    const marr = f.events?.find(e => e.tag === 'MARR');
    if (marr) emitEvent(lines, 'MARR', marr.date, marr.place);
  }
  lines.push('0 TRLR');
  return lines.join('\n');
}
function emitEvent(lines, tag, date, place) { if (!date && !place) return; lines.push(`1 ${tag}`); if (date) lines.push(`2 DATE ${oneLine(date)}`); if (place) lines.push(`2 PLAC ${oneLine(place)}`); }
function oneLine(v='') { return String(v).replace(/\s+/g, ' ').trim(); }
