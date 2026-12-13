#!/usr/bin/env python3
"""Cortana mesher - turns the .geo open in Cortana into a .med mesh with Gmsh, on your own computer.

The browser cannot run Gmsh, so Cortana sends the .geo to this small local helper. It meshes the
geometry exactly like Maya's Quick-GMSH did (Maya: _files_for_development/Quick_GMSH_2.py, mesh_and_med):

    gmsh model.geo -1 -2 -3 -smooth 5 -optimize_netgen -format med -saveall

and hands the .med back to Cortana, which shows it in its MED viewer. A copy of every .med is also
kept in the output folder (default: ./cortana_meshes next to this script).

Requirements:  Python 3.8+  and  pip install gmsh
Run:           python cortana_mesher.py            (then press "Check again" in Cortana's MED tab)
Options:       --port 8765   --out FOLDER   --open (also serve Cortana itself at http://127.0.0.1:PORT/)

Only connections from this computer are accepted (it listens on 127.0.0.1).
"""
import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
import uuid
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

VERSION = "1.0.0"
RESULT_PREFIX = "CORTANA_RESULT "
HERE = os.path.dirname(os.path.abspath(__file__))

# Maya Quick-GMSH defaults (-smooth 5 -optimize_netgen -saveall), plus Gmsh's own defaults for the rest
DEFAULTS = {
    "smoothing": 5,          # Mesh.Smoothing                      (-smooth 5)
    "optimizeNetgen": True,  # Mesh.OptimizeNetgen                 (-optimize_netgen)
    "saveAll": True,         # Mesh.SaveAll                        (-saveall)
    "algorithm3D": 1,        # Mesh.Algorithm3D: 1 Delaunay, 4 Frontal, 10 HXT (Gmsh default 1)
    "sizeFactor": 1.0,       # Mesh.MeshSizeFactor
    "sizeMin": 0.0,          # Mesh.MeshSizeMin (0 = no limit)
    "sizeMax": 0.0,          # Mesh.MeshSizeMax (0 = no limit)
    "threads": 0,            # General.NumThreads (0 = Gmsh default)
}


# ----------------------------------------------------------------------------- worker (separate process)
def run_worker(geo_path, med_path, opts_json):
    """Mesh one .geo and write the .med. Runs in its own process so that a cancel can kill it."""
    import gmsh
    o = dict(DEFAULTS, **json.loads(opts_json))
    t0 = time.time()
    gmsh.initialize(["gmsh", "-nopopup"])
    try:
        gmsh.option.setNumber("General.Terminal", 1)
        gmsh.option.setNumber("General.Verbosity", 4)
        if int(o["threads"]) > 0:
            gmsh.option.setNumber("General.NumThreads", int(o["threads"]))
        print("Cortana mesher %s - Gmsh %s" % (VERSION, gmsh.__version__), flush=True)
        print("Opening %s" % os.path.basename(geo_path), flush=True)
        gmsh.open(geo_path)
        gmsh.option.setNumber("Mesh.Smoothing", int(o["smoothing"]))
        gmsh.option.setNumber("Mesh.OptimizeNetgen", 1 if o["optimizeNetgen"] else 0)
        gmsh.option.setNumber("Mesh.SaveAll", 1 if o["saveAll"] else 0)
        gmsh.option.setNumber("Mesh.Algorithm3D", int(o["algorithm3D"]))
        gmsh.option.setNumber("Mesh.MeshSizeFactor", float(o["sizeFactor"]))
        if float(o["sizeMin"]) > 0:
            gmsh.option.setNumber("Mesh.MeshSizeMin", float(o["sizeMin"]))
        if float(o["sizeMax"]) > 0:
            gmsh.option.setNumber("Mesh.MeshSizeMax", float(o["sizeMax"]))
        gmsh.model.mesh.generate(3)
        # Gmsh can finish a 3D run with volumes that received no elements (e.g. a volume whose boundary is
        # not closed). That is a broken mesh for SOLENE/Code_Saturne, so report it as an error.
        empty = []
        for dim, tag in gmsh.model.getEntities(3):
            types, _, _ = gmsh.model.mesh.getElements(dim, tag)
            if not len(types):
                empty.append(tag)
        if empty:
            raise RuntimeError("no elements were created in volume(s) %s - check the Intersections tab in Cortana "
                               "(openings in a volume boundary are the usual cause)" % ", ".join(map(str, empty)))
        counts = {}
        for dim in (1, 2, 3):
            types, tags, _ = gmsh.model.mesh.getElements(dim)
            for t, tg in zip(types, tags):
                counts[gmsh.model.mesh.getElementProperties(t)[0]] = int(len(tg))
        nodes = int(len(gmsh.model.mesh.getNodes()[0]))
        print("Writing %s" % os.path.basename(med_path), flush=True)
        gmsh.write(med_path)
        result = {"ok": True, "med": med_path, "bytes": os.path.getsize(med_path), "nodes": nodes,
                  "elements": counts, "seconds": round(time.time() - t0, 1), "gmsh": gmsh.__version__}
        print(RESULT_PREFIX + json.dumps(result), flush=True)
    finally:
        gmsh.finalize()


