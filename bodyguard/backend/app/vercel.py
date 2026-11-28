"""TRD 11장 배포: Vercel serverless entrypoint. Settings come only from Vercel env vars."""

from app.main import create_app

app = create_app()
