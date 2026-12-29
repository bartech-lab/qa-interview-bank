"""tools/leak_check.py: the private-name check reads every file git lists, whatever its name. Run from the repository root:
python3 -m unittest discover -s tests/tools -t .

Each test runs a copy of the tool in its own small repository, with an invented denylist that lies outside it.
"""
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

TOOL = Path(__file__).resolve().parents[2] / "tools" / "leak_check.py"


class FileNames(unittest.TestCase):
    def run_tool(self, name, text):
        """The tool's exit code and output in a repository whose only other file is NAME with TEXT in it."""
        tmp = Path(tempfile.mkdtemp(prefix="qib-lc-"))
        self.addCleanup(shutil.rmtree, tmp, True)
        repo = tmp / "repo"
        (repo / "tools").mkdir(parents=True)
        shutil.copy(TOOL, repo / "tools" / "leak_check.py")
        # Without the settings of this computer: a global ignore file or core.quotePath would change the list.
        env = {**os.environ, "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_SYSTEM": os.devnull,
               "QIB_DENYLIST": str(tmp / "denylist.txt"), "PYTHONIOENCODING": "utf-8"}
        subprocess.run(["git", "init", "-q", str(repo)], check=True, env=env, timeout=60)
        (repo / name).parent.mkdir(parents=True, exist_ok=True)
        (repo / name).write_text(text, encoding="utf-8")
        (tmp / "denylist.txt").write_text("Zorblax\n", encoding="utf-8")
        r = subprocess.run([sys.executable, str(repo / "tools" / "leak_check.py"), "--require-denylist"], capture_output=True,
                           encoding="utf-8", env=env, timeout=60)
        return r.returncode, r.stdout + r.stderr

    def test_a_private_name_is_found_whatever_the_file_is_called(self):
        # git puts a name with a letter outside ASCII in quotes unless it is asked for the plain names (-z).
        for name in ("docs/plain.md", "docs/with space.md", "docs/żółw.md"):
            with self.subTest(name=name):
                code, out = self.run_tool(name, "First line.\nWe met at Zorblax.\n")
                self.assertEqual(code, 1, out)
                self.assertIn(f"{name}:2: [denylist]", out)
                self.assertNotIn("Zorblax", out)

    def test_control_a_file_without_a_private_name_passes(self):
        code, out = self.run_tool("docs/with space.md", "First line.\n")
        self.assertEqual(code, 0, out)


if __name__ == "__main__":
    unittest.main()
