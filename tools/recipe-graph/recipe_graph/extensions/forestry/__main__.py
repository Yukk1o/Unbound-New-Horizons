"""Refresh the Forestry snapshot from a local archive."""
import argparse
from pathlib import Path
from . import snapshot


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("jar", type=Path)
    snapshot(parser.parse_args().jar)
