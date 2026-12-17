"""Run the pinned ModpackScope ci.py with the UBNH profile."""
from scope_engine import launch


if __name__ == "__main__":
    raise SystemExit(launch("ci.py"))
