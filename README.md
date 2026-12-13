# Cortana

A browser tool for SOLENE-microclimat models: view and edit a Gmsh `.geo` with its `famille.xml` and
`materiau.xml`, check it for intersections, mesh it into a `.med`, and inspect the mesh.
Files are processed in your browser (and, for meshing, by a helper on your own computer). Nothing is uploaded.

## Use
Open the hosted page, or `index.html` locally, then load a `.geo` (and optionally `famille.xml`, `materiau.xml`).

| Mode | What it does |
|---|---|
| **View** | Familles, colouring by property, **Intersections** tab, Checks |
| **Edit** | Points, lines, surfaces, groups, familles, materials, characteristic lengths |
| **MED** | **Create MED** from the open model, **Visualise** any `.med` file |

### Intersections tab
Lists every contact that is not shared topology (tolerance 2 mm), plus volume-boundary problems: openings
(with one-click fixes in Edit mode), pinched edges and surfaces outside every volume. Click a finding to fly to it.

### MED module
**Create MED** meshes the `.geo` the way Maya's Quick-GMSH did
(`Maya/_files_for_development/Quick_GMSH_2.py`, `mesh_and_med`):

```
gmsh model.geo -1 -2 -3 -smooth 5 -optimize_netgen -format med -saveall
```

A browser cannot run Gmsh, so Cortana sends the `.geo` to a small helper running on your computer:

```
pip install gmsh
python mesher/cortana_mesher.py          # leave it running; Cortana connects to http://127.0.0.1:8765
```

Every `.med` is also saved in `mesher/cortana_meshes/`. If the browser blocks the local connection, run
`python mesher/cortana_mesher.py --open`: it serves Cortana itself from the same address.
The Create MED tab also gives the equivalent `gmsh` command and a standalone script with the `.geo` embedded.

Gmsh writes MED 4.x, which current SALOME and Code_Saturne read directly. (Maya re-exported through SALOME
for old versions that only read MED 2.x.)

**Visualise** reads any MED file in the browser (a port of Maya's `model/VisualiserModel/med_reader.py`):
groups/families with visibility and highlighting, element counts, edge-length statistics per face group,
a section plane that shows the layer of volume elements, and tetrahedron quality (mean ratio) with markers
for the worst elements.

## Files
- `index.html` — the whole application
- `mesher/cortana_mesher.py` — local Gmsh helper for the MED module
- `vendor/h5wasm-0.11.1.js` — HDF5 reader used to open `.med` files ([h5wasm](https://github.com/usnistgov/h5wasm), NIST; see `vendor/h5wasm-LICENSE.txt`). Loaded only when a `.med` is opened; falls back to jsDelivr if missing.

## Deployment
Static site, no build step. Vercel deploys `main` automatically.
