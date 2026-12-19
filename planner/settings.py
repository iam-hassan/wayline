import os
from pathlib import Path
from secrets import token_urlsafe

BASE_DIR = Path(__file__).resolve().parent.parent
SECRET_KEY = os.getenv("SECRET_KEY") or token_urlsafe(48)
DEBUG = os.getenv("DEBUG") == "1"
ALLOWED_HOSTS = ["127.0.0.1", "localhost", "testserver", "[::1]"]
for key in (
    "ALLOWED_HOSTS",
    "VERCEL_BRANCH_URL",
    "VERCEL_URL",
    "VERCEL_PROJECT_PRODUCTION_URL",
):
    ALLOWED_HOSTS.extend(filter(None, os.getenv(key, "").split(",")))

ROOT_URLCONF = "planner.urls"
INSTALLED_APPS = ["django.contrib.staticfiles"]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
STATIC_URL = "/assets/"
STATIC_ROOT = None
DIST = BASE_DIR / "frontend" / "dist"
WHITENOISE_ROOT = DIST if DIST.exists() else None
WHITENOISE_MAX_AGE = 3600
DATA_UPLOAD_MAX_MEMORY_SIZE = 16384
USE_TZ = True
