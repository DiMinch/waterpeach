"""Start the real API on a throwaway SQLite database for end-to-end scenario runs.

Usage (from waterpeach-api/):
    python scripts/e2e_server.py [--port 8765] [--db e2e.sqlite3]

Creates the schema from the SQLAlchemy models, loads the demo seed and serves the app with
uvicorn. Point DATABASE_URL at Postgres/Supabase and run ``uvicorn app.main:app`` instead to
exercise the real database; ``scripts/e2e_scenarios.py`` works against either.
"""

import argparse
import asyncio
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--db", default="e2e.sqlite3")
    args = parser.parse_args()

    db_path = (ROOT / args.db).resolve()
    db_path.unlink(missing_ok=True)
    os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{db_path.as_posix()}"
    os.environ.setdefault("REDIS_URL", "")

    import uvicorn

    from app.db.session import get_engine, get_sessionmaker
    from app.models import Base
    from app.services import demo_service

    async def bootstrap() -> None:
        async with get_engine().begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        async with get_sessionmaker()() as db:
            await demo_service.reset(db)
        await get_engine().dispose()

    asyncio.run(bootstrap())
    uvicorn.run("app.main:app", host="127.0.0.1", port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
