"""Secret store from the command line (inside the ``api`` container), values are never printed.

    python -m app.secret_store status
    python -m app.secret_store migrate --to openbao             # plan: what would move
    python -m app.secret_store migrate --to openbao --apply     # write to OpenBao, read back, clear lab_secrets.value
    python -m app.secret_store migrate --to database --apply    # back: copy from OpenBao into lab_secrets.value

The move is per secret: written, read back and compared, only then the row is changed and committed. The way back
leaves the values in OpenBao (nothing is removed there).
"""

from __future__ import annotations

import argparse
import json
import sys

from sqlalchemy import select

from app.db import SessionLocal
from app.models import LabSecret
from app.secret_store import PROVIDERS, SecretStoreError, status


def _target(name: str):
    store = PROVIDERS[name]()
    if not store.external:
        raise SystemExit(f"{name}: не зовнішній провайдер, переносити нікуди")
    return store


def migrate(to: str, apply: bool, source_name: str = "openbao") -> int:
    with SessionLocal() as db:
        rows = list(db.scalars(select(LabSecret).order_by(LabSecret.name)))
        if to == "database":
            source = _target(source_name)
            todo = [row for row in rows if not row.value]
            print(f"до бази: {len(todo)} із {len(rows)} (решта вже в базі)")
            failed = 0
            for row in todo:
                if not apply:
                    print(f"  план  {row.name}")
                    continue
                value = source.read(row.name)
                if value is None:
                    print(f"  НЕМАЄ {row.name}: значення в OpenBao не знайдено")
                    failed += 1
                    continue
                row.value = value
                db.commit()
                print(f"  ok    {row.name}")
            return 1 if failed else 0
        target = _target(to)
        todo = [row for row in rows if row.value]
        print(f"у {target.title}: {len(todo)} із {len(rows)} (решта вже там)")
        failed = 0
        for row in todo:
            if not apply:
                print(f"  план  {row.name}")
                continue
            try:
                target.write(row.name, row.value)
                same = target.read(row.name) == row.value
            except SecretStoreError as error:
                print(f"  ПОМИЛКА {row.name}: {error}")
                failed += 1
                continue
            if not same:
                print(f"  ПОМИЛКА {row.name}: прочитане значення не збігається, рядок не змінено")
                failed += 1
                continue
            row.value = ""
            db.commit()
            print(f"  ok    {row.name}")
        if not apply:
            print("план; застосувати - з --apply")
        return 1 if failed else 0


def main() -> int:
    parser = argparse.ArgumentParser(prog="python -m app.secret_store")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("status")
    move = sub.add_parser("migrate")
    move.add_argument("--to", required=True, choices=sorted(PROVIDERS))
    move.add_argument("--from", dest="source", default="openbao", help="звідки повертати при --to database")
    move.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    if args.command == "status":
        with SessionLocal() as db:
            print(json.dumps(status(db), ensure_ascii=False, indent=2))
        return 0
    return migrate(args.to, args.apply, args.source)


if __name__ == "__main__":
    sys.exit(main())
