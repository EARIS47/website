
"""All settings come from environment variables (see .env.example).

If backend/.env exists it is loaded automatically, so there is nothing to
'source' or 'export'. Real environment variables always win over the file.
"""

import os
from pathlib import Path


BASE_DIR = Path(__file__).resolve().parent.parent


def _load_dotenv(path: Path) -> None:
    """Tiny .env reader (KEY=value, # comments, optional quotes)."""
    if not path.is_file():
        return

    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()

        if not line or line.startswith("#") or "=" not in line:
            continue

        if line.startswith("export "):
            line = line[len("export "):].lstrip()

        key, _, val = line.partition("=")
        key, val = key.strip(), val.strip()

        if len(val) >= 2 and val[0] == val[-1] and val[0] in "\"'":
            val = val[1:-1]
        else:
            val = val.split(" #")[0].strip()

        if key and val:
            os.environ.setdefault(key, val)


_load_dotenv(BASE_DIR / ".env")


def _env(name, default):
    return os.getenv(name, default)


def _compat_env(name, default):
    return os.getenv(
        f"EARIS_{name}",
        os.getenv(f"OCEDA_{name}", default)
    )


def _path(name, default: Path) -> Path:
    """Relative paths are resolved from backend/, not shell's cwd."""
    p = Path(_compat_env(name, str(default)))
    return p if p.is_absolute() else BASE_DIR / p


# --- Directories ---
DATA_DIR = _path("DATA_DIR", BASE_DIR / "data")

DB_PATH = DATA_DIR / "oceda.db"
CAPTURE_DIR = DATA_DIR / "captures"
HEATMAP_DIR = DATA_DIR / "heatmaps"
OUTBOX_DIR = DATA_DIR / "outbox"
AVATAR_DIR = DATA_DIR / "avatars"
SEGMENTATION_DIR = DATA_DIR / "segmentations"

MAX_AVATAR_MB = int(_compat_env("MAX_AVATAR_MB", "5"))


# --- Auth / seeding ---
DEMO_EMAIL = _compat_env("DEMO_EMAIL", "dr.sari@earis.local")
DEMO_PASSWORD = _compat_env("DEMO_PASSWORD", "CHANGE_THIS_PASSWORD")
DEMO_NAME = _compat_env("DEMO_NAME", "Dr. Dewi Sari")
DEMO_DEVICE_TOKEN = _compat_env("DEVICE_TOKEN", "CHANGE_THIS_DEVICE_TOKEN")

OPEN_SIGNUP = _compat_env("OPEN_SIGNUP", "1") == "1"
SESSION_HOURS = int(_compat_env("SESSION_HOURS", "12"))

CORS_ORIGINS = [
    o.strip()
    for o in _env(
        "EARIS_CORS_ORIGINS",
        os.getenv(
            "OCEDA_CORS_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173"
        )
    ).split(",")
    if o.strip()
]


# --- Device uploads ---
MAX_UPLOAD_MB = int(_compat_env("MAX_UPLOAD_MB", "15"))
DEVICE_ONLINE_SECONDS = int(_compat_env("DEVICE_ONLINE_SECONDS", "30"))


# --- AI Classification ---
# Supported: mobilenetv2 | resnet | yolo
MODEL_KIND = _compat_env("MODEL_KIND", "mobilenetv2").strip().lower()

if MODEL_KIND not in {"mobilenetv2", "resnet", "yolo"}:
    raise ValueError(
        f"Unsupported MODEL_KIND: {MODEL_KIND}. "
        "Use mobilenetv2, resnet, or yolo."
    )

MODEL_PATH = _path(
    "MODEL",
    BASE_DIR / "models" / "best_model_E1_class_weight.onnx"
)

# MobileNetV2 E1:
# output[0] = P(Abnormal), class 0 = Normal, class 1 = Abnormal.
LABELS = [
    s.strip()
    for s in _compat_env("LABELS", "Normal,Abnormal").split(",")
    if s.strip()
]

if MODEL_KIND == "mobilenetv2" and LABELS != ["Normal", "Abnormal"]:
    raise ValueError(
        "MobileNetV2 labels must be ordered exactly as "
        "['Normal', 'Abnormal']."
    )

INPUT_SIZE = int(
    _compat_env(
        "INPUT_SIZE",
        "640" if MODEL_KIND == "yolo" else "224"
    )
)

# Used by the legacy classifier path.
# MobileNetV2 has its own [-1, 1] preprocessing.
NORM = _compat_env(
    "NORM",
    "none" if MODEL_KIND in ("yolo", "mobilenetv2") else "imagenet"
)

ABNORMAL_THRESHOLD = float(
    _compat_env("ABNORMAL_THRESHOLD", "0.5")
)

HEATMAP_MODE = _compat_env("HEATMAP", "auto")
YOLO_CONF = float(_compat_env("YOLO_CONF", "0.25"))
YOLO_IOU = float(_compat_env("YOLO_IOU", "0.45"))


# --- AI Segmentation (UNet ResNet-34) ---
SEG_MODEL_PATH = _path(
    "SEG_MODEL",
    BASE_DIR / "models" / "model_unet_resnet34_BEST.onnx"
)

SEG_INPUT_SIZE = int(_compat_env("SEG_INPUT_SIZE", "256"))


# --- Gemini AI ---
GEMINI_API_KEY = _env("EARIS_GEMINI_API_KEY", "")

GEMINI_MODEL = _env(
    "EARIS_GEMINI_MODEL",
    "gemini-3.1-flash-lite"
)


# --- Email ---
SMTP_HOST = _compat_env("SMTP_HOST", "")
SMTP_PORT = int(_compat_env("SMTP_PORT", "587"))
SMTP_USER = _compat_env("SMTP_USER", "")
SMTP_PASSWORD = _compat_env("SMTP_PASSWORD", "")
SMTP_STARTTLS = _compat_env("SMTP_STARTTLS", "1") == "1"
SMTP_FROM = _compat_env("SMTP_FROM", "EARIS <no-reply@earis.local>")


def ensure_dirs():
    for directory in (
        DATA_DIR,
        CAPTURE_DIR,
        HEATMAP_DIR,
        SEGMENTATION_DIR,
        OUTBOX_DIR,
        AVATAR_DIR,
    ):
        directory.mkdir(parents=True, exist_ok=True)
