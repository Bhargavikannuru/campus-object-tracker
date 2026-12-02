import math
from typing import Dict, List, Tuple
import cv2
import numpy as np


def _classify_color_name(r: float, g: float, b: float) -> str:
    rgb = np.uint8([[[int(b), int(g), int(r)]]])
    hsv = cv2.cvtColor(rgb, cv2.COLOR_BGR2HSV)[0][0]
    h = float(hsv[0]) * 2.0  # 0..360
    s = float(hsv[1]) / 255.0
    v = float(hsv[2]) / 255.0

    if v < 0.18:
        return "Black"
    if s < 0.16:
        if v > 0.78:
            return "White"
        if v > 0.50:
            return "Light Grey"
        return "Charcoal Grey"
    if h < 18 or h >= 342:
        return "Maroon" if v < 0.45 else "Red"
    if h < 42:
        return "Brown" if v < 0.55 else "Orange"
    if h < 68:
        return "Khaki" if s < 0.45 else "Yellow"
    if h < 160:
        return "Olive Green" if v < 0.42 else "Green"
    if h < 200:
        return "Teal"
    if h < 252:
        return "Navy Blue" if v < 0.45 else "Blue"
    if h < 292:
        return "Purple"
    return "Pink"


def extract_color_profile_bgr(crop_bgr: np.ndarray) -> Dict[str, object]:
    """Extract 24-bin normalized HSV histogram and dominant color from a BGR crop."""
    if crop_bgr is None or crop_bgr.size == 0:
        return {
            "dominantHex": "#64748b",
            "dominantName": "Grey",
            "histogram": [0.0] * 24,
        }

    sample = cv2.resize(crop_bgr, (48, 48), interpolation=cv2.INTER_AREA)
    hsv = cv2.cvtColor(sample, cv2.COLOR_BGR2HSV)

    hist = [0.0] * 24
    total_w = 0.0
    w_rgb = [0.0, 0.0, 0.0]
    chrom_w = 0.0
    c_rgb = [0.0, 0.0, 0.0]

    for y in range(48):
        for x in range(48):
            dx = (x / 48.0) - 0.5
            dy = (y / 48.0) - 0.5
            dist = math.sqrt(dx * dx + dy * dy)
            weight = 1.5 if dist < 0.35 else 0.7

            b, g, r = [float(v) for v in sample[y, x]]
            h_deg = float(hsv[y, x, 0]) * 2.0
            s_norm = float(hsv[y, x, 1]) / 255.0
            v_norm = float(hsv[y, x, 2]) / 255.0

            if s_norm >= 0.18 and v_norm >= 0.15:
                h_bin = min(17, int(h_deg / 20.0))
                hist[h_bin] += weight
                chrom_w += weight
                c_rgb[0] += r * weight
                c_rgb[1] += g * weight
                c_rgb[2] += b * weight
            else:
                v_bin = min(5, int(v_norm * 6.0))
                hist[18 + v_bin] += weight

            total_w += weight
            w_rgb[0] += r * weight
            w_rgb[1] += g * weight
            w_rgb[2] += b * weight

    norm = math.sqrt(sum(v * v for v in hist)) or 1.0
    norm_hist = [round(v / norm, 5) for v in hist]

    use_chrom = chrom_w > total_w * 0.28
    dom_r = (c_rgb[0] / chrom_w) if use_chrom else (w_rgb[0] / (total_w or 1.0))
    dom_g = (c_rgb[1] / chrom_w) if use_chrom else (w_rgb[1] / (total_w or 1.0))
    dom_b = (c_rgb[2] / chrom_w) if use_chrom else (w_rgb[2] / (total_w or 1.0))

    dom_hex = "#{:02x}{:02x}{:02x}".format(
        max(0, min(255, round(dom_r))),
        max(0, min(255, round(dom_g))),
        max(0, min(255, round(dom_b))),
    )

    return {
        "dominantHex": dom_hex,
        "dominantName": _classify_color_name(dom_r, dom_g, dom_b),
        "histogram": norm_hist,
    }


def cosine_similarity(a: List[float], b: List[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0 or nb == 0:
        return 0.0
    return max(0.0, min(1.0, dot / (na * nb)))
