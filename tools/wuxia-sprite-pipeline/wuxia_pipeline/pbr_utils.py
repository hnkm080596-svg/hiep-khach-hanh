"""Pure NumPy/Pillow PBR texture unpacking utilities for Unity DXT5nm and mask maps."""

from __future__ import annotations

import numpy as np
from PIL import Image


def unpack_unity_normal_dxt5nm(normal_rgba: Image.Image | np.ndarray) -> tuple[np.ndarray, bool]:
    """Unpack Unity DXT5nm normal map (R~1, G=ny, A=nx) to OpenGL tangent-space RGB uint8."""
    arr = np.asarray(normal_rgba.convert("RGBA") if isinstance(normal_rgba, Image.Image) else normal_rgba, dtype=np.float32) / 255.0
    if arr.ndim != 3 or arr.shape[2] < 4:
        raise ValueError(f"Expected HxWx4 RGBA normal image, got shape {arr.shape}")

    r_ch, g_ch, a_ch = arr[:, :, 0], arr[:, :, 1], arr[:, :, 3]
    is_dxt5nm = bool((r_ch.min() > 0.98) and (g_ch.std() > 0.005) and (a_ch.std() > 0.005))
    if is_dxt5nm:
        nx = a_ch * 2.0 - 1.0
        ny = g_ch * 2.0 - 1.0
        nz = np.sqrt(np.clip(1.0 - nx * nx - ny * ny, 0.0, 1.0))
        out_n = np.stack([a_ch, g_ch, nz * 0.5 + 0.5], axis=2)
    else:
        out_n = arr[:, :, :3]
    n_u8 = np.clip(np.round(out_n * 255.0), 0, 255).astype(np.uint8)
    return n_u8, is_dxt5nm


def split_unity_mask_map(mask_rgba: Image.Image | np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Split Unity mask map (R=Metallic, G=AO, A=Smoothness) into uint8 (metallic, ao, roughness)."""
    arr = np.asarray(mask_rgba.convert("RGBA") if isinstance(mask_rgba, Image.Image) else mask_rgba, dtype=np.float32)
    if arr.ndim != 3 or arr.shape[2] < 4:
        raise ValueError(f"Expected HxWx4 RGBA mask image, got shape {arr.shape}")

    metallic = np.clip(np.round(arr[:, :, 0]), 0, 255).astype(np.uint8)
    ao = np.clip(np.round(arr[:, :, 1]), 0, 255).astype(np.uint8)
    roughness = np.clip(np.round(255.0 - arr[:, :, 3]), 0, 255).astype(np.uint8)
    return metallic, ao, roughness
