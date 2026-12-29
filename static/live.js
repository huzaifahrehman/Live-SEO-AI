// Analyze the HTML returned by a website that permits browser access.
const byId = id => document.getElementById(id);
function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function analyzePage(html, url, status, elapsed) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const meta = name => doc.querySelector('meta[name="' + name + '" i]')?.content || "";
  const title = doc.title.trim();
  const description = meta("description").trim();
  const viewport = meta("viewport");
  const robots = meta("robots");
  const h1 = [...doc.querySelectorAll("h1")].map(n => n.textContent.trim());
  const images = [...doc.querySelectorAll("img")];
  const missingAlt = images.filter(n => !n.getAttribute("alt")?.trim()).length;
  const canonical = doc.querySelector('link[rel="canonical"]')?.getAttribute("href") || "";
  const jsonLd = doc.querySelectorAll('script[type="application/ld+json"]').length;
  const lang = doc.documentElement.lang;
  const og = ["title", "description", "image"].filter(key => doc.querySelector('meta[property="og:' + key + '"]')?.content);
  let internal = 0, external = 0;
  for (const link of doc.querySelectorAll("a[href]")) {
    try {
      const target = new URL(link.getAttribute("href"), url);
      if (!["http:", "https:"].includes(target.protocol)) continue;
      if (target.hostname === new URL(url).hostname) internal++;
      else external++;
    } catch { /* Ignore malformed links. */ }
  }
  doc.querySelectorAll("script,style,noscript,svg,head").forEach(n => n.remove());
  const words = (doc.body?.textContent || "").toLowerCase().match(/[a-z][a-z'-]*/g) || [];
  const stop = new Set("the and for that this with from are was were have has had you your our their they not but can will into about more than then also its all".split(" "));
  const counts = new Map();
  for (const word of words) if (word.length > 2 && !stop.has(word)) counts.set(word, (counts.get(word) || 0) + 1);
  const keywords = [...counts].sort((a,b) => b[1]-a[1]).slice(0,10).map(([word]) => word);
  const checks = [];
  function check(name, maximum, state, tip) {
    checks.push({name, maximum, status:state, points:state === "pass" ? maximum : 0, tip});
  }
  const lengthState = (s, low, high) => s.length >= low && s.length <= high ? "pass" : s ? "warn" : "fail";
  if (status === null) {
    checks.push(...["HTTPS", "HTTP status", "Browser fetch time"].map(name => ({
      name, maximum:0, points:0, status:"info", tip:"Requires a live website response."
    })));
  } else {
    check("HTTPS", 10, new URL(url).protocol === "https:" ? "pass" : "fail", "Use an HTTPS page URL.");
    check("HTTP status", 10, status === 200 ? "pass" : "fail", "Received HTTP " + status + ".");
    check("Browser fetch time", 5, elapsed < 1500 ? "pass" : elapsed < 3000 ? "warn" : "fail", Math.round(elapsed) + " ms including download and browser overhead.");
  }
  check("Title", 15, lengthState(title, 30, 60), "Use 30–60 characters.");
  check("Meta description", 15, lengthState(description, 120, 160), "Use 120–160 characters.");
  check("H1 headings", 10, h1.length === 1 ? "pass" : h1.length ? "warn" : "fail", h1.length + " H1 headings found.");
  check("Mobile viewport", 10, viewport ? "pass" : "fail", "Add a viewport meta tag.");
  const ratio = images.length ? (images.length - missingAlt) / images.length : 1;
  check("Image alt text", 10, ratio === 1 ? "pass" : ratio >= .7 ? "warn" : "fail", missingAlt + " images without descriptive alt text.");
  check("Canonical", 5, canonical ? "pass" : "warn", canonical || "No canonical link found.");
  check("Indexability", 5, /noindex/i.test(robots) ? "fail" : "pass", "Check the robots meta tag.");
  check("Content length", 5, words.length >= 300 ? "pass" : words.length >= 100 ? "warn" : "fail", words.length + " words found.");
  for (const [name, tip] of [["Open Graph", og.join(", ") || "No tags found."], ["HTML language", lang || "Missing."], ["JSON-LD", jsonLd + " blocks"], ["Robots.txt", "Not checked in this version."]]) {
    checks.push({name, maximum:0, points:0, status:"info", tip});
  }
  return {url, title, description, checks, keywords, internal, external, wordCount:words.length,
    elapsed:elapsed === null ? null : Math.round(elapsed), maxScore:status === null ? 75 : 100, source:status === null ? "file" : "live", score:checks.reduce((sum, c) => sum+c.points, 0), time:new Date().toISOString()};
}

// Keep the earlier result with the report so the comparison stays available.
function compareScans(scan, previous) {
  if (!previous) return null;
  const earlier = new Map(previous.checks.map(check => [check.name, check]));
  return {
    time: previous.time,
    score: previous.score,
    maxScore: maximumScore(previous),
    delta: scan.score - previous.score,
    checks: scan.checks.filter(check => check.maximum > 0).map(check => {
      const old = earlier.get(check.name);
      return {name:check.name, before:old ? old.status : "unavailable",
        after:check.status, change:old ? check.points-old.points : null};
    })
  };
}

function maximumScore(scan) { return scan.maxScore || 100; }

function signed(value) {
  return (value > 0 ? "+" : "") + value;
}

function recommendations(scan) {
  return scan.checks.filter(c => c.maximum > 0 && c.status !== "pass")
    .sort((a,b) => (a.status === "fail" ? 0 : 1) - (b.status === "fail" ? 0 : 1) || b.maximum-a.maximum);
}

function reportText(scan, comparison) {
  const lines = ["LiveSEO AI — SEO report", "Website: " + scan.url,
    "Scan time: " + new Date(scan.time).toLocaleString(),
    "Score: " + scan.score + "/" + maximumScore(scan), "Page title: " + (scan.title || "Missing"),
    "Words: " + scan.wordCount, "Browser fetch time: " + (scan.elapsed === null ? "Unavailable" : scan.elapsed + " ms")];
  if (scan.notes) lines.push("Change note: " + scan.notes);
  lines.push("", "Progress comparison");
  if (comparison) {
    lines.push("Previous scan: " + new Date(comparison.time).toLocaleString(),
      "Previous score: " + comparison.score + "/" + (comparison.maxScore || 100), "Score change: " + signed(comparison.delta) + " points");
    for (const c of comparison.checks) {
      if (c.before !== c.after || c.change !== 0) lines.push(c.name + ": " + c.before + " → " + c.after);
    }
  } else lines.push("Baseline scan. Analyze this URL again after making changes.");
  lines.push("", "Recommended improvements");
  const fixes = recommendations(scan);
  if (!fixes.length) lines.push("All scored checks passed.");
  for (const c of fixes) lines.push(c.name + " (" + c.status + "): " + c.tip);
  lines.push("", "All checks");
  for (const c of scan.checks) lines.push(c.name + ": " + c.status + " (" + c.points + "/" + c.maximum + ") — " + c.tip);
  lines.push("", "Keywords: " + scan.keywords.join(", "));
  if (scan.ai) lines.push("", "Gemini summary: " + scan.ai.summary, "Suggested title: " + scan.ai.suggested_title,
    "Suggested description: " + scan.ai.suggested_meta_description, "Suggested H1: " + scan.ai.suggested_h1);
  return lines.join("\n");
}

function downloadReport(scan, comparison) {
  const blob = new Blob([reportText(scan, comparison)], {type:"text/plain;charset=utf-8"});
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = "liveseo-report-" + new Date(scan.time).toISOString().slice(0,10) + ".txt";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// The browser print dialog can save this report as a PDF.
function printReport(scan, comparison) {
  let page = document.getElementById("print-report");
  if (!page) {
    page = document.createElement("article");
    page.id = "print-report";
    document.body.append(page);
  }
  page.replaceChildren(element("h1", "LiveSEO AI report"), element("pre", reportText(scan, comparison)));
  window.print();
}

function showResult(scan, previous) {
  const root = byId("results");
  root.replaceChildren();
  const comparison = scan.comparison || compareScans(scan, previous);
  const summary = element("section");
  summary.append(element("h2", "SEO report"), element("p", scan.title || "Untitled page"));
  const grid = element("div", undefined, "grid");
  const delta = comparison ? signed(comparison.delta) + " pts" : "Baseline";
  for (const [label, value] of [["SEO score", scan.score + "/" + maximumScore(scan)], ["Change", delta], ["Words", scan.wordCount], ["Fetch time", scan.elapsed === null ? "Unavailable" : scan.elapsed + " ms"]]) {
    const card = element("div", undefined, "panel");
    card.append(element("p", label), element("div", value, "stat"));
    grid.append(card);
  }
  summary.append(grid);
  const download = element("button", "Download report");
  download.onclick = () => downloadReport(scan, comparison);
  summary.append(download);
  const pdf = element("button", "Save as PDF");
  pdf.onclick = () => printReport(scan, comparison);
  summary.append(pdf);
  const progress = element("section");
  progress.append(element("h2", "Progress comparison"));
  if (comparison) {
    progress.append(element("p", "Previous scan: " + new Date(comparison.time).toLocaleString()),
      element("strong", comparison.score + "/" + (comparison.maxScore || 100) + " → " + scan.score + "/" + maximumScore(scan) + " · " + signed(comparison.delta) + " points",
        comparison.delta > 0 ? "pass" : comparison.delta < 0 ? "fail" : "info"));
    const changed = comparison.checks.filter(c => c.before !== c.after || c.change !== 0);
    if (!changed.length) progress.append(element("p", "No scored checks changed."));
    for (const c of changed) {
      const row = element("div", undefined, "check");
      row.append(element("strong", c.name), element("p", c.before + " → " + c.after));
      progress.append(row);
    }
  } else progress.append(element("p", "This is the baseline. Scan the same URL again after making changes."));
  const next = element("section");
  next.append(element("h2", "What to improve next"));
  const fixes = recommendations(scan);
  if (!fixes.length) next.append(element("p", "All scored checks passed."));
  for (const fix of fixes) {
    const row = element("div", undefined, "check");
    row.append(element("strong", fix.name + " · " + fix.status, fix.status), element("p", fix.tip));
    next.append(row);
  }
  const checks = element("section");
  checks.append(element("h2", "Technical checks"));
  for (const check of scan.checks) {
    const row = element("div", undefined, "check");
    row.append(element("strong", check.name + " · " + check.status + " · " + check.points + "/" + check.maximum, check.status), element("p", check.tip));
    checks.append(row);
  }
  checks.append(element("h3", "Page keywords"), element("p", scan.keywords.join(" · ") || "None found."));
  root.append(summary, progress, next, checks);
  if (scan.ai) {
    const panel = element("section");
    panel.append(element("h2", "Gemini analysis"), element("p", scan.ai.summary), element("p", scan.ai.progress_note));
    for (const [label, value] of [["Title", scan.ai.suggested_title], ["Description", scan.ai.suggested_meta_description], ["H1", scan.ai.suggested_h1]]) {
      panel.append(element("h3", label), element("p", value));
    }
    for (const fix of scan.ai.priority_fixes || []) {
      panel.append(element("h3", fix.title), element("p", fix.exact_fix));
    }
    root.append(panel);
  }
  if (scan.aiMessage) root.append(element("p", scan.aiMessage));
  root.append(createReportChat(scan));
}

let backendReady = false;
fetch("./api/health").then(response => response.ok ? response.json() : null).then(health => {
  backendReady = Boolean(health && health.ai_configured);
  byId("badge").textContent = backendReady ? "Gemini configured" : "Gemini offline";

}).catch(() => {
  byId("badge").textContent = "Gemini offline";

});

let history = [];
try { history = JSON.parse(localStorage.getItem("liveseo-scans") || "[]"); } catch { history = []; }
function renderHistory() {
  const selected = byId("filter").value;
  byId("filter").replaceChildren(new Option("All websites", ""), ...[...new Set(history.map(s => s.url))].map(url => new Option(url, url)));
  byId("filter").value = selected;
  const root = byId("history");
  root.replaceChildren();
  for (const scan of history.filter(s => !selected || s.url === selected)) {
    const row = element("div", undefined, "entry");
    row.append(element("strong", scan.url), element("p", new Date(scan.time).toLocaleString() + " · " + scan.score + "/" + maximumScore(scan)));
    if (scan.notes) row.append(element("p", scan.notes));
    const view = element("button", "View");
    view.onclick = () => {
      const position = history.indexOf(scan);
      const previous = history.slice(position + 1).find(s => s.url === scan.url && (s.source || "live") === (scan.source || "live"));
      showResult(scan, previous); byId("results").scrollIntoView(); };
    const remove = element("button", "Delete");
    remove.onclick = () => {
      if (!confirm("Delete this scan?")) return;
      history = history.filter(s => s !== scan);
      saveHistory();
    };
    row.append(view, remove);
    root.append(row);
  }
  if (!root.children.length) root.append(element("p", "No scans yet."));
}
function saveHistory() {
  try { localStorage.setItem("liveseo-scans", JSON.stringify(history)); } catch { byId("message").textContent = "Browser storage is unavailable."; }
  renderHistory();
}
byId("filter").onchange = renderHistory;
byId("scan-form").onsubmit = async event => {
  event.preventDefault();
  const message = byId("message");
  const submit = byId("submit");
  let url;
  try {
    url = new URL(byId("url").value);
    if (!["http:", "https:"].includes(url.protocol)) throw new Error();
  } catch {
    message.textContent = "Enter a complete http or https website address.";
    return;
  }
  submit.disabled = true;
  message.textContent = "Fetching the website…";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const start = performance.now();
    const response = await fetch(url.href, {cache:"no-store", signal:controller.signal});
    const html = await response.text();
    const scan = analyzePage(html, response.url || url.href, response.status, performance.now()-start);
    if (backendReady) {
      try {
        const result = await fetch("./api/scan", {
          method:"POST", headers:{"Content-Type":"application/json"},
          body:JSON.stringify({url:scan.url, html, notes:byId("notes").value})
        });
        if (!result.ok) throw new Error();
        const saved = await result.json();
        scan.ai = saved.ai_json;
        if (!scan.ai) scan.aiMessage = saved.ai_status;
      } catch {
        scan.aiMessage = "Gemini analysis could not be completed. Technical results are still available.";
      }
    }
    scan.notes = byId("notes").value;
    const previous = history.find(s => s.url === scan.url && (s.source || "live") === scan.source);
    scan.comparison = compareScans(scan, previous);
    history.unshift(scan);
    saveHistory();
    showResult(scan, previous);
    message.textContent = "Analysis complete.";
  } catch {
    message.textContent = "Could not read this website. It may block browser requests, require HTTPS, or be unavailable. A hosted backend is needed to analyze sites that block browser access.";
  } finally {
    clearTimeout(timer);
    submit.disabled = false;
  }
};
// Exported files stay on this device and never need a website API key.
byId("html-files").onchange = () => { byId("html-folder").value = ""; };
byId("html-folder").onchange = () => { byId("html-files").value = ""; };
byId("file-form").onsubmit = async event => {
  event.preventDefault();
  const message = byId("file-message");
  let base;
  try {
    base = new URL(byId("file-url").value);
    if (!["http:", "https:"].includes(base.protocol)) throw new Error();
  } catch {
    message.textContent = "Enter a complete website URL.";
    return;
  }
  const folder = [...byId("html-folder").files];
  const files = (folder.length ? folder : [...byId("html-files").files]).filter(f => /\.html?$/i.test(f.name));
  if (!files.length) { message.textContent = "Choose at least one HTML file."; return; }
  if (files.length > 100) { message.textContent = "Select up to 100 HTML files at a time."; return; }
  let count = 0, last = null;
  for (const file of files) {
    if (file.size > 2000000) continue;
    const relative = folder.length ? file.webkitRelativePath.split("/").slice(1).join("/") : file.name;
    const pageUrl = new URL(relative.replace(/(^|\/)index\.html?$/i, "$1"), base.href.endsWith("/") ? base.href : base.href + "/").href;
    const scan = analyzePage(await file.text(), pageUrl, null, null);
    scan.notes = "HTML export: " + relative;
    const previous = history.find(s => s.url === scan.url && s.source === "file");
    scan.comparison = compareScans(scan, previous);
    history.unshift(scan);
    last = scan;
    count++;
  }
  saveHistory();
  if (last) showResult(last, null);
  message.textContent = "Analyzed " + count + " HTML files. Files over 2 MB were skipped. View each report in Track record.";
};
renderHistory();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});

