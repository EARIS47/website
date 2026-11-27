
"""EARIS backend configuration.

Settings can be provided through environment variables or backend/.env.
Relative model paths are resolved from the backend directory.
"""

import os
from pathlib import Path


# ============================================================
# BASE DIRECTORY
# ============================================================

BASE_DIR = Path(__file__).resolve().parent.parent


# ============================================================
# ENVIRONMENT VARIABLES
# ============================================================

def _load_dotenv(path: Path) -> None:
    """Load a simple .env file without requiring python-dotenv."""
    if not path.is_file():
        return

    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()

        if not line or line.startswith("#") or "=" not in line:
            continue

        if line.startswith("export "):
            line = line[len("export "):].lstrip()

        key, _, val = line.partition("=")
        key = key.strip()
        val = val.strip()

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
    """Support both EARIS_ and legacy OCEDA_ environment variables."""
    return os.getenv(
        f"EARIS_{name}",
        os.getenv(f"OCEDA_{name}", default)
    )


def _path(name: str, default: Path) -> Path:
    """
    Resolve configured paths.

    Priority:
    1. Existing path from environment variable.
    2. Default path relative to backend/.
    """
    configured = _compat_env(name, str(default))
    candidate = Path(configured).expanduser()

    if not candidate.is_absolute():
        candidate = BASE_DIR / candidate

    candidate = candidate.resolve()
    default = default.resolve()

    if candidate.is_file() or candidate.is_dir():
        return candidate

    if default.is_file() or default.is_dir():
        return default

    # Return configured path to make missing-path errors diagnosable.
    return candidate


# ============================================================
# DATA DIRECTORIES
# ============================================================

DATA_DIR = _path("DATA_DIR", BASE_DIR / "data")

DB_PATH = DATA_DIR / "oceda.db"
CAPTURE_DIR = DATA_DIR / "captures"
HEATMAP_DIR = DATA_DIR / "heatmaps"
OUTBOX_DIR = DATA_DIR / "outbox"
AVATAR_DIR = DATA_DIR / "avatars"
SEGMENTATION_DIR = DATA_DIR / "segmentations"

MAX_AVATAR_MB = int(_compat_env("MAX_AVATAR_MB", "5"))


# ============================================================
# AUTHENTICATION AND DEMO SETTINGS
# ============================================================

DEMO_EMAIL = _compat_env("DEMO_EMAIL", "dr.sari@earis.local")
DEMO_PASSWORD = _compat_env("DEMO_PASSWORD", "earis123")
DEMO_NAME = _compat_env("DEMO_NAME", "Dr. Dewi Sari")

DEMO_DEVICE_TOKEN = _compat_env(
    "DEVICE_TOKEN",
    "earis-dev-device-token"
)

OPEN_SIGNUP = _compat_env("OPEN_SIGNUP", "1") == "1"
SESSION_HOURS = int(_compat_env("SESSION_HOURS", "12"))

CORS_ORIGINS = [
    origin.strip()
    for origin in _env(
        "EARIS_CORS_ORIGINS",
        os.getenv(
            "OCEDA_CORS_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173"
        )
    ).split(",")
    if origin.strip()
]


# ============================================================
# DEVICE UPLOAD SETTINGS
# ============================================================

MAX_UPLOAD_MB = int(_compat_env("MAX_UPLOAD_MB", "15"))
DEVICE_ONLINE_SECONDS = int(
    _compat_env("DEVICE_ONLINE_SECONDS", "30")
)


# ============================================================
# AI CLASSIFICATION MODEL
# ============================================================

MODEL_PATH = _path(
    "MODEL",
    BASE_DIR / "models" / "model_stage2_partial_finetune_BEST.onnx"
)

MODEL_KIND = _compat_env("MODEL_KIND", "resnet")

LABELS = [
    label.strip()
    for label in _compat_env("LABELS", "Abnormal,Normal").split(",")
]

INPUT_SIZE = int(
    _compat_env(
        "INPUT_SIZE",
        "640" if MODEL_KIND == "yolo" else "224"
    )
)

NORM = _compat_env(
    "NORM",
    "none" if MODEL_KIND == "yolo" else "imagenet"
)

ABNORMAL_THRESHOLD = float(
    _compat_env("ABNORMAL_THRESHOLD", "0.5")
)

HEATMAP_MODE = _compat_env("HEATMAP", "auto")

YOLO_CONF = float(_compat_env("YOLO_CONF", "0.25"))
YOLO_IOU = float(_compat_env("YOLO_IOU", "0.45"))


# ============================================================
# AI SEGMENTATION MODEL (UNET RESNET-34)
# ============================================================

SEG_MODEL_PATH = _path(
    "SEG_MODEL",
    BASE_DIR / "models" / "model_unet_resnet34_BEST.onnx"
)

SEG_INPUT_SIZE = int(_compat_env("SEG_INPUT_SIZE", "256"))


# ============================================================
# EMAIL SETTINGS
# ============================================================

SMTP_HOST = _compat_env("SMTP_HOST", "")
SMTP_PORT = int(_compat_env("SMTP_PORT", "587"))
SMTP_USER = _compat_env("SMTP_USER", "")
SMTP_PASSWORD = _compat_env("SMTP_PASSWORD", "")

SMTP_STARTTLS = _compat_env("SMTP_STARTTLS", "1") == "1"

SMTP_FROM = _compat_env(
    "SMTP_FROM",
    "EARIS <no-reply@earis.local>"
)


# ============================================================
# DIRECTORY INITIALIZATION
# ============================================================

def ensure_dirs():
    """Create required data directories."""
    for directory in (
        DATA_DIR,
        CAPTURE_DIR,
        HEATMAP_DIR,
        SEGMENTATION_DIR,
        OUTBOX_DIR,
        AVATAR_DIR,
    ):
        directory.mkdir(parents=True, exist_ok=True)


# ============================================================
# CONFIGURATION DIAGNOSTICS
# ============================================================

def print_model_config():
    """Print model paths and file availability."""
    print("\n========== EARIS MODEL CONFIGURATION ==========")
    print("Config file       :", Path(__file__).resolve())
    print("Backend directory:", BASE_DIR)

    print("\nClassification model:")
    print("Path             :", MODEL_PATH)
    print("Exists           :", MODEL_PATH.is_file())

    print("\nSegmentation model:")
    print("Path             :", SEG_MODEL_PATH)
    print("Exists           :", SEG_MODEL_PATH.is_file())

    print("================================================\n")

# --- Gemini AI Explanation ---
GEMINI_API_KEY = _compat_env("GEMINI_API_KEY", "")
GEMINI_MODEL = _compat_env("GEMINI_MODEL", "gemini-3.8-flash")