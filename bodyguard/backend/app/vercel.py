"""TRD 11장 배포: Vercel serverless entrypoint. Settings come only from Vercel env vars."""

import os

from app.main import create_app
from app.platform_database import apply_platform_database

apply_platform_database(os.environ)
app = create_app()
