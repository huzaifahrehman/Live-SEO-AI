"""LiveSEO AI: local HTML snapshot dashboard."""
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from urllib.parse import urlsplit
import ai_analyzer
import db
from seo_checker import analyze_html

ROOT = Path(__file__).parent
app = FastAPI(title="LiveSEO AI")
app.mount("/static", StaticFiles(directory=ROOT / "static"), name="static")


@app.get("/")
def home():
    return FileResponse(ROOT / "index.html")


@app.get("/manifest.webmanifest")
def web_manifest():
    return FileResponse(ROOT / "manifest.webmanifest", media_type="application/manifest+json")


@app.get("/manifest.json")
def manifest():
    return FileResponse(ROOT / "static/manifest.json", media_type="application/manifest+json")


@app.get("/sw.js")
def worker():
    return FileResponse(ROOT / "sw.js", media_type="text/javascript")


@app.get("/api/health")
def health():
    import os
    return dict(ai_configured=bool(ai_analyzer.KEY), ai_model=ai_analyzer.MODEL,
                pagespeed_configured=bool(os.getenv("PAGESPEED_API_KEY")))


class ScanInput(BaseModel):
    url: str = Field(min_length=1, max_length=2048)
    html: str = Field(min_length=1, max_length=2_000_000)
    notes: str = ""


class NoteInput(BaseModel):
    notes: str = ""


@app.post("/api/scan")
def scan(body: ScanInput):
    try:
        parsed = urlsplit(body.url)
        if parsed.scheme not in ("http", "https") or not parsed.hostname:
            raise ValueError()
        snapshot = analyze_html(body.html, body.url)
    except ValueError:
        raise HTTPException(400, "Provide a valid page URL and HTML snapshot.")
    previous = db.latest(body.url)
    ai, status = ai_analyzer.analyze_with_ai(snapshot, {"score": previous["score"], "scanned_at": previous["scanned_at"]} if previous else None)
    return db.save(body.url, snapshot, ai, status, body.notes)


@app.get("/api/history")
def history(url: str | None = None):
    scans = db.history(url)
    return dict(scans=scans, tracked_urls=list(dict.fromkeys(s["url"] for s in db.history())))


@app.get("/api/history/{scan_id}")
def get_scan(scan_id: int):
    scan = db.get(scan_id)
    if not scan:
        raise HTTPException(404, "Scan not found")
    return scan


@app.patch("/api/history/{scan_id}/note")
def update_note(scan_id: int, body: NoteInput):
    if not db.note(scan_id, body.notes):
        raise HTTPException(404, "Scan not found")
    return {"ok": True}


@app.delete("/api/history/{scan_id}")
def delete_scan(scan_id: int):
    if not db.delete(scan_id):
        raise HTTPException(404, "Scan not found")
    return {"ok": True}
