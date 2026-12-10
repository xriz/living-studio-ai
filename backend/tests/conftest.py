import os
import tempfile

# Tests never touch the real project database or files.
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL", "postgresql+psycopg://studio@127.0.0.1:5433/studio_test")
os.environ["DATA_DIR"] = tempfile.mkdtemp()
os.environ["ALLOWED_HOSTS"] = "testserver"
