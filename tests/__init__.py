"""Tests never touch real player data.

This runs before any test module, so the store is already looking at a throwaway folder
by the time anything imports it. That folder, and only that one, is deleted at the end:
test modules should never delete ``store.DATA_DIR`` themselves.
"""
import atexit
import os
import shutil
import tempfile

_FOLDER = tempfile.mkdtemp(prefix="casino-test-")
os.environ["CASINO_DATA_DIR"] = _FOLDER
atexit.register(shutil.rmtree, _FOLDER, ignore_errors=True)
