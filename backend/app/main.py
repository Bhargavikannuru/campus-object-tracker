import os
import tempfile
import cv2
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from .detector import YoloVideoProcessor

YOLO_MODEL = os.getenv("YOLO_MODEL", "yolov8n.pt")

app = FastAPI(
    title="Campus Object Tracker — Python CV Backend",
    version="1.0.0",
    description="OpenCV frame extraction and Ultralytics YOLOv8 object detection backend.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

processor = YoloVideoProcessor(model_name=YOLO_MODEL)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "yolo_model": YOLO_MODEL,
        "opencv_version": cv2.__version__,
    }


@app.post("/api/detect-video")
async def detect_video(
    file: UploadFile = File(...),
    camera_id: str = Form("CAM-01"),
    location: str = Form("Campus"),
    recorded_start_iso: str = Form(""),
    frame_interval_sec: float = Form(2.0),
    max_frames: int = Form(15),
    confidence_threshold: float = Form(0.45),
    target_classes: str = Form(""),
):
    suffix = os.path.splitext(file.filename or "upload.mp4")[1] or ".mp4"
    is_image = (file.content_type or "").startswith("image/") or suffix.lower() in {
        ".jpg",
        ".jpeg",
        ".png",
        ".webp",
    }

    classes = [c.strip() for c in target_classes.split(",") if c.strip()] if target_classes else []

    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        content = await file.read()
        tmp.write(content)
        tmp_path = tmp.name

    try:
        result = processor.process_file(
            file_path=tmp_path,
            filename=file.filename or "upload",
            is_image=is_image,
            camera_id=camera_id,
            location=location,
            recorded_start_iso=recorded_start_iso,
            frame_interval_sec=frame_interval_sec,
            max_frames=max_frames,
            confidence_threshold=confidence_threshold,
            target_classes=classes,
        )
        return result
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
