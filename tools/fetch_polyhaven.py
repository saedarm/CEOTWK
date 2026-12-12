#!/usr/bin/env python3
"""Download the Poly Haven (CC0) textures, HDRI and models the game uses.

  python tools/fetch_polyhaven.py

Re-running skips files that already exist. Edit the lists below to add assets;
add a CREDITS.md line for each.
"""
import json, os, sys, urllib.request

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets")
API = "https://api.polyhaven.com/files/"
UA = {"User-Agent": "CloseEncountersAssetFetch/1.0 (github.com/saedarm/ceotwk)"}


def open_url(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA))

# id -> resolution. Maps fetched: diffuse, OpenGL normal, ARM (AO/rough/metal).
TEXTURES = {
    "asphalt_04": "2k",            # road (darkened + wet in the shader)
    "concrete_pavement_02": "2k",  # sidewalks, driveways, porches
    "grass_ground": "2k",          # lawns
    "brown_planks_05": "2k",       # siding
    "blue_painted_planks": "2k",   # siding (peeling)
    "beige_wall_001": "1k",        # siding (plaster)
    "asphalt_07": "1k",            # roof shingles stand-in
}
HDRIS = {"moonlit_golf": "2k"}
# fir_tree_01 left out: its glTF is ~480 MB. Trees get built lean in Blender (BLENDER_GUIDE.md).
MODELS = {"metal_trash_can": "1k", "fire_hydrant": "1k"}


def get(url, dest):
    if os.path.exists(dest):
        return
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    print("  ", os.path.relpath(dest, ROOT))
    with open_url(url) as r, open(dest + ".part", "wb") as f:
        f.write(r.read())
    os.replace(dest + ".part", dest)


def info(asset_id):
    with open_url(API + asset_id) as r:
        return json.load(r)


def main():
    for tid, res in TEXTURES.items():
        print("texture", tid)
        d = info(tid)
        for key, short in (("Diffuse", "diff"), ("nor_gl", "nor_gl"), ("arm", "arm")):
            get(d[key][res]["jpg"]["url"], os.path.join(ROOT, "textures", tid, f"{tid}_{short}_{res}.jpg"))
    for hid, res in HDRIS.items():
        print("hdri", hid)
        d = info(hid)
        get(d["hdri"][res]["hdr"]["url"], os.path.join(ROOT, "hdri", f"{hid}_{res}.hdr"))
    for mid, res in MODELS.items():
        print("model", mid)
        g = info(mid)["gltf"][res]["gltf"]
        base = os.path.join(ROOT, "polyhaven", mid)
        get(g["url"], os.path.join(base, f"{mid}_{res}.gltf"))
        for rel, inc in g["include"].items():
            get(inc["url"], os.path.join(base, rel))
    print("done")


if __name__ == "__main__":
    sys.exit(main())
