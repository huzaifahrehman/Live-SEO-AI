"""Analyze an HTML document supplied by the user."""
from collections import Counter
import re
from urllib.parse import urljoin, urlsplit
from bs4 import BeautifulSoup

WEIGHTS = [10, 10, 5, 15, 15, 10, 10, 10, 5, 5, 5]
STOP = set("the and for that this with from are was were have has had you your our their they not but can will into about more than then also its all an of to in on is at as by or it be a".split())


def analyze_html(html: str, url: str) -> dict:
    soup = BeautifulSoup(html, "html.parser")

    def meta(name):
        tag = soup.find("meta", attrs={"name": re.compile(f"^{re.escape(name)}$", re.I)})
        return str(tag.get("content", "")).strip() if tag else ""

    title = soup.title.get_text(" ", strip=True) if soup.title else ""
    description = meta("description")
    viewport = meta("viewport")
    robots = meta("robots")
    canonical_tag = soup.find("link", rel="canonical")
    canonical = str(canonical_tag.get("href", "")) if canonical_tag else ""
    lang = soup.html.get("lang", "") if soup.html else ""
    og = {}
    for name in ("title", "description", "image"):
        tag = soup.find("meta", property=f"og:{name}")
        og[name] = str(tag.get("content", "")) if tag else ""
    json_ld = len(soup.find_all("script", type="application/ld+json"))
    h1 = [tag.get_text(" ", strip=True) for tag in soup.find_all("h1")]
    h2 = len(soup.find_all("h2"))
    images = soup.find_all("img")
    missing_alt = sum(not str(img.get("alt", "")).strip() for img in images)
    internal = external = 0
    for link in soup.find_all("a", href=True):
        target = urlsplit(urljoin(url, link["href"]))
        if target.scheme in ("http", "https"):
            if target.hostname == urlsplit(url).hostname:
                internal += 1
            else:
                external += 1
    for tag in soup(["script", "style", "noscript", "svg"]):
        tag.decompose()
    words = re.findall(r"\b[a-zA-Z][a-zA-Z'-]*\b", soup.get_text(" ", strip=True).lower())
    keywords = [word for word, count in Counter(w for w in words if len(w) > 2 and w not in STOP).most_common(10)]
    checks = []

    def add(name, status, points, tip):
        maximum = WEIGHTS[len(checks)]
        checks.append(dict(name=name, status=status, points=points, maximum=maximum, tip=tip))

    def length_check(name, value, low, high, points):
        status = "pass" if low <= len(value) <= high else "warn" if value else "fail"
        add(name, status, points if status == "pass" else 0, f"Use {low}–{high} characters.")

    add("HTTPS", "pass" if urlsplit(url).scheme == "https" else "fail", 10 if urlsplit(url).scheme == "https" else 0, "Use HTTPS for the page URL.")
    add("HTTP status", "info", 0, "Unavailable without a live response.")
    add("Response speed", "info", 0, "Unavailable without a live response.")
    length_check("Title", title, 30, 60, 15)
    length_check("Meta description", description, 120, 160, 15)
    add("H1 headings", "pass" if len(h1) == 1 else "warn" if h1 else "fail", 10 if len(h1) == 1 else 0, "Use one descriptive H1.")
    add("Mobile viewport", "pass" if viewport else "fail", 10 if viewport else 0, "Add a viewport meta tag.")
    ratio = (len(images) - missing_alt) / len(images) if images else 1
    add("Image alt text", "pass" if ratio == 1 else "warn" if ratio >= .7 else "fail", 10 if ratio == 1 else 0, "Describe meaningful images with alt text.")
    add("Canonical", "pass" if canonical else "warn", 5 if canonical else 0, "Set a canonical URL.")
    noindex = "noindex" in robots.lower()
    add("Indexability", "fail" if noindex else "pass", 0 if noindex else 5, "Remove noindex if the page should appear in search.")
    add("Content length", "pass" if len(words) >= 300 else "warn" if len(words) >= 100 else "fail", 5 if len(words) >= 300 else 0, "Aim for useful, substantial content.")
    for name, tip in [("Open Graph", str(og)), ("HTML language", lang or "Missing"), ("JSON-LD", str(json_ld)), ("Robots.txt", "Unavailable without a live response.")]:
        checks.append(dict(name=name, status="info", points=0, maximum=0, tip=tip))
    return dict(title=title, description=description, viewport=viewport, robots=robots,
                canonical=canonical, lang=lang, open_graph=og, json_ld=json_ld,
                h1=h1, h2=h2, images=len(images), missing_alt=missing_alt,
                internal_links=internal, external_links=external, word_count=len(words),
                keywords=keywords, excerpt=" ".join(words)[:400], checks=checks,
                score=sum(c["points"] for c in checks))
