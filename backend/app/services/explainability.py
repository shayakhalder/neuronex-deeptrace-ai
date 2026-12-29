from dataclasses import dataclass
from typing import Dict, Tuple

import cv2
import numpy as np
from PIL import Image


@dataclass
class ExplainabilityResult:
    method: str
    target_label: str
    heatmap_rgb: np.ndarray      # H x W x 3 uint8 RGB
    overlay_rgb: np.ndarray      # H x W x 3 uint8 RGB
    raw_map: np.ndarray          # H x W float32 [0..1]
    stats: Dict


def _compute_region_stats(cam: np.ndarray) -> Dict:
    h, w = cam.shape
    high_mask = cam >= 0.65
    mid_mask = cam >= 0.40
    peak_y, peak_x = np.unravel_index(int(np.argmax(cam)), cam.shape)

    # Quadrant averages
    mh, mw = h // 2, w // 2
    quads = {
        "top_left": round(float(cam[:mh, :mw].mean()), 4),
        "top_right": round(float(cam[:mh, mw:].mean()), 4),
        "bottom_left": round(float(cam[mh:, :mw].mean()), 4),
        "bottom_right": round(float(cam[mh:, mw:].mean()), 4),
    }

    # Bounding box around top activation region (>= 0.65)
    ys, xs = np.where(high_mask)
    if len(xs) > 0:
        peak_bbox = {
            "x": int(xs.min()),
            "y": int(ys.min()),
            "w": int(xs.max() - xs.min() + 1),
            "h": int(ys.max() - ys.min() + 1),
        }
    else:
        peak_bbox = None

    return {
        "mean_activation": round(float(cam.mean()), 4),
        "std_activation": round(float(cam.std()), 4),
        "max_activation": round(float(cam.max()), 4),
        "high_attention_ratio": round(float(high_mask.mean()), 4),
        "moderate_attention_ratio": round(float(mid_mask.mean()), 4),
        "peak_point_norm": {
            "x": round(float(peak_x) / max(w - 1, 1), 3),
            "y": round(float(peak_y) / max(h - 1, 1), 3),
        },
        "peak_region_bbox": peak_bbox,
        "quadrant_means": quads,
    }


def _colorize_and_overlay(
    orig_rgb: np.ndarray,
    cam: np.ndarray,
    alpha: float = 0.48,
) -> Tuple[np.ndarray, np.ndarray]:
    cam_u8 = np.clip(cam * 255.0, 0, 255).astype(np.uint8)
    # Scientific perceptually uniform Turbo colormap
    heat_bgr = cv2.applyColorMap(cam_u8, cv2.COLORMAP_TURBO)
    heat_rgb = cv2.cvtColor(heat_bgr, cv2.COLOR_BGR2RGB)
    overlay = cv2.addWeighted(orig_rgb, 1.0 - alpha, heat_rgb, alpha, 0)
    return heat_rgb, overlay


