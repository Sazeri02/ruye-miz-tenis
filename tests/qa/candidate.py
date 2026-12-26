"""Assemble a reproducible, local-only integration candidate from fetched Git refs."""
import argparse
import io
import json
from pathlib import Path
import stat
import subprocess
import zipfile


def git(*args, cwd=None, patch=None):
    return subprocess.run(["git", *args], cwd=cwd, input=patch, check=True,
                          stdout=subprocess.PIPE).stdout


def revision(ref):
    return git("rev-parse", "--verify", "--end-of-options", ref + "^{commit}").decode().strip()


def assemble(destination, base_ref, refs):
    """No merge commits, checkouts, remote writes or shell interpolation."""
    destination = destination.resolve()
    if destination.exists():
        raise ValueError(f"Use a fresh directory outside the checkout: {destination}")
    root = Path(git("rev-parse", "--show-toplevel").decode().strip()).resolve()
    if destination.is_relative_to(root):
        raise ValueError("Select a destination outside this checkout")
    base = revision(base_ref)
    entries = []
    owners = {}
    for ref in refs:
        head = revision(ref)
        fork = git("merge-base", base, head).decode().strip()
        files = git("diff", "--no-renames", "--name-only", "-z", fork, head).decode().split("\0")[:-1]
        for file in files:
            if file in owners:
                raise ValueError(f"Review overlapping edits to {file} from {owners[file]} and {ref}")
            owners[file] = ref
        entries.append(dict(ref=ref, head=head, fork=fork, paths=files))
    destination.mkdir(parents=True)
    with zipfile.ZipFile(io.BytesIO(git("archive", "--format=zip", base))) as archive:
        for item in archive.infolist():
            mode = item.external_attr >> 16
            if stat.S_ISLNK(mode):
                raise ValueError(f"Unsupported symlink {item.filename}")
            path = Path(archive.extract(item, destination))
            if mode & stat.S_IXUSR and path.is_file():
                path.chmod(0o755)
    for entry in entries:
        if entry["paths"]:
            diff = git("diff", "--binary", "--no-ext-diff", "--no-renames",
                       entry["fork"], entry["head"])
            git("apply", "--check", "-", cwd=destination, patch=diff)
            git("apply", "-", cwd=destination, patch=diff)
    return dict(base=base, candidates=entries)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    parser.add_argument("refs", nargs="+")
    parser.add_argument("--base", default="origin/main")
    args = parser.parse_args()
    print(json.dumps(assemble(args.destination, args.base, args.refs), indent=2))