// Each report has its own conversation for the current page session.
const reportChats = new Map();
function createReportChat(scan) {
  const key = scan.url + "|" + scan.time;
  if (!reportChats.has(key)) reportChats.set(key, []);
  const messages = reportChats.get(key);
  const panel = element("section", undefined, "report-chat");
  panel.append(element("h2", "Ask Gemini about this report"),
    element("p", "Ask how to improve a check or understand your score. Your report details and chat are sent to Gemini when you send a message.", "hint"));
  const chart = element("div", undefined, "chat-chart");
  chart.setAttribute("aria-label", "Report checks");
  for (const check of scan.checks.filter(c => c.maximum > 0)) {
    const row = element("div", undefined, "chat-chart-row");
    row.append(element("span", check.name));
    const bar = element("progress");
    bar.max = check.maximum;
    bar.value = check.points;
    bar.setAttribute("aria-label", check.name);
    row.append(bar, element("span", check.points + "/" + check.maximum));
    chart.append(row);
  }
  const detail = element("details");
  detail.append(element("summary", "Visualize report checks"), chart);
  panel.append(detail);
  const log = element("div", undefined, "chat-log");
  log.setAttribute("role", "log");
  log.setAttribute("aria-live", "polite");
  const render = () => {
    log.replaceChildren();
    for (const message of messages) {
      const bubble = element("div", undefined, "chat-bubble " + message.role);
      bubble.append(element("strong", message.role === "user" ? "You" : "Gemini"),
        element("p", message.text));
      log.append(bubble);
    }
    log.scrollTop = log.scrollHeight;
  };
  render();
  panel.append(log);
  const suggestions = element("div", undefined, "chat-suggestions");
  const form = element("form");
  const label = element("label", "Your question");
  const input = element("textarea");
  input.rows = 3;
  input.maxLength = 1500;
  input.required = true;
  input.placeholder = "How can I improve my lowest scoring checks?";
  label.append(input);
  const send = element("button", "Send question");
  send.type = "submit";
  const status = element("p", "", "hint");
  status.setAttribute("role", "status");
  for (const question of ["What should I fix first?", "Explain my score", "Give me a step-by-step plan"]) {
    const button = element("button", question);
    button.type = "button";
    button.onclick = () => { input.value = question; input.focus(); };
    suggestions.append(button);
  }
  form.append(label, send, status);
  form.onsubmit = async event => {
    event.preventDefault();
    const question = input.value.trim();
    if (!question || send.disabled) return;
    if (!backendReady) { status.textContent = "Gemini is offline. Please try again when it is connected."; return; }
    const previous = messages.slice(-8);
    messages.push({role:"user", text:question});
    input.value = "";
    send.disabled = true;
    status.textContent = "Gemini is preparing an answer…";
    render();
    try {
      const response = await fetch("./api/chat", {method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({question, messages:previous, report:{url:scan.url, title:scan.title,
          score:scan.score, maxScore:maximumScore(scan), source:scan.source, checks:scan.checks}})});
      const data = await response.json().catch(() => ({error:"Chat backend is unavailable. Please try again later."}));
      if (!response.ok || !data.answer) throw new Error(data.error || "Could not get an answer.");
      messages.push({role:"assistant", text:data.answer});
      status.textContent = "";
    } catch (error) {
      status.textContent = error.message || "Could not get an answer. Please try again.";
    } finally { send.disabled = false; render(); }
  };
  panel.append(suggestions, form);
  return panel;
}

// Source tabs keep the two forms independent and support keyboard navigation.
const sourceTabs = [byId("url-tab"), byId("file-tab")];
function selectSource(index, focus = false) {
  sourceTabs.forEach((tab, i) => {
    const selected = i === index;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    byId(i === 0 ? "url-panel" : "file-panel").hidden = !selected;
  });
  if (focus) sourceTabs[index].focus();
}
sourceTabs.forEach((tab, index) => {
  tab.addEventListener("click", () => selectSource(index));
  tab.addEventListener("keydown", event => {
    let next;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") next = 1 - index;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = 1;
    if (next !== undefined) { event.preventDefault(); selectSource(next, true); }
  });
});