# ----------------------------------------------------------------------------- jobs
class Job:
    def __init__(self, geo_text, name, opts, out_dir):
        self.id = uuid.uuid4().hex[:12]
        self.name = re.sub(r"[^\w.-]+", "_", name or "model").strip("._") or "model"
        self.opts = opts
        self.tmp = tempfile.mkdtemp(prefix="cortana_")
        self.geo = os.path.join(self.tmp, self.name + ".geo")
        with open(self.geo, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(geo_text)
        os.makedirs(out_dir, exist_ok=True)
        self.med = os.path.join(out_dir, "%s_%s.med" % (self.name, time.strftime("%Y%m%d_%H%M%S")))
        self.lines, self.status, self.result, self.error = [], "running", None, None
        self.started, self.ended, self.proc = time.time(), None, None
        self.lock = threading.Lock()

    def start(self):
        cmd = [sys.executable, "-u", os.path.abspath(__file__), "--worker", self.geo, self.med, json.dumps(self.opts)]
        self.proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                                     encoding="utf-8", errors="replace", bufsize=1,
                                     creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        threading.Thread(target=self._read, daemon=True).start()

    def _read(self):
        for line in self.proc.stdout:
            line = line.rstrip("\n")
            if line.startswith(RESULT_PREFIX):
                try:
                    self.result = json.loads(line[len(RESULT_PREFIX):])
                except ValueError:
                    pass
                continue
            with self.lock:
                self.lines.append(line)
        self.proc.wait()
        with self.lock:
            if self.status == "cancelled":
                pass
            elif self.proc.returncode == 0 and self.result and os.path.isfile(self.med):
                self.status = "done"
            else:
                self.status = "failed"
                errs = [l for l in self.lines if "Error" in l or "error" in l]
                self.error = errs[-1] if errs else "Gmsh stopped with exit code %s" % self.proc.returncode
            self.ended = time.time()

    def cancel(self):
        with self.lock:
            if self.status != "running":
                return
            self.status = "cancelled"
        try:
            self.proc.kill()
        except OSError:
            pass

    def state(self, since):
        with self.lock:
            return {"id": self.id, "status": self.status, "lines": self.lines[since:], "next": len(self.lines),
                    "elapsed": round((self.ended or time.time()) - self.started, 1), "result": self.result,
                    "error": self.error, "med": self.med if self.status == "done" else None}


JOBS = {}


# ----------------------------------------------------------------------------- HTTP
class Handler(BaseHTTPRequestHandler):
    server_version = "CortanaMesher/" + VERSION

    def log_message(self, fmt, *args):  # keep the console for the mesher output
        pass

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Private-Network", "true")  # Chrome: public page -> localhost

    def _json(self, obj, code=200):
        body = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self._cors()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        path, _, query = self.path.partition("?")
        if path == "/health":
            try:
                import gmsh
                gv = gmsh.__version__
            except Exception as e:  # gmsh missing or its libraries cannot load
                return self._json({"ok": False, "version": VERSION, "error": "Gmsh cannot be loaded: %s" % e})
            return self._json({"ok": True, "version": VERSION, "gmsh": gv, "out": self.server.out_dir, "defaults": DEFAULTS})
        m = re.match(r"^/job/(\w+)(/med)?$", path)
        if m:
            job = JOBS.get(m.group(1))
            if not job:
                return self._json({"error": "unknown job"}, 404)
            if m.group(2):
                if job.status != "done":
                    return self._json({"error": "the mesh is not ready"}, 409)
                with open(job.med, "rb") as fh:
                    data = fh.read()
                self.send_response(200)
                self._cors()
                self.send_header("Content-Type", "application/octet-stream")
                self.send_header("Content-Disposition", 'attachment; filename="%s"' % os.path.basename(job.med))
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                return
            since = int((re.search(r"from=(\d+)", query) or [0, 0])[1])
            return self._json(job.state(since))
        if self.server.serve_ui:  # optional: serve Cortana itself (index.html + vendor/) from the repo folder
            rel = "index.html" if path in ("/", "") else path.lstrip("/")
            root = os.path.abspath(os.path.join(HERE, ".."))
            full = os.path.abspath(os.path.join(root, rel))
            if full.startswith(root) and os.path.isfile(full):
                ctype = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".py": "text/x-python"}.get(os.path.splitext(full)[1], "application/octet-stream")
                with open(full, "rb") as fh:
                    data = fh.read()
                self.send_response(200)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
                return
        self._json({"error": "not found"}, 404)

    def do_POST(self):
        path = self.path.partition("?")[0]
        length = int(self.headers.get("Content-Length") or 0)
        try:
            body = json.loads(self.rfile.read(length) or b"{}")
        except ValueError:
            return self._json({"error": "invalid JSON"}, 400)
        if path == "/mesh":
            if not body.get("geo"):
                return self._json({"error": "no .geo text received"}, 400)
            if any(j.status == "running" for j in JOBS.values()):
                return self._json({"error": "a mesh is already running - wait for it or cancel it"}, 409)
            opts = {k: body.get("options", {}).get(k, v) for k, v in DEFAULTS.items()}
            job = Job(body["geo"], body.get("name"), opts, self.server.out_dir)
            JOBS[job.id] = job
            job.start()
            print("[%s] meshing %s.geo -> %s" % (time.strftime("%H:%M:%S"), job.name, job.med), flush=True)
            return self._json({"id": job.id, "med": job.med})
        m = re.match(r"^/job/(\w+)/cancel$", path)
        if m and m.group(1) in JOBS:
            JOBS[m.group(1)].cancel()
            return self._json({"ok": True})
        self._json({"error": "not found"}, 404)


