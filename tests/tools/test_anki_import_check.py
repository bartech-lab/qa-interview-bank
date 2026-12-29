"""tools/anki_import_check.py without Anki: a stand-in for its engine that fails, so the check stops in the middle.

    python3 -m unittest tests.tools.test_anki_import_check
"""
import importlib.util
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest import mock

TOOL = Path(__file__).resolve().parents[2] / "tools" / "anki_import_check.py"


class WorkFolder(unittest.TestCase):
    def test_the_work_folder_is_gone_after_the_engine_fails(self):
        opened = []

        def broken(path):
            opened.append(Path(path).parent.is_dir())
            raise RuntimeError("the engine does not start")

        engine = types.ModuleType("anki.collection")
        engine.Collection, engine.ImportCsvRequest = broken, None
        with tempfile.TemporaryDirectory() as tmp, mock.patch.dict(sys.modules, {"anki": types.ModuleType("anki"), "anki.collection": engine}):
            spec = importlib.util.spec_from_file_location("anki_check_under_test", TOOL)
            tool = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(tool)
            export, work = Path(tmp, "anki.txt"), Path(tmp, "work")
            export.write_text("#head\n" * tool.HEAD_LINES + f"{tool.PROBE}\tFront\tBack\ttag\n", encoding="utf-8")
            work.mkdir()
            with mock.patch.object(tempfile, "tempdir", str(work)), self.assertRaisesRegex(RuntimeError, "does not start"):
                tool.main([str(export)])
            self.assertEqual(opened, [True], "the engine got a folder that exists")
            self.assertEqual(list(work.iterdir()), [])


if __name__ == "__main__":
    unittest.main()
