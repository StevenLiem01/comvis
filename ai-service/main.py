import io
import os
from pathlib import Path
from typing import Optional
import torch
import torchvision
from fastapi import FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, ImageOps
from torchvision.models.detection.faster_rcnn import FastRCNNPredictor
from torchvision.ops import nms
from torchvision.transforms import functional as F
from ultralytics import YOLO

app = FastAPI(title="Bottlix AI Inference Service")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

SERVICE_DIR = Path(__file__).resolve().parent
MODELS_DIR = SERVICE_DIR / "models"

configured_yolo_path = os.getenv("MODEL_PATH")
YOLO_PATH = (
    Path(configured_yolo_path)
    if configured_yolo_path
    else MODELS_DIR / "best.pt"
)
if not YOLO_PATH.is_absolute():
    YOLO_PATH = SERVICE_DIR / YOLO_PATH
YOLO_PATH = YOLO_PATH.resolve()

configured_frcnn_path = os.getenv("FRCNN_MODEL_PATH")
FRCNN_PATH = (
    Path(configured_frcnn_path)
    if configured_frcnn_path
    else MODELS_DIR / "fasterrcnn_resnet50_best.pth"
)
if not FRCNN_PATH.is_absolute():
    FRCNN_PATH = SERVICE_DIR / FRCNN_PATH
FRCNN_PATH = FRCNN_PATH.resolve()

CLASS_NAMES = ["bening", "biru", "hijau", "kuning", "putih"]
MAX_FRAME_BYTES = 2 * 1024 * 1024
DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")


def normalize_model_name(model_name: Optional[str]) -> str:
    if not model_name:
        return "YOLOv8s"
    cleaned = model_name.strip().lower().replace("-", "").replace("_", "").replace(" ", "")
    if cleaned in ("fasterrcnn", "fasterrcnnresnet50", "frcnn"):
        return "Faster R-CNN"
    if cleaned in ("yolov8s", "yolov8", "yolo"):
        return "YOLOv8s"
    raise HTTPException(
        status_code=422,
        detail=f"Unsupported model_name '{model_name}'. Choose 'YOLOv8s' or 'Faster R-CNN'.",
    )


def validate_conf_thresh(value: float) -> None:
    if not 0.10 <= value <= 0.95:
        raise HTTPException(status_code=422, detail="conf_thresh must be between 0.10 and 0.95")


def load_faster_rcnn(weights_path: Path, num_classes: int = 6):
    # 5 kelas botol + 1 kelas background (indeks 0)
    frcnn = torchvision.models.detection.fasterrcnn_resnet50_fpn(weights=None)
    in_features = frcnn.roi_heads.box_predictor.cls_score.in_features
    frcnn.roi_heads.box_predictor = FastRCNNPredictor(in_features, num_classes)

    checkpoint = torch.load(str(weights_path), map_location=DEVICE)
    if isinstance(checkpoint, dict):
        state_dict = (
            checkpoint.get("model_state_dict")
            or checkpoint.get("state_dict")
            or checkpoint.get("model")
            or checkpoint
        )
    else:
        state_dict = checkpoint

    frcnn.load_state_dict(state_dict)
    frcnn.to(DEVICE).eval()
    return frcnn


if not YOLO_PATH.is_file():
    raise FileNotFoundError(f"YOLOv8s weights not found at {YOLO_PATH}")

yolo_model = YOLO(str(YOLO_PATH))
print(f"YOLOv8s model loaded: {YOLO_PATH}")

frcnn_model = None
if FRCNN_PATH.is_file():
    frcnn_model = load_faster_rcnn(FRCNN_PATH, num_classes=len(CLASS_NAMES) + 1)
    print(f"Faster R-CNN model loaded on {DEVICE}: {FRCNN_PATH}")
else:
    print(f"Warning: Faster R-CNN weights not found at {FRCNN_PATH}")


@app.get("/health")
def health_check():
    available = ["YOLOv8s"] + (["Faster R-CNN"] if frcnn_model is not None else [])
    return {
        "status": "ok",
        "default_model": "YOLOv8s",
        "available_models": available,
        "device": str(DEVICE),
        "classes": CLASS_NAMES,
    }


async def read_rgb_frame(request: Request, width: int, height: int, bytes_per_row: int):
    frame_bytes = bytearray()
    async for chunk in request.stream():
        frame_bytes.extend(chunk)
        if len(frame_bytes) > MAX_FRAME_BYTES:
            raise HTTPException(status_code=413, detail="Frame is larger than the 2 MB limit")

    if len(frame_bytes) != bytes_per_row * height:
        raise HTTPException(status_code=400, detail="Frame data size does not match the supplied dimensions")

    try:
        return Image.frombytes(
            "RGB", (width, height), bytes(frame_bytes), "raw", "BGRX", bytes_per_row, 1
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=f"Invalid RGB frame: {exc}") from exc


