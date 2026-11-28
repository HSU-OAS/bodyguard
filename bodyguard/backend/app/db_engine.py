"""NFR-08, TRD 11장 배포: engine for local servers and serverless pooler deploys."""

from sqlalchemy import Engine, create_engine
from sqlalchemy.pool import NullPool

from app.config import Settings


def make_engine(settings: Settings) -> Engine:
    url = settings.database_url.get_secret_value()
    if settings.database_pooled:
        # Transaction pooler: connections are shared between clients, so neither a local pool
        # nor server-side prepared statements may outlive one transaction.
        return create_engine(
            url,
            hide_parameters=True,
            poolclass=NullPool,
            connect_args={"prepare_threshold": None},
        )
    return create_engine(url, hide_parameters=True, pool_pre_ping=True)
