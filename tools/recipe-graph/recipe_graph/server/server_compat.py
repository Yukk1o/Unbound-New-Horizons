"""Apply only the compatibility patches registered by the active adapter."""
import argparse
from pathlib import Path

from recipe_graph.adapters import ACTIVE


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("server", type=Path)
    root = parser.parse_args().server
    if ACTIVE.compat:
        library = next((root / "libraries/org/ow2/asm/asm").glob("*/asm-*.jar"))
        ACTIVE.compat(root, library)
