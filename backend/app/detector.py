import base64
import os
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, Tuple
import cv2
import numpy as np
from ultralytics import YOLO

from .matcher import extract_color_profile_bgr


class YoloVideoProcessor:
    def __init__(self, model_name: str = "yolov8n.pt") -> None:
        self.model_name = model_name
        self._model: Optional[YOLO] = None

    @property
    def model(self) -> YOLO:
        if self._model is None:
            self._model = YOLO(self.model_name)
        return self._model

    @staticmethod
    def _encode_jpeg_data_url(bgr_img: np.ndarray, quality: int = 85) -> str:
        ok, buf = cv2.imencode(".jpg", bgr_img, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
        if not ok:
            return ""
        b64 = base64.b64encode(buf.tobytes()).decode("ascii")
        return f"data:image/jpeg;base64,{b64}"

    @staticmethod
    def _resize_frame(frame: np.ndarray, max_width: int = 880) -> np.ndarray:
        h, w = frame.shape[:2]
        if w <= max_width:
            return frame
        scale = max_width / float(w)
        return cv2.resize(frame, (int(round(w * scale)), int(round(h * scale))))

    @staticmethod
    def _obs_code(camera_id: str, idx: int) -> str:
        clean = re.sub(r"[^A-Za-z0-9]", "", camera_id).upper()[:8] or "CAM"
        return f"OBS-{clean}-{idx + 1:04d}"

    def process_file(
        self,
        file_path: str,
        filename: str,
        is_image: bool,
        camera_id: str,
        location: str,
        recorded_start_iso: str,
        frame_interval_sec: float,
        max_frames: int,
        confidence_threshold: float,
        target_classes: List[str],
    ) -> Dict[str, object]:
        feed_id = f"feed_{uuid.uuid4().hex[:10]}"
        try:
            start_dt = datetime.fromisoformat(recorded_start_iso.replace("Z", "+00:00"))
        except ValueError:
            start_dt = datetime.now(timezone.utc)

        class_filter = set(c.strip().lower() for c in target_classes if c.strip())
        extracted_frames: List[Tuple[int, float, np.ndarray]] = []
        duration_sec = 0.0

        if is_image:
            img = cv2.imread(file_path)
            if img is None:
                raise ValueError(f"OpenCV could not decode image: {filename}")
            extracted_frames.append((0, 0.0, self._resize_frame(img)))
        else:
            cap = cv2.VideoCapture(file_path)
            if not cap.isOpened():
                raise ValueError(f"OpenCV could not open video: {filename}")

            fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
            total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
            duration_sec = round(total_frames / fps, 2) if fps > 0 else 0.0

            step_sec = max(0.5, frame_interval_sec)
            t = 0.0
            idx = 0
            while idx < max_frames and (duration_sec <= 0 or t <= duration_sec):
                cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000.0)
                ok, frame = cap.read()
                if not ok:
                    break
                extracted_frames.append((idx, round(t, 2), self._resize_frame(frame)))
                idx += 1
                t += step_sec

            cap.release()

        frames_out = []
        detections_out = []
        frame_w, frame_h = 640, 360

        for f_idx, t_sec, bgr in extracted_frames:
            frame_h, frame_w = bgr.shape[:2]
            frame_id = f"{feed_id}_f{f_idx}"
            ts_iso = (start_dt + timedelta(seconds=t_sec)).isoformat()

            frames_out.append(
                {
                    "id": frame_id,
                    "cameraFeedId": feed_id,
                    "cameraId": camera_id,
                    "frameIndex": f_idx,
                    "timestampSec": t_sec,
                    "timestampIso": ts_iso,
                    "imageDataUrl": self._encode_jpeg_data_url(bgr, quality=82),
                    "width": frame_w,
                    "height": frame_h,
                }
            )

            results = self.model.predict(
                source=bgr,
                conf=confidence_threshold,
                verbose=False,
            )
            for res in results:
                names = res.names
                boxes = res.boxes
                if boxes is None:
                    continue
                for box in boxes:
                    cls_id = int(box.cls[0].item())
                    label = str(names.get(cls_id, str(cls_id))).lower()
                    if class_filter and label not in class_filter:
                        continue

                    conf = float(box.conf[0].item())
                    x1, y1, x2, y2 = [float(v) for v in box.xyxy[0].tolist()]
                    cx1 = max(0, min(frame_w, int(round(x1))))
                    cy1 = max(0, min(frame_h, int(round(y1))))
                    cx2 = max(cx1 + 1, min(frame_w, int(round(x2))))
                    cy2 = max(cy1 + 1, min(frame_h, int(round(y2))))

                    pad = 4
                    sx1 = max(0, cx1 - pad)
                    sy1 = max(0, cy1 - pad)
                    sx2 = min(frame_w, cx2 + pad)
                    sy2 = min(frame_h, cy2 + pad)
                    crop = bgr[sy1:sy2, sx1:sx2]

                    color_profile = extract_color_profile_bgr(crop)
                    aspect_ratio = round((sx2 - sx1) / max(1, sy2 - sy1), 3)

                    detections_out.append(
                        {
                            "id": f"obs_{uuid.uuid4().hex[:10]}",
                            "observationCode": self._obs_code(camera_id, len(detections_out)),
                            "frameId": frame_id,
                            "cameraFeedId": feed_id,
                            "cameraId": camera_id,
                            "location": location,
                            "timestampSec": t_sec,
                            "timestampIso": ts_iso,
                            "label": label,
                            "confidence": round(conf, 3),
                            "bbox": {
                                "xmin": cx1,
                                "ymin": cy1,
                                "xmax": cx2,
                                "ymax": cy2,
                                "normX": round(cx1 / frame_w, 4),
                                "normY": round(cy1 / frame_h, 4),
                                "normW": round((cx2 - cx1) / frame_w, 4),
                                "normH": round((cy2 - cy1) / frame_h, 4),
                            },
                            "cropDataUrl": self._encode_jpeg_data_url(crop, quality=85),
                            "colorProfile": color_profile,
                            "aspectRatio": aspect_ratio,
                            "verifiedStatus": "unverified",
                        }
                    )

        camera_feed = {
            "id": feed_id,
            "cameraId": camera_id,
            "location": location,
            "filename": filename,
            "mediaType": "image" if is_image else "video",
            "durationSec": duration_sec,
            "width": frame_w,
            "height": frame_h,
            "frameIntervalSec": frame_interval_sec,
            "uploadedAt": datetime.now(timezone.utc).isoformat(),
            "recordedStartIso": start_dt.isoformat(),
            "engineUsed": f"Python OpenCV + {self.model_name}",
            "status": "completed",
            "frameCount": len(frames_out),
            "detectionCount": len(detections_out),
        }

        return {
            "camera": camera_feed,
            "frames": frames_out,
            "detections": detections_out,
        }
