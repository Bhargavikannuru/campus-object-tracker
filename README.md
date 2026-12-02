# Campus Object Tracker

**HackAP – Campus Vision AI (PS3: Object Discovery, Path Tracing & Visual Lineage)**

A modular, evidence-backed CCTV object discovery and cross-camera path tracing dashboard. It extracts frames from uploaded campus CCTV footage, runs real pre-trained YOLO object detection, crops detected items (such as backpacks, handbags, suitcases, laptops, and people), computes visual appearance features, and supports operator-verified chronological timelines.

---

## Key Capabilities & Integrity Guarantees

- **Real Pre-Trained YOLO Inference (Zero Fabricated Detections)**:
  - **Built-in Browser YOLO Engine**: Uses `@huggingface/transformers` (`Xenova/yolos-tiny` / `Xenova/yolos-small` ONNX weights) running directly in-browser on HTML5 `<canvas>` frames extracted from uploaded videos.
  - **External Python OpenCV + YOLOv8 Backend (`/backend`)**: Optional FastAPI service using `cv2.VideoCapture` and Ultralytics `YOLOv8` (`yolov8n.pt`) for heavy video decoding, RTSP/AVI/MKV support, and GPU inference.
- **Evidence-Backed Cross-Camera Matching**:
  - Computes 24-bin normalized HSV color histograms and bounding-box aspect ratios from actual cropped detection pixels.
  - Cross-camera automated matches are always labeled **Possible cross-camera match · Unverified** with similarity percentages until manually confirmed by an operator into an Object Lineage.
- **Persistent Workspace Storage**:
  - Node.js + Express (`server.ts`) persists uploaded camera metadata, extracted frames, detections, crops, and verified timelines in `data/tracker-store.json`.

---

## Project Architecture

```text
├── server.ts                  # Express server + Vite dev middleware + JSON persistence API (/api/*)
├── src/
│   ├── App.tsx                # Root workspace routing and state orchestration
│   ├── types/tracker.ts       # Domain interfaces (CameraFeed, DetectionObservation, ObjectLineage)
│   ├── services/
│   │   ├── yoloBrowserEngine.ts   # HTML5 video frame extraction + Browser YOLO ONNX inference
│   │   ├── colorFeatures.ts       # Canvas pixel 24-bin HSV histogram & dominant color extractor
│   │   ├── visualMatcher.ts       # Cosine-similarity cross-camera candidate ranking
│   │   └── apiClient.ts           # Persistence API + Python CV backend client
│   ├── components/
│   │   ├── Layout.tsx             # Compact sidebar & header shell
│   │   ├── BoundingBoxCanvas.tsx  # Interactive SVG bounding-box & confidence overlay
│   │   └── BackendGuideModal.tsx  # Engine switcher & Python backend connectivity tester
│   └── pages/
│       ├── DashboardPage.tsx      # Overview of cameras, class counts & recent crops
│       ├── UploadPage.tsx         # Multi-video upload, Camera ID assignment & processing queue
│       ├── DetectionPage.tsx      # Frame scrubber, bounding box inspector & lineage assignment
│       ├── SearchPage.tsx         # Attribute search & visual similarity crop/photo search
│       └── TimelinePage.tsx       # Chronological evidence timeline & CSV/JSON export
└── backend/                   # Standalone Python OpenCV + Ultralytics YOLOv8 backend
    ├── requirements.txt
    └── app/
        ├── main.py                # FastAPI endpoints (/health, /api/detect-video)
        ├── detector.py            # OpenCV VideoCapture + YOLOv8 inference + crop extraction
        └── matcher.py             # OpenCV HSV color histogram & cosine similarity
```

---

## Features Requiring the External Python Backend

The web application works immediately in **Browser YOLO (ONNX)** mode for standard MP4, WebM, MOV, and image files. The external Python backend (`/backend`) is required when you need:

1. **Non-browser video codecs/containers** (e.g. `.avi`, `.mkv`, H.265/HEVC CCTV exports, or RTSP stream ingestion via `cv2.VideoCapture`).
2. **Native Ultralytics YOLOv8 models** (`yolov8n.pt`, `yolov8s.pt`, or custom-trained campus `.pt` weights) with CUDA/MPS GPU acceleration.
3. **High-volume batch frame processing** offloaded from browser memory to a dedicated Python server.

---

## Local Setup & Run Instructions

### 1. Frontend + Persistence Server (Node.js)

Requires **Node.js 20+**.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

For a production build:

```bash
npm run build
NODE_ENV=production npm start
```

### 2. Optional Python OpenCV + YOLOv8 Backend

Requires **Python 3.10+**.

```bash
cd backend
python -m venv .venv
source .venv/bin/activate      # On Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Then open **Detection Engine** in the sidebar of the web app, select **Python OpenCV + YOLOv8 Server**, confirm the endpoint (`http://localhost:8000`), and click **Test Connection**.
