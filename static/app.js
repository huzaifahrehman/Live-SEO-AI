const $ = id => document.getElementById(id);
const el = (tag, value, cls) => {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (cls) node.className = cls;
  return node;
};
async function request(path, options = {}) {
  const response = await fetch(path, {headers: {"Content-Type": "application/json"}, ...options});
  if (!response.ok) throw new Error("Request failed (" + response.status + ")");
  return response.json();
}
function button(label, action) {
  const b = el("button", label);
  b.type = "button";
  b.onclick = async () => {
    try { await action(); } catch (error) { $("message").textContent = error.message; }
  };
  return b;
}
function showScan(scan) {
  const root = $("results");
  root.replaceChildren();
  const stats = el("section");
  stats.append(el("h2", "Scan summary"));
  const grid = el("div", undefined, "grid");
  const delta = scan.score_delta === null ? "Baseline" : (scan.score_delta >= 0 ? "+" : "") + scan.score_delta + " pts";
  for (const [label, value] of [["SEO score", scan.score + "/100 · " + delta], ["Passed", scan.passed_count], ["Warnings", scan.warn_count], ["Failed", scan.fail_count], ["Words", scan.word_count]]) {
    const card = el("div", undefined, "panel");
    card.append(el("p", label), el("div", value, "stat"));
    grid.append(card);
  }
  stats.append(grid);
  root.append(stats);
  const columns = el("div", undefined, "grid");
  const ai = el("section");
  ai.append(el("h2", "AI analysis"));
  const a = scan.ai_json;
  if (!a) ai.append(el("p", scan.ai_status));
  else {
    ai.append(el("h3", "Grade " + a.overall_grade), el("p", a.summary), el("p", a.progress_note));
    for (const [label, value] of [["Title", a.suggested_title], ["Description", a.suggested_meta_description], ["H1", a.suggested_h1]]) {
      ai.append(el("h3", label), el("p", value), button("Copy", () => navigator.clipboard.writeText(value)));
    }
    ai.append(el("p", a.keyword_opportunities.join(" · ")));
    for (const fix of a.priority_fixes) {
      ai.append(el("h3", fix.impact + " · " + fix.title, fix.impact), el("p", fix.why), el("p", fix.exact_fix));
    }
  }
  const checks = el("section");
  checks.append(el("h2", "Technical checks"));
  for (const check of scan.checks_json) {
    const row = el("div", undefined, "check");
    row.append(el("strong", check.name + " · " + check.status + " · " + check.points + "/" + check.maximum, check.status), el("p", check.tip));
    checks.append(row);
  }
  checks.append(el("h3", "Page keywords"), el("p", scan.meta_json.keywords.join(" · ")));
  columns.append(ai, checks);
  root.append(columns);
}
function chart(scans) {
  const root = $("chart");
  root.replaceChildren();
  if (scans.length < 2 || new Set(scans.map(s => s.url)).size !== 1) return;
  const ordered = [...scans].reverse();
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 500 120");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Score trend from " + ordered[0].score + " to " + ordered.at(-1).score);
  const line = document.createElementNS(svg.namespaceURI, "polyline");
  line.setAttribute("points", ordered.map((s, i) => (10 + 480*i/(ordered.length-1)) + "," + (110-s.score)).join(" "));
  line.setAttribute("fill", "none");
  line.setAttribute("stroke", "#8be2ca");
  line.setAttribute("stroke-width", "3");
  svg.append(line);
  root.append(svg);
}
async function loadHistory() {
  const selected = $("filter").value;
  const data = await request("/api/history" + (selected ? "?url=" + encodeURIComponent(selected) : ""));
  $("filter").replaceChildren(new Option("All URLs", ""), ...data.tracked_urls.map(url => new Option(url, url)));
  $("filter").value = selected;
  $("history").replaceChildren();
  chart(data.scans);
  for (const scan of data.scans) {
    const tr = el("tr");
    for (const value of [new Date(scan.scanned_at).toLocaleString(), scan.url, scan.score, scan.score_delta === null ? "Baseline" : (scan.score_delta >= 0 ? "+" : "") + scan.score_delta, scan.passed_count + "/" + scan.warn_count + "/" + scan.fail_count]) tr.append(el("td", value));
    const note = el("input");
    note.value = scan.notes;
    note.setAttribute("aria-label", "Change note");
    note.onchange = async () => {
      try { await request("/api/history/" + scan.id + "/note", {method:"PATCH", body:JSON.stringify({notes:note.value})}); }
      catch (error) { $("message").textContent = error.message; }
    };
    const noteCell = el("td"); noteCell.append(note); tr.append(noteCell);
    const actions = el("td");
    actions.append(button("View", () => { showScan(scan); $("results").scrollIntoView(); }),
      button("Delete", async () => {
        if (!confirm("Delete this scan?")) return;
        await request("/api/history/" + scan.id, {method:"DELETE"});
        await loadHistory();
      }));
    tr.append(actions);
    const labels = ["Time", "Website", "Score", "Change", "Checks", "Note", "Actions"];
    [...tr.children].forEach((cell, index) => cell.dataset.label = labels[index]);
    $("history").append(tr);
  }
}
$("filter").onchange = () => loadHistory().catch(error => $("message").textContent = error.message);
$("scan-form").onsubmit = async event => {
  event.preventDefault();
  $("message").textContent = "Analyzing…";
  try {
    const scan = await request("/api/scan", {method:"POST", body:JSON.stringify({url:$("url").value, html:$("html").value, notes:$("notes").value})});
    showScan(scan);
    $("message").textContent = "Snapshot saved.";
    await loadHistory();
  } catch (error) { $("message").textContent = error.message; }
};
request("/api/health").then(h => $("badge").textContent = h.ai_configured ? "AI configured" : "AI not configured").catch(() => $("badge").textContent = "Offline");
loadHistory().catch(error => $("message").textContent = error.message);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
