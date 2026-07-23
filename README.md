# family-tree-utility-py

A React + Vite family tree application with a robust GEDCOM importer.

## Features

- Import GEDCOM 5.5.1 files, including MacFamilyTree custom-extension-heavy exports
- Export GEDCOM
- Add, edit, and delete people
- Add and remove parent-child and spouse/partner relationships
- Expand/collapse tree branches
- Export only the currently visible expanded/collapsed tree as HTML
- Export only the currently visible expanded/collapsed tree as PDF via browser print / Save as PDF
- Add person photos; photos are embedded in project JSON and browser local storage
- Save/load full project JSON from disk
- Auto-load from browser local storage when available
- Warm CSS styling


## Run with Docker

Build and run with Docker:

```bash
docker build -t family-tree-utility .
docker run --rm -p 8080:80 family-tree-utility
```

Then open `http://localhost:8080`.

Or use Docker Compose:

```bash
docker compose up --build
```

The app is served by Nginx from the production Vite build. Project data and photos remain browser-side through JSON export/import and localStorage.

## Run locally

```bash
npm install
npm run dev
```

Then open the Vite URL shown in the terminal.

## Test GEDCOM parsing

Put your GEDCOM file somewhere accessible, then run:

```bash
node src/gedcom.test.mjs /path/to/your-file.ged
```

The parser safely ignores unknown custom GEDCOM tags while preserving people, families, parent/child links, spouses, birth/death dates, places, notes, nicknames, clan/gotra, occupation, links, and major events.

## Disk storage note

Browsers cannot silently write to disk without user action. This app supports disk persistence through **Save project JSON** and **Load project JSON**, and also keeps a local browser copy in `localStorage`.
