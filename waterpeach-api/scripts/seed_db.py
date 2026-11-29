"""Migrate and seed a database (local or Supabase) with app/seed_data/demo_seed.json.

Usage (from waterpeach-api/); the target comes from DATABASE_URL / DIRECT_URL in the
environment, or from --env-file:

    python scripts/seed_db.py --check                 # validate the seed file only, no DB
    python scripts/seed_db.py                          # migrate + seed if the DB is empty
    python scripts/seed_db.py --reset                  # migrate + wipe demo tables + reseed
    python scripts/seed_db.py --env-file .env.cloud --reset

A non-local database requires typing its host to confirm (or --yes). See app/seed_data/README.md.
"""

import argparse
import asyncio
import os
import sys
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.chdir(ROOT)  # alembic.ini and the default .env live here

LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1", "postgres", "host.docker.internal"}


def describe(url: str, default_port: int = 5432) -> str:
    """host:port/db with credentials stripped."""
    parts = urlsplit(url)
    return f"{parts.hostname or '?'}:{parts.port or default_port}{parts.path or ''}"


def load_env_file(path: str) -> None:
    """Put KEY=VALUE lines into os.environ (process env wins over the file)."""
    file = Path(path)
    if not file.is_file():
        sys.exit(f"--env-file not found: {path}")
    for raw in file.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))
    os.environ.setdefault("ENV_FILE", str(file))


def confirm_target(app_url: str, migrate_url: str, assume_yes: bool) -> None:
    hosts = {urlsplit(u).hostname or "" for u in (app_url, migrate_url)}
    if hosts <= LOCAL_HOSTS:
        return
    host = urlsplit(app_url).hostname or ""
    print(f"\n!! Target is NOT a local database: {host}")
    if assume_yes:
        print("   --yes given, continuing.")
        return
    if not sys.stdin.isatty():
        sys.exit("Refusing to write to a remote database non-interactively; pass --yes.")
    try:
        answer = input(f"   Type the host ({host}) to continue: ").strip()
    except EOFError:
        answer = ""
    if answer != host:
        sys.exit("Aborted: host not confirmed (pass --yes for non-interactive runs).")


def run_migrations() -> None:
    from alembic.config import Config

    from alembic import command

    print("-> alembic upgrade head")
    command.upgrade(Config(str(ROOT / "alembic.ini")), "head")


async def seed(reset: bool) -> None:
    from sqlalchemy import func, select

    from app.db.session import dispose_engine, get_sessionmaker
    from app.models import User
    from app.services import demo_service, seed_loader

    try:
        async with get_sessionmaker()() as db:
            has_data = await db.scalar(select(func.count()).select_from(User))
            if has_data and not reset:
                print(f"-> {has_data} users already present; nothing written (use --reset to wipe).")
            else:
                print("-> wiping demo tables and loading seed" if has_data else "-> loading seed")
                await demo_service.reset(db)
            print("-> rows now in database:")
            for name, model in seed_loader.TABLES:
                count = await db.scalar(select(func.count()).select_from(model))
                print(f"   {name:<17} {count}")
    finally:
        await dispose_engine()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--env-file", help="Load DATABASE_URL etc. from this file")
    parser.add_argument("--reset", action="store_true", help="Wipe demo tables, then reseed")
    parser.add_argument("--no-migrate", action="store_true", help="Skip alembic upgrade head")
    parser.add_argument("--check", action="store_true", help="Only validate the seed file")
    parser.add_argument("--yes", action="store_true", help="Skip the remote-database prompt")
    args = parser.parse_args()

    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    from app.services import seed_loader

    try:
        counts = seed_loader.build_seed_rows().counts()
    except seed_loader.SeedDataError as exc:
        sys.exit(f"Seed file invalid: {exc}")
    print(f"Seed file OK ({seed_loader.SEED_FILE.name}): {counts}")
    if args.check:
        return

    if args.env_file:
        load_env_file(args.env_file)
    from app.core.config import get_settings

    settings = get_settings()
    app_url, migrate_url = settings.DATABASE_URL, settings.migration_database_url
    print(f"Database (app):        {describe(app_url)}")
    print(f"Database (migrations): {describe(migrate_url)}")
    if settings.uses_transaction_pooler and not settings.DIRECT_URL and not args.no_migrate:
        sys.exit(
            "DATABASE_URL uses the Supabase transaction pooler (6543), which cannot run migrations."
            " Set DIRECT_URL (session pooler / direct, port 5432) or pass --no-migrate."
        )
    if not settings.REDIS_URL:
        print("Redis: disabled (no cache to clear)")
    else:
        print(f"Redis: {describe(settings.REDIS_URL, 6379)} (blacklist cache is cleared on reset)")
    confirm_target(app_url, migrate_url, args.yes)

    if not args.no_migrate:
        run_migrations()
    asyncio.run(seed(args.reset))
    print("Done.")


if __name__ == "__main__":
    main()
