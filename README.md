# Cortana — .geo viewer / editor

A single-page browser tool for viewing and editing Gmsh `.geo` geometry files used with SOLENE-microclimat
(with `famille.xml` and `materiau.xml`). Everything runs locally in the browser; files are never uploaded.

## Use
Open `index.html` in a browser (or the hosted version), then load a `.geo` file, optionally with its
`famille.xml` and `materiau.xml`.

## Intersections tab
Scans the whole model and lists every finding, grouped by type. Click a finding to fly to it; markers show
all findings in 3D. Prev/Next (or PageUp/PageDown) steps through them, and **CSV** downloads the list.

- surface–surface, line–surface, point–surface, line–line and point–line contacts that are not shared
  topology (tolerance 2 mm), and volumes inside other volumes;
- openings in a volume boundary (edges used by one surface only), with one-click fixes in Edit mode;
- edges where a volume is pinched (one line shared by more than two surfaces of the same volume);
- surfaces that belong to no volume.

## Deployment
Static site: `index.html` at the repository root, no build step.
