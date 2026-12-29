"""Small local smoke test. No network requests are made."""
from pathlib import Path
from tempfile import TemporaryDirectory
from fastapi.testclient import TestClient
from main import app
from seo_checker import WEIGHTS
import db
import ai_analyzer

assert len(WEIGHTS) == 11 and sum(WEIGHTS) == 100
with TemporaryDirectory() as folder:
    db.DB = Path(folder) / "test.db"
    ai_analyzer.KEY = ""
    client = TestClient(app)
    for path in ("/", "/manifest.json", "/sw.js", "/api/health", "/api/history"):
        assert client.get(path).status_code == 200, path
    assert client.post("/api/scan", json={"url":"invalid", "html":"<h1>Test</h1>"}).status_code == 400
    payload = {"url":"https://example.com", "html":"<html><title>Example page</title><h1>Test</h1></html>"}
    first = client.post("/api/scan", json=payload).json()
    second = client.post("/api/scan", json=payload).json()
    assert first["score_delta"] is None and second["score_delta"] == 0
    assert client.patch(f"/api/history/{first['id']}/note", json={"notes":"Updated"}).status_code == 200
    assert client.delete(f"/api/history/{first['id']}").status_code == 200
print("All local smoke tests passed.")
