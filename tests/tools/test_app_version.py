"""The app version in the footer comes from the newest v-tag reachable from the built commit (user, 2026-11-29).

Run from the repository root: python3 -m unittest discover -s tests/tools -t .
"""
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import build  # noqa: E402


def git(repo, *args):
    subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false", *args],
                   cwd=repo, check=True, capture_output=True)


class AppVersion(unittest.TestCase):
    def repo(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        git(d.name, "init", "-q")
        git(d.name, "commit", "-q", "--allow-empty", "-m", "one")
        return Path(d.name)

    def test_a_commit_with_a_tag_is_that_version_with_nothing_after_it(self):
        r = self.repo()
        git(r, "tag", "v0.4.0"); git(r, "commit", "-q", "--allow-empty", "-m", "two"); git(r, "tag", "v1.2.3")
        self.assertEqual(build.app_version(r), {"tag": "v1.2.3", "ahead": 0})

    def test_commits_after_the_newest_tag_are_counted(self):
        r = self.repo()
        git(r, "tag", "v1.2.3")
        for n in ("two", "three"):
            git(r, "commit", "-q", "--allow-empty", "-m", n)
        self.assertEqual(build.app_version(r), {"tag": "v1.2.3", "ahead": 2})

    def test_tags_that_are_not_versions_are_ignored(self):
        r = self.repo()
        git(r, "tag", "v0.9.0"); git(r, "commit", "-q", "--allow-empty", "-m", "two"); git(r, "tag", "draft")
        self.assertEqual(build.app_version(r), {"tag": "v0.9.0", "ahead": 1})

    def test_no_tag_or_no_git_gives_none(self):
        self.assertIsNone(build.app_version(self.repo()))
        with tempfile.TemporaryDirectory() as plain:
            self.assertIsNone(build.app_version(Path(plain)))


if __name__ == "__main__":
    unittest.main()
