import io
import os
from pathlib import Path
from fastapi import FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, ImageOps
from ultralytics import YOLO

app = FastAPI(title="BottleVision AI Inference Service")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

SERVICE_DIR = Path(__file__).resolve().parent
configured_model_path = os.getenv("MODEL_PATH")
MODEL_PATH = (
    Path(configured_model_path)
    if configured_model_path
    else SERVICE_DIR / "models" / "best.pt"
)
if not MODEL_PATH.is_absolute():
    MODEL_PATH = SERVICE_DIR / MODEL_PATH
MODEL_PATH = MODEL_PATH.resolve()
CLASS_NAMES = ["bening", "biru", "hijau", "kuning", "putih"]

if not MODEL_PATH.is_file():
    raise FileNotFoundError(f"Model weights not found at {MODEL_PATH}")

model = YOLO(str(MODEL_PATH))
print(MODEL_PATH, model.ckpt.get('train_args', {}).get('name'), model.ckpt.get('train_args', {}).get('imgsz'))

@app.get("/health")
def health_check():
    return {"status": "ok", "model": "YOLOv8s", "classes": CLASS_NAMES}


def infer_image(image, tray_id, conf_thresh):
    width, height = image.size
    results = model.predict(image, imgsz=960, conf=conf_thresh, iou=0.5, agnostic_nms=True, verbose=False)[0]

    detections = []
    summary = {name: 0 for name in CLASS_NAMES}

    for box, cls_id, conf in zip(results.boxes.xyxy, results.boxes.cls, results.boxes.conf):
        cid = int(cls_id.item())
        cname = CLASS_NAMES[cid]
        bbox = [int(round(float(coord))) for coord in box.tolist()]
        detections.append({
            "class_id": cid,
            "class_name": cname,
            "confidence": round(float(conf.item()), 4),
            "bbox": bbox,
        })
        summary[cname] += 1

    summary["total_bottles"] = sum(summary.values())

    return {
        "tray_id": tray_id,
        "model_name": "YOLOv8s",
        "image_size": {"width": width, "height": height},
        "detections": detections,
        "summary": summary,
    }


@app.post("/predict")
async def predict(
    file: UploadFile = File(...),
    tray_id: str = Form("TR-001"),
    conf_thresh: float = Form(0.50),
):
    if not 0.10 <= conf_thresh <= 0.95:
        raise HTTPException(status_code=422, detail="conf_thresh must be between 0.10 and 0.95")

    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Uploaded file must be an image")

    contents = await file.read()
    try:
        image = ImageOps.exif_transpose(Image.open(io.BytesIO(contents))).convert("RGB")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid image file: {exc}")

    return infer_image(image, tray_id, conf_thresh)


@app.post("/predict/rgb")
async def predict_rgb(
    request: Request,
    frame_width: int = Header(..., alias="X-Frame-Width"),
    frame_height: int = Header(..., alias="X-Frame-Height"),
    bytes_per_row: int = Header(..., alias="X-Frame-Bytes-Per-Row"),
    pixel_format: str = Header(..., alias="X-Frame-Pixel-Format"),
    conf_thresh: float = Header(0.50, alias="X-Confidence-Threshold"),
):
    if not 0.10 <= conf_thresh <= 0.95:
        raise HTTPException(status_code=422, detail="conf_thresh must be between 0.10 and 0.95")
    if not 1 <= frame_width <= 1280 or not 1 <= frame_height <= 1280:
        raise HTTPException(status_code=400, detail="Invalid frame dimensions")
    if pixel_format != "rgb-bgra-8-bit":
        raise HTTPException(status_code=415, detail=f"Unsupported frame pixel format: {pixel_format}")

    expected_row_bytes = frame_width * 4
    if bytes_per_row < expected_row_bytes:
        raise HTTPException(status_code=400, detail="Frame row stride is smaller than its pixel width")
    if bytes_per_row * frame_height > 2 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Frame is larger than the 2 MB limit")

    frame_bytes = bytearray()
    async for chunk in request.stream():
        frame_bytes.extend(chunk)
        if len(frame_bytes) > 2 * 1024 * 1024:
            raise HTTPException(status_code=413, detail="Frame is larger than the 2 MB limit")
    if len(frame_bytes) != bytes_per_row * frame_height:
        raise HTTPException(status_code=400, detail="Frame data size does not match the supplied dimensions")

    try:
        image = Image.frombytes(
            "RGB",
            (frame_width, frame_height),
            bytes(frame_bytes),
            "raw",
            "BGRX",
            bytes_per_row,
            1,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=f"Invalid RGB frame: {exc}") from exc

    return infer_image(image, "LIVE", conf_thresh)