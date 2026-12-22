"""Cuts the fsaverage template MRI into the backdrop images of the sLORETA slice view.

usage: python build-mri-slices.py <fsaverage/mri dir> <out dir>     (needs nibabel, scipy, pillow)

Writes mri-{axial,coronal,sagittal}.webp to <out dir> (public/models): one tile per 5 mm plane of the
kernel's voxel grid, 1 mm per pixel, the tissue around the brain dimmed. Ranges and tile order must match
components/sloreta/mriSlices.ts. fsaverage is FreeSurfer's average of 40 people, the same template
as public/models/brain.glb and the head model of the kernel; its scanner coordinates are MNI mm.
"""
import sys
import nibabel as nib
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

SRC, OUT = sys.argv[1:3]
RANGE = {'x': (-95, 95), 'y': (-125, 95), 'z': (-75, 112)}
PLANES = {'axial': range(-70, 86, 5), 'coronal': range(-90, 71, 5), 'sagittal': range(-75, 76, 5)}
COLUMNS = 8
SURROUND = 0.35  # brightness of skull and scalp relative to the brain

t1 = nib.load(f'{SRC}/T1.mgz')
brain = nib.load(f'{SRC}/brain.mgz')
inside = gaussian_filter((np.asarray(brain.dataobj) > 0).astype(float), 0.7)
volume = np.asarray(t1.dataobj, dtype=float) * (SURROUND + (1 - SURROUND) * inside)
to_voxel = np.linalg.inv(t1.affine)
up = lambda k: np.arange(RANGE[k][0], RANGE[k][1] + 1)
down = lambda k: up(k)[::-1]

for plane, coords in PLANES.items():
    tiles = []
    for at in coords:
        if plane == 'axial':
            r, c = np.meshgrid(down('y'), up('x'), indexing='ij'); mni = (c, r, np.full_like(c, at))
        elif plane == 'coronal':
            r, c = np.meshgrid(down('z'), up('x'), indexing='ij'); mni = (c, np.full_like(c, at), r)
        else:
            r, c = np.meshgrid(down('z'), up('y'), indexing='ij'); mni = (np.full_like(c, at), c, r)
        ijk = np.tensordot(to_voxel[:3, :3], np.stack(mni), 1) + to_voxel[:3, 3][:, None, None]
        tiles.append(map_coordinates(volume, ijk, order=1))
    h, w = tiles[0].shape
    rows = -(-len(tiles) // COLUMNS)
    sheet = np.zeros((rows * h, COLUMNS * w))
    for i, t in enumerate(tiles):
        y, x = divmod(i, COLUMNS)
        sheet[y * h:(y + 1) * h, x * w:(x + 1) * w] = t
    Image.fromarray(np.clip(sheet * 1.45, 0, 255).astype(np.uint8)).save(f'{OUT}/mri-{plane}.webp', quality=82, method=6)
    print(plane, len(tiles), 'tiles of', w, 'x', h)