def main():
    if len(sys.argv) > 1 and sys.argv[1] == "--worker":
        run_worker(*sys.argv[2:5])
        return
    ap = argparse.ArgumentParser(description="Local Gmsh mesher for Cortana (.geo -> .med)")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--out", default=os.path.join(HERE, "cortana_meshes"), help="folder where every .med is kept")
    ap.add_argument("--open", action="store_true", help="also serve Cortana at http://127.0.0.1:PORT/ and open it")
    a = ap.parse_args()
    try:
        import gmsh
        gv = gmsh.__version__
    except Exception as e:
        print("Gmsh is not available (%s).\nInstall it with:  %s -m pip install gmsh" % (e, os.path.basename(sys.executable)))
        sys.exit(1)
    srv = ThreadingHTTPServer(("127.0.0.1", a.port), Handler)
    srv.out_dir, srv.serve_ui = os.path.abspath(a.out), a.open
    url = "http://127.0.0.1:%d/" % a.port
    print("Cortana mesher %s (Gmsh %s) listening on %s" % (VERSION, gv, url))
    print("Meshes are saved in %s" % srv.out_dir)
    print("Leave this window open while you use the MED module; press Ctrl+C to stop.")
    if a.open:
        threading.Timer(0.5, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        for j in JOBS.values():
            j.cancel()


if __name__ == "__main__":
    main()