def infer_yolo(image: Image.Image, conf_thresh: float):
    results = yolo_model.predict(image, imgsz=960, conf=conf_thresh, iou=0.5, agnostic_nms=True, verbose=False)[0]
    detections = []
    summary = {name: 0 for name in CLASS_NAMES}

    for box, cls_id, conf in zip(results.boxes.xyxy, results.boxes.cls, results.boxes.conf):
        cid = int(cls_id.item())
        if not 0 <= cid < len(CLASS_NAMES):
            continue
        cname = CLASS_NAMES[cid]
        bbox = [round(float(coord)) for coord in box.tolist()]
        detections.append({
            "class_id": cid,
            "class_name": cname,
            "confidence": round(float(conf.item()), 4),
            "bbox": bbox,
        })
        summary[cname] += 1

    return detections, summary


def infer_frcnn(image: Image.Image, conf_thresh: float):
    if frcnn_model is None:
        raise HTTPException(
            status_code=503,
            detail=f"Faster R-CNN weights not found at {FRCNN_PATH}",
        )

    img_tensor = F.to_tensor(image).to(DEVICE)
    with torch.no_grad():
        output = frcnn_model([img_tensor])[0]

    boxes = output["boxes"]
    labels = output["labels"]
    scores = output["scores"]

    keep_conf = scores >= conf_thresh
    boxes = boxes[keep_conf]
    labels = labels[keep_conf]
    scores = scores[keep_conf]

    if len(boxes) > 0:
        keep_nms = nms(boxes, scores, iou_threshold=0.5)
        boxes = boxes[keep_nms]
        labels = labels[keep_nms]
        scores = scores[keep_nms]

    detections = []
    summary = {name: 0 for name in CLASS_NAMES}

    for box, label, score in zip(boxes.cpu(), labels.cpu(), scores.cpu()):
        # Indeks 0 pada Faster R-CNN adalah background; kelas botol dimulai dari 1..5
        cid = int(label.item()) - 1
        if not 0 <= cid < len(CLASS_NAMES):
            continue
        cname = CLASS_NAMES[cid]
        bbox = [round(float(coord)) for coord in box.tolist()]
        detections.append({
            "class_id": cid,
            "class_name": cname,
            "confidence": round(float(score.item()), 4),
            "bbox": bbox,
        })
        summary[cname] += 1

    return detections, summary


def infer_image(image: Image.Image, tray_id: str, conf_thresh: float, model_name: Optional[str] = "YOLOv8s"):
    selected_model = normalize_model_name(model_name)
    width, height = image.size

    if selected_model == "Faster R-CNN":
        detections, summary = infer_frcnn(image, conf_thresh)
    else:
        detections, summary = infer_yolo(image, conf_thresh)

    summary["total_bottles"] = sum(summary.values())

    return {
        "tray_id": tray_id,
        "model_name": selected_model,
        "image_size": {"width": width, "height": height},
        "detections": detections,
        "summary": summary,
    }


@app.post("/predict")
async def predict(
    file: UploadFile = File(...),
    tray_id: str = Form("TR-001"),
    conf_thresh: float = Form(0.50),
    model_name: str = Form("YOLOv8s"),
):
    validate_conf_thresh(conf_thresh)

    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Uploaded file must be an image")

    contents = await file.read()
    try:
        image = ImageOps.exif_transpose(Image.open(io.BytesIO(contents))).convert("RGB")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid image file: {exc}")

    return infer_image(image, tray_id, conf_thresh, model_name)


@app.post("/predict/rgb")
async def predict_rgb(
    request: Request,
    frame_width: int = Header(..., alias="X-Frame-Width"),
    frame_height: int = Header(..., alias="X-Frame-Height"),
    bytes_per_row: int = Header(..., alias="X-Frame-Bytes-Per-Row"),
    pixel_format: str = Header(..., alias="X-Frame-Pixel-Format"),
    conf_thresh: float = Header(0.50, alias="X-Confidence-Threshold"),
    model_name: str = Header("YOLOv8s", alias="X-Model-Name"),
):
    validate_conf_thresh(conf_thresh)
    if not 1 <= frame_width <= 1280 or not 1 <= frame_height <= 1280:
        raise HTTPException(status_code=400, detail="Invalid frame dimensions")
    if pixel_format != "rgb-bgra-8-bit":
        raise HTTPException(status_code=415, detail=f"Unsupported frame pixel format: {pixel_format}")

    expected_row_bytes = frame_width * 4
    if bytes_per_row < expected_row_bytes:
        raise HTTPException(status_code=400, detail="Frame row stride is smaller than its pixel width")
    if bytes_per_row * frame_height > MAX_FRAME_BYTES:
        raise HTTPException(status_code=413, detail="Frame is larger than the 2 MB limit")

    image = await read_rgb_frame(request, frame_width, frame_height, bytes_per_row)

    return infer_image(image, "LIVE", conf_thresh, model_name)