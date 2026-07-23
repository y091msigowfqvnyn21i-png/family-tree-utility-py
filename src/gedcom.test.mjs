import fs from 'fs';
import { parseGedcom } from './gedcom.js';
const file = process.argv[2] || '/mnt/data/KK Iyengar Family.ged';
const text = fs.readFileSync(file, 'utf8');
const data = parseGedcom(text);
console.log(JSON.stringify({ people: Object.keys(data.people).length, families: Object.keys(data.families).length, warnings: data.warnings.length, firstPeople: Object.values(data.people).slice(0,5).map(p => ({ id:p.id, givenName:p.givenName, surname:p.surname, famc:p.parentFamilyIds.length, fams:p.spouseFamilyIds.length }))}, null, 2));