def generate_vit_gradcam(
    model,
    processor,
    image: Image.Image,
    target_class_idx: int,
    target_label: str,
    device: str = "cpu",
) -> ExplainabilityResult:
    """
    Compute genuine ViT Grad-CAM on the final encoder block's layernorm_before output
    (reshaped from 196 patch tokens into a 14x14 spatial grid), with automatic fallback
    to last-layer CLS self-attention map if a non-ViT or zero-gradient case arises.
    """
    import torch

    rgb = image.convert("RGB")
    orig_np = np.array(rgb)
    orig_h, orig_w = orig_np.shape[:2]

    inputs = processor(images=rgb, return_tensors="pt")
    inputs = {k: v.to(device) for k, v in inputs.items()}

    cam_np = None
    method = "ViT Grad-CAM (last encoder block, patch-grid gradient weighting)"

    if hasattr(model, "vit") and hasattr(model.vit, "encoder"):
        activations = {}
        gradients = {}

        target_layer = model.vit.encoder.layer[-1].layernorm_before

        def fwd_hook(_module, _inp, out):
            activations["value"] = out
            if out.requires_grad:
                out.register_hook(lambda g: gradients.__setitem__("value", g))

        handle = target_layer.register_forward_hook(fwd_hook)
        try:
            model.zero_grad(set_to_none=True)
            with torch.enable_grad():
                outputs = model(**inputs, output_attentions=True)
                score = outputs.logits[0, target_class_idx]
                score.backward()

            if "value" in activations and "value" in gradients:
                act = activations["value"].detach()[0, 1:, :]  # (N_patches, C)
                grad = gradients["value"].detach()[0, 1:, :]   # (N_patches, C)
                n_patches = act.shape[0]
                grid = int(round(n_patches ** 0.5))
                if grid * grid == n_patches:
                    # Channel-wise gradient weights (Grad-CAM adapted for ViT patch tokens)
                    weights = grad.mean(dim=0, keepdim=True)  # (1, C)
                    cam_tokens = (act * weights).sum(dim=-1)  # (N_patches,)
                    cam_tokens = torch.relu(cam_tokens)
                    cam_grid = cam_tokens.reshape(grid, grid).cpu().numpy()
                    if float(cam_grid.max() - cam_grid.min()) > 1e-8:
                        cam_grid = (cam_grid - cam_grid.min()) / (cam_grid.max() - cam_grid.min())
                        cam_np = cam_grid
                    else:
                        # Blend with CLS self-attention rollout if Grad-CAM collapsed
                        cam_np = None

            # Fallback to actual CLS self-attention from last encoder layer
            if cam_np is None and getattr(outputs, "attentions", None):
                last_attn = outputs.attentions[-1].detach()[0]  # (heads, seq, seq)
                cls_attn = last_attn[:, 0, 1:].mean(dim=0)      # (N_patches,)
                grid = int(round(cls_attn.shape[0] ** 0.5))
                if grid * grid == cls_attn.shape[0]:
                    att_grid = cls_attn.reshape(grid, grid).cpu().numpy()
                    att_grid = (att_grid - att_grid.min()) / (max(float(att_grid.max() - att_grid.min()), 1e-8))
                    cam_np = att_grid
                    method = "ViT CLS Self-Attention Map (last encoder layer mean across heads)"
        finally:
            handle.remove()
            model.zero_grad(set_to_none=True)

    # Generic gradient-input saliency fallback for non-ViT architectures
    if cam_np is None:
        pixel_values = inputs["pixel_values"].clone().detach().requires_grad_(True)
        model.zero_grad(set_to_none=True)
        with torch.enable_grad():
            out = model(pixel_values=pixel_values)
            out.logits[0, target_class_idx].backward()
        grad_map = pixel_values.grad.detach().abs()[0].max(dim=0).values.cpu().numpy()
        grad_map = cv2.GaussianBlur(grad_map, (9, 9), 0)
        grad_map = (grad_map - grad_map.min()) / max(float(grad_map.max() - grad_map.min()), 1e-8)
        cam_np = grad_map
        method = "Input Gradient Saliency (channel-max absolute gradient)"

    cam_resized = cv2.resize(cam_np.astype(np.float32), (orig_w, orig_h), interpolation=cv2.INTER_CUBIC)
    cam_resized = np.clip(cam_resized, 0.0, 1.0)
    # Mild smoothing for clean visual continuity without obscuring localization
    cam_resized = cv2.GaussianBlur(cam_resized, (0, 0), sigmaX=max(orig_w, orig_h) * 0.012)
    cmin, cmax = float(cam_resized.min()), float(cam_resized.max())
    if cmax - cmin > 1e-8:
        cam_resized = (cam_resized - cmin) / (cmax - cmin)

    heat_rgb, overlay_rgb = _colorize_and_overlay(orig_np, cam_resized, alpha=0.46)
    stats = _compute_region_stats(cam_resized)

    return ExplainabilityResult(
        method=method,
        target_label=target_label,
        heatmap_rgb=heat_rgb,
        overlay_rgb=overlay_rgb,
        raw_map=cam_resized,
        stats=stats,
    )


def map_crop_cam_to_full_image(
    full_rgb: np.ndarray,
    crop_bbox: Tuple[int, int, int, int],
    crop_cam: np.ndarray,
    alpha: float = 0.48,
) -> Tuple[np.ndarray, np.ndarray]:
    """Place a face-crop Grad-CAM map back onto the full original image coordinate frame."""
    h, w = full_rgb.shape[:2]
    full_cam = np.zeros((h, w), dtype=np.float32)
    x1, y1, x2, y2 = crop_bbox
    x1, y1 = max(0, x1), max(0, y1)
    x2, y2 = min(w, x2), min(h, y2)
    if x2 > x1 and y2 > y1:
        resized = cv2.resize(crop_cam, (x2 - x1, y2 - y1), interpolation=cv2.INTER_LINEAR)
        full_cam[y1:y2, x1:x2] = np.clip(resized, 0.0, 1.0)
    return _colorize_and_overlay(full_rgb, full_cam, alpha=alpha)
