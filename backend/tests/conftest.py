import os
import tempfile

# Tests never touch the real project database or files.
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL", "postgresql+psycopg://studio@127.0.0.1:5433/studio_test")
os.environ["DATA_DIR"] = tempfile.mkdtemp()
os.environ["ALLOWED_HOSTS"] = "127.0.0.1,localhost"
os.environ.pop("PASSWORD", None)
# Tests never reach the paid API, whatever this machine is signed in with.
for name in ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_PROFILE"):
    os.environ.pop(name, None)
os.environ["ANTHROPIC_CONFIG_DIR"] = tempfile.mkdtemp()
