"""SQLite persistence for scan snapshots."""
import json
import sqlite3
from pathlib import Path
from datetime import datetime, timezone
from urllib.parse import urlsplit

DB = Path(__file__).with_name("seo_history.db")


def connect():
    connection = sqlite3.connect(DB)
    connection.row_factory = sqlite3.Row
    connection.execute("""CREATE TABLE IF NOT EXISTS scans (
        id INTEGER PRIMARY KEY AUTOINCREMENT, url TEXT NOT NULL, domain TEXT,
        scanned_at TEXT, score INTEGER, prev_score INTEGER, score_delta INTEGER,
        passed_count INTEGER, warn_count INTEGER, fail_count INTEGER,
        response_time_ms REAL, word_count INTEGER, status_code INTEGER,
        title TEXT, meta_json TEXT, checks_json TEXT, ai_json TEXT,
        ai_status TEXT, notes TEXT)""")
    return connection


def unpack(row):
    if row is None:
        return None
    item = dict(row)
    for key in ("meta_json", "checks_json", "ai_json"):
        item[key] = json.loads(item[key]) if item[key] else None
    return item


def latest(url):
    with connect() as con:
        return unpack(con.execute("SELECT * FROM scans WHERE url=? ORDER BY id DESC LIMIT 1", (url,)).fetchone())


def save(url, snapshot, ai, ai_status, notes):
    previous = latest(url)
    score = snapshot["score"]
    checks = snapshot["checks"]
    values = (url, urlsplit(url).hostname, datetime.now(timezone.utc).isoformat(),
              score, previous["score"] if previous else None,
              score - previous["score"] if previous else None,
              sum(c["status"] == "pass" for c in checks),
              sum(c["status"] == "warn" for c in checks),
              sum(c["status"] == "fail" for c in checks), None, snapshot["word_count"],
              None, snapshot["title"], json.dumps(snapshot), json.dumps(checks),
              json.dumps(ai) if ai else None, ai_status, notes)
    with connect() as con:
        cur = con.execute("""INSERT INTO scans (url,domain,scanned_at,score,prev_score,
            score_delta,passed_count,warn_count,fail_count,response_time_ms,word_count,
            status_code,title,meta_json,checks_json,ai_json,ai_status,notes)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""", values)
        return unpack(con.execute("SELECT * FROM scans WHERE id=?", (cur.lastrowid,)).fetchone())


def history(url=None):
    with connect() as con:
        rows = con.execute("SELECT * FROM scans WHERE url=? ORDER BY id DESC", (url,)) if url else con.execute("SELECT * FROM scans ORDER BY id DESC")
        return [unpack(row) for row in rows]


def get(scan_id):
    with connect() as con:
        return unpack(con.execute("SELECT * FROM scans WHERE id=?", (scan_id,)).fetchone())


def note(scan_id, value):
    with connect() as con:
        return con.execute("UPDATE scans SET notes=? WHERE id=?", (value, scan_id)).rowcount


def delete(scan_id):
    with connect() as con:
        return con.execute("DELETE FROM scans WHERE id=?", (scan_id,)).rowcount
