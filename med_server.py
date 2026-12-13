#!/usr/bin/env python3
"""Local Cortana server for GEO-to-MED conversion and MED visualization."""
import argparse
import cgi
import io
import json
import os
import tempfile
import urllib.parse
from http.server import HTTPServer, SimpleHTTPRequestHandler

import h5py
import numpy as np
import gmsh

ROOT = os.path.dirname(os.path.abspath(__file__))

SURFACE_TYPES = {
    "TR3": (3, [(0, 1, 2)]), "TR6": (6, [(0, 1, 2)]), "TR7": (7, [(0, 1, 2)]),
    "QU4": (4, [(0, 1, 2), (0, 2, 3)]), "QU8": (8, [(0, 1, 2), (0, 2, 3)]),
    "QU9": (9, [(0, 1, 2), (0, 2, 3)]),
}
VOLUME_TYPES = {"TE4": 4, "TE10": 10, "PY5": 5, "PY13": 13, "HE8": 8, "HE20": 20, "HE27": 27, "PR6": 6, "PR15": 15, "PR18": 18}


def last_step(group):
    keys = sorted(group.keys())
    if not keys:
        raise ValueError("The MED file contains no time-step data")
    return group[keys[-1]]


def decode_names(dataset, width=80):
    try:
        raw = bytes(np.asarray(dataset, dtype=np.uint8).reshape(-1))
    except Exception:
        raw = dataset[()].tobytes()
    names = []
    for i in range(0, len(raw), width):
        text = raw[i:i + width].split(b"\0")[0].decode("utf-8", "replace").strip()
        if text:
            names.append(text)
    return names


def read_med(path):
    with h5py.File(path, "r") as f:
        if "ENS_MAA" not in f or not len(f["ENS_MAA"]):
            raise ValueError("No MED mesh found in this file")
        mesh_name = sorted(f["ENS_MAA"].keys())[0]
        step = last_step(f["ENS_MAA"][mesh_name])
        coo = step["NOE"]["COO"]
        n_nodes = int(coo.attrs.get("NBR", len(coo) // 3))
        flat = np.asarray(coo, dtype=np.float64)
        dim = len(flat) // n_nodes
        nodes = flat.reshape(dim, n_nodes).T
        if dim == 2:
            nodes = np.column_stack([nodes, np.zeros(n_nodes)])

        family_names = {0: "(no family)"}
        fas = f.get("FAS")
        if fas is not None and mesh_name in fas and "ELEME" in fas[mesh_name]:
            for fam in fas[mesh_name]["ELEME"].values():
                num = int(fam.attrs["NUM"])
                names = decode_names(fam["GRO"]["NOM"]) if "GRO" in fam and "NOM" in fam["GRO"] else []
                family_names[num] = "+".join(names) if names else fam.name.split("/")[-1]

        families = {}
        triangle_count = 0
        volume_count = 0
        mai = step.get("MAI")
        if mai is not None:
            for etype, (nn, split) in SURFACE_TYPES.items():
                if etype not in mai or "NOD" not in mai[etype]:
                    continue
                nod = np.asarray(mai[etype]["NOD"], dtype=np.int64)
                n_elem = len(nod) // nn
                conn = nod.reshape(nn, n_elem).T - 1
                fam = np.asarray(mai[etype]["FAM"], dtype=np.int64) if "FAM" in mai[etype] else np.zeros(n_elem, dtype=np.int64)
                for num in np.unique(fam):
                    rows = conn[fam == num]
                    tris = np.concatenate([rows[:, list(t)] for t in split]) if len(rows) else np.empty((0, 3), dtype=np.int64)
                    name = family_names.get(int(num), "family {}".format(int(num)))
                    families[name] = np.concatenate([families[name], tris]) if name in families else tris
                    triangle_count += len(tris)
            for etype, nn in VOLUME_TYPES.items():
                if etype in mai and "NOD" in mai[etype]:
                    nod = np.asarray(mai[etype]["NOD"], dtype=np.int64)
                    volume_count += len(nod) // nn

    return {
        "mesh": mesh_name,
        "nodes": nodes.tolist(),
        "families": {name: tris.tolist() for name, tris in families.items()},
        "triangleCount": int(triangle_count),
        "volumeCount": int(volume_count),
        "nodeCount": int(len(nodes)),
    }


def convert_geo(path_geo, size, alg="Delaunay", element_type="Tetrahedron"):
    med_path = os.path.splitext(path_geo)[0] + ".med"
    gmsh.initialize()
    gmsh.option.setNumber("General.Terminal", 0)
    try:
        gmsh.open(path_geo)
        if size and size > 0:
            gmsh.option.setNumber("Mesh.CharacteristicLengthMax", size)
            gmsh.option.setNumber("Mesh.CharacteristicLengthFromPoints", 1)
        gmsh.model.mesh.generate(3)
        gmsh.write(med_path)
    finally:
        gmsh.finalize()
    if not os.path.isfile(med_path):
        raise RuntimeError("Gmsh did not create a MED file")
    return med_path


class CortanaHandler(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        path = urllib.parse.urlsplit(path).path
        if path in ("/", ""):
            path = "/geo_studio/index.html"
        elif not path.startswith("/geo_studio/"):
            path = "/geo_studio" + path
        return os.path.join(ROOT, path.lstrip("/"))

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_json(self, status, payload):
        data = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        if self.path not in ("/api/convert", "/api/open-med"):
            self.send_json(404, {"error": "Unknown API endpoint"})
            return
        form = cgi.FieldStorage(fp=self.rfile, headers=self.headers, environ={"REQUEST_METHOD": "POST", "CONTENT_TYPE": self.headers.get("Content-Type")})
        try:
            if self.path == "/api/convert":
                item = form["geo"]
                content = item.file.read()
                filename = item.filename or "model.geo"
                size = float(form.getvalue("size", "0") or 0)
                with tempfile.TemporaryDirectory(prefix="cortana-med-") as td:
                    geo_path = os.path.join(td, filename)
                    with open(geo_path, "wb") as f:
                        f.write(content)
                    med_path = convert_geo(geo_path, size)
                    med_name = os.path.splitext(filename)[0] + ".med"
                    med_dir = os.path.join(td, med_name)
                    if med_path != med_dir:
                        os.replace(med_path, med_dir)
                    mesh = read_med(med_dir)
                    with open(med_dir, "rb") as f:
                        med_b64 = __import__("base64").b64encode(f.read()).decode("ascii")
                    mesh["medName"] = med_name
                    mesh["medBase64"] = med_b64
                self.send_json(200, mesh)
            else:
                item = form["med"]
                content = item.file.read()
                filename = item.filename or "mesh.med"
                with tempfile.NamedTemporaryFile(suffix=".med", delete=False) as tmp:
                    tmp.write(content)
                    tmp_path = tmp.name
                try:
                    mesh = read_med(tmp_path)
                    mesh["medName"] = filename
                    mesh["medBase64"] = __import__("base64").b64encode(content).decode("ascii")
                    self.send_json(200, mesh)
                finally:
                    os.unlink(tmp_path)
        except Exception as exc:
            self.send_json(400, {"error": str(exc)})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    os.chdir(ROOT)
    server = HTTPServer(("127.0.0.1", args.port), CortanaHandler)
    print("Cortana MED server: http://127.0.0.1:{}".format(args.port))
    server.serve_forever()


if __name__ == "__main__":
    main()
