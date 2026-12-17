"""Load the reviewed ModpackScope release and keep UBNH data in this checkout."""
import hashlib
from http.client import HTTPException
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from urllib.request import Request, urlopen
from zipfile import BadZipFile, ZipFile


ROOT = Path(__file__).resolve().parent
PROJECT = json.loads((ROOT / "project.json").read_text("utf8"))


def entry(root):
    root = root.resolve(strict=True)
    if root == ROOT or not all((root / f).is_file() for f in ("recipe_graph/paths.py", "ci.py", "modpackscope.py")):
        raise ValueError(f"无效的 ModpackScope 引擎目录 {root}")
    return root


def download(version, target):
    """Prefer the release URL. Some networks only reach the public GitHub API."""
    repo = "Yukk1o/ModpackScope"
    url = f"https://github.com/{repo}/releases/download/{version}/{target.name}"
    print(f"拉取 ModpackScope {version}", file=sys.stderr)
    try:
        with urlopen(url, timeout=25) as response, target.open("wb") as output:
            shutil.copyfileobj(response, output)
    except (OSError, HTTPException):
        api = f"https://api.github.com/repos/{repo}/releases"
        with urlopen(f"{api}/tags/{version}", timeout=30) as info:
            release = json.load(info)
        asset = next((row.get("id") for row in release.get("assets", []) if row.get("name") == target.name), None)
        if not isinstance(asset, int):
            raise ValueError(f"发行包缺失 {target.name}")
        request = Request(f"{api}/assets/{asset}", headers={"Accept": "application/octet-stream"})
        with urlopen(request, timeout=60) as response, target.open("wb") as output:
            shutil.copyfileobj(response, output)


def install(pin, cache, source=None):
    version, digest, revision = pin["version"], pin["sha256"], pin["revision"]
    if not (re.fullmatch(r"v[0-9]+[.][0-9]+[.][0-9]+[-.a-z0-9]*", version)
            and re.fullmatch("[a-f0-9]{64}", digest) and re.fullmatch("[a-f0-9]{40}", revision)):
        raise ValueError("无效的 ModpackScope 版本锁")
    stem = "ModpackScope-" + version[1:]
    filename = stem + ".zip"
    dest = cache / digest
    if dest.is_dir():
        if (dest / ".revision").read_text("ascii") != revision:
            raise ValueError(f"引擎缓存版本不符 {dest}")
        return entry(dest)
    cache.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=cache) as temp:
        folder = Path(temp)
        if source:
            archive = Path(source)
            if archive.is_dir():
                archive = archive / filename
        else:
            archive = folder / filename
            download(version, archive)
        with archive.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != digest:
                raise ValueError(f"{filename} SHA-256 不符")
            with ZipFile(stream) as bundle:
                if bundle.comment != revision.encode("ascii"):
                    raise ValueError("发行包提交与版本锁不符")
                for name in bundle.namelist():
                    if not name.startswith(stem + "/") or ".." in PurePosixPath(name).parts or "\\" in name or ":" in name:
                        raise ValueError(f"无效的发行包路径 {name}")
                bundle.extractall(folder)
        ready = entry(folder / stem)
        (ready / ".revision").write_text(revision, "ascii")
        try:
            ready.rename(dest)
        except OSError:
            if not dest.is_dir() or (dest / ".revision").read_text("ascii") != revision:
                raise
    return entry(dest)


def launch(script):
    args = sys.argv[1:]
    try:
        local = os.getenv("RECIPE_CI_ENGINE")
        engine = entry(Path(local)) if local else install(PROJECT["engine"], ROOT / ".engine", os.getenv("RECIPE_CI_ARCHIVE"))
        if args == ["engine-path"]:
            print(engine)
            return 0
        profile = Path(os.getenv("RECIPE_CI_PROFILE") or ROOT / PROJECT["profile"]).resolve()
        env = dict(os.environ, RECIPE_CI_PROFILE=str(profile), PYTHONUTF8="1")
        env.setdefault("RECIPE_CI_OUT", str(ROOT / "out"))
        env.setdefault("RECIPE_CI_ADAPTER", str(ROOT / PROJECT["adapters"]["ubnh"]))
        if args[:1] == ["test"]:
            tests = ROOT / "tests"
            return subprocess.call([sys.executable, "-m", "unittest", "discover", "-s", tests / "ubnh",
                                    "-t", tests, *args[1:]], env=env, cwd=engine)
        return subprocess.call([sys.executable, engine / script, *args], env=env)
    except (ValueError, OSError, BadZipFile, HTTPException) as error:
        print(f"ModpackScope 启动失败，{error}", file=sys.stderr)
        return 1
