# Cortana MED module

The MED module converts Gmsh `.geo` files to MED and visualizes MED surface meshes.

## Setup

```powershell
py -m pip install -r requirements-med.txt
py med_server.py --port 8765
```

Open `http://127.0.0.1:8765/` and select **MED Mesh**.

- **Convert .geo**: generates a 3D MED mesh with Gmsh.
- **Open .med**: reads MED/HDF5 mesh nodes, surface elements, families, and volume counts.
- **Download .med**: downloads the generated or opened MED file.
