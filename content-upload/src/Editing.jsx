// src/App.js
import React, { useState, useMemo } from "react";

function nowStr() {
  return new Date().toLocaleString();
}

function downloadJSON(obj, filename = "export.json") {
  const dataStr =
    "data:text/json;charset=utf-8," +
    encodeURIComponent(JSON.stringify(obj, null, 2));
  const a = document.createElement("a");
  a.href = dataStr;
  a.download = filename;
  a.click();
}

function parseCSV(text) {
  // very simple CSV parser (commas, no quoted values handling)
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];
  const header = lines[0].split(",").map((h) => h.trim());
  const rows = lines.slice(1).map((l) => {
    const cols = l.split(",").map((c) => c.trim());
    const obj = {};
    header.forEach((h, i) => (obj[h] = cols[i] || ""));
    return obj;
  });
  return rows;
}

export default function Editing() {
  // initial master record seeded with the exact example row user posted
  const initialMaster = [
    {
      id: "m-1",
      Class: "5",
      Subject: "Maths",
      Book: "NCERT Maths",
      Chapter: "Fractions",
      Language: "English",
      Year: "2024",
      PDF: "/pdfs/...",
      createdAt: nowStr(),
    },
  ];

  const [master, setMaster] = useState(initialMaster);
  const [vectorStore, setVectorStore] = useState([]); // {id, PDF, Book, Chapter, Year}
  const [staging, setStaging] = useState([]); // {id, masterId, type, content, status, createdAt}
  const [production, setProduction] = useState([]); // approved items
  const [logs, setLogs] = useState([]);
  const [filter, setFilter] = useState({
    Class: "",
    Subject: "",
    Language: "",
    Year: "",
  });
  const [selectedVectors, setSelectedVectors] = useState({});
  const [selectedCurriculum, setSelectedCurriculum] = useState({});
  const [selectedGenerate, setSelectedGenerate] = useState({});
  const [csvText, setCsvText] = useState(
    "Class,Subject,Book,Chapter,Language,Year,PDF\n5,Maths,NCERT Maths,Fractions,English,2024,/pdfs/..."
  );
  const [activeTab, setActiveTab] = useState("master");

  function addLog(msg) {
    setLogs((s) => [{ at: nowStr(), msg }, ...s].slice(0, 200));
  }

  // upload CSV from text area
  function importFromCsvText() {
    const rows = parseCSV(csvText);
    if (!rows.length) {
      addLog("No rows found in CSV input.");
      return;
    }
    let added = 0;
    const current = [...master];
    rows.forEach((r) => {
      // map columns to expected fields (case-insensitive)
      const Row = {};
      Object.keys(r).forEach((k) => (Row[k.trim()] = r[k]));
      const newRec = {
        id: "m-" + Math.random().toString(36).slice(2, 9),
        Class: Row["Class"] || Row["class"] || "",
        Subject: Row["Subject"] || Row["subject"] || "",
        Book: Row["Book"] || Row["book"] || "",
        Chapter: Row["Chapter"] || Row["chapter"] || "",
        Language: Row["Language"] || Row["language"] || "",
        Year: Row["Year"] || Row["year"] || "",
        PDF: Row["PDF"] || Row["pdf"] || "",
        createdAt: nowStr(),
      };

      // Duplicate rule: same Book+Chapter+Year not allowed
      const dup = current.find(
        (c) =>
          c.Book === newRec.Book &&
          c.Chapter === newRec.Chapter &&
          String(c.Year) === String(newRec.Year)
      );
      if (dup) {
        addLog(
          `Skipped duplicate ${newRec.Book} / ${newRec.Chapter} for ${newRec.Year}`
        );
      } else {
        current.push(newRec);
        added++;
      }
    });
    setMaster(current);
    addLog(`Imported CSV: ${added} new records.`);
  }

  // file upload handler (CSV)
  function handleFileUpload(file) {
    if (!file) return;
    const fn = file.name.toLowerCase();
    if (!fn.endsWith(".csv")) {
      addLog("Only CSV supported in this demo. Save Excel as CSV and upload.");
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      setCsvText(String(e.target.result));
      addLog(
        `Loaded file ${file.name} into CSV editor. Press 'Import CSV' to parse.`
      );
    };
    reader.readAsText(file);
  }

  // filtered master list
  const filteredMaster = useMemo(() => {
    return master.filter((r) => {
      if (filter.Class && r.Class !== filter.Class) return false;
      if (
        filter.Subject &&
        !r.Subject.toLowerCase().includes(filter.Subject.toLowerCase())
      )
        return false;
      if (filter.Language && r.Language !== filter.Language) return false;
      if (filter.Year && String(r.Year) !== String(filter.Year)) return false;
      return true;
    });
  }, [master, filter]);

  // Vector upload: selected checkboxes -> create vector entries, prevent same PDF+Year duplicates
  function uploadVectors() {
    const ids = Object.keys(selectedVectors).filter((k) => selectedVectors[k]);
    if (!ids.length) {
      addLog("No chapters selected for vector upload.");
      return;
    }
    let uploaded = 0,
      skipped = 0;
    const newVectors = [];
    ids.forEach((id) => {
      const rec = master.find((m) => m.id === id);
      if (!rec || !rec.PDF) {
        skipped++;
        addLog(`Skipping ${id} — missing PDF path.`);
        return;
      }
      const exists = vectorStore.find(
        (v) => v.PDF === rec.PDF && String(v.Year) === String(rec.Year)
      );
      if (exists) {
        skipped++;
        addLog(
          `Vector exists for ${rec.Book}/${rec.Chapter} (${rec.Year}), skipping.`
        );
        return;
      }
      const v = {
        id: "v-" + Math.random().toString(36).slice(2, 9),
        PDF: rec.PDF,
        Book: rec.Book,
        Chapter: rec.Chapter,
        Year: rec.Year,
        createdAt: nowStr(),
      };
      newVectors.push(v);
      uploaded++;
      addLog(`Uploaded vector for ${rec.Book} / ${rec.Chapter}`);
    });
    if (newVectors.length) setVectorStore((s) => [...newVectors, ...s]);
    addLog(
      `Vector upload finished — uploaded: ${uploaded}, skipped: ${skipped}`
    );
  }

  function deleteSelectedVectors() {
    const ids = Object.keys(selectedVectors).filter((k) => selectedVectors[k]);
    if (!ids.length) {
      addLog("No selection to delete vectors for.");
      return;
    }
    const pdfs = ids
      .map((id) => master.find((m) => m.id === id)?.PDF)
      .filter(Boolean);
    const before = vectorStore.length;
    setVectorStore((prev) => prev.filter((v) => !pdfs.includes(v.PDF)));
    addLog(
      `Deleted ${
        before - Math.max(0, vectorStore.length - pdfs.length)
      } vector entries (simulated).`
    );
    // reset selection
    setSelectedVectors({});
  }

  // Curriculum generation (simple JSON download + simulated save)
  function generateCurriculum() {
    const ids = Object.keys(selectedCurriculum).filter(
      (k) => selectedCurriculum[k]
    );
    if (!ids.length) {
      addLog("No chapters selected for curriculum generation.");
      return;
    }
    const items = ids
      .map((id) => master.find((m) => m.id === id))
      .filter(Boolean);
    const curriculum = {
      generatedAt: new Date().toISOString(),
      count: items.length,
      items: items.map((it) => ({
        Class: it.Class,
        Subject: it.Subject,
        Book: it.Book,
        Chapter: it.Chapter,
        Year: it.Year,
      })),
    };
    addLog(`Curriculum generated with ${items.length} items (simulated save).`);
    downloadJSON(curriculum, `curriculum_${Date.now()}.json`);
  }

  // Generate materials into staging; skip if same masterId+type exists
  function generateMaterials(type = "lesson") {
    const ids = Object.keys(selectedGenerate).filter(
      (k) => selectedGenerate[k]
    );
    if (!ids.length) {
      addLog(`No chapters selected for ${type} generation.`);
      return;
    }
    let created = 0;
    ids.forEach((id) => {
      const rec = master.find((m) => m.id === id);
      if (!rec) return;
      const exists = staging.find(
        (s) => s.masterId === rec.id && s.type === type
      );
      if (exists) {
        addLog(
          `Skipped generation for ${rec.Chapter} (${type}) — already in staging.`
        );
        return;
      }
      const item = {
        id: "s-" + Math.random().toString(36).slice(2, 9),
        masterId: rec.id,
        type,
        chapter: rec.Chapter,
        book: rec.Book,
        content: `Auto-generated ${type} for ${rec.Chapter}`,
        status: "pending",
        modifiedBy: "RKG",
        createdAt: nowStr(),
      };
      setStaging((s) => [item, ...s]);
      created++;
      addLog(`Generated ${type} for ${rec.Chapter} into staging.`);
    });
    addLog(`Generation completed. created=${created}`);
  }

  // Edit staging content
  function editStaging(id, newContent) {
    setStaging((prev) =>
      prev.map((s) =>
        s.id === id ? { ...s, content: newContent, modifiedAt: nowStr() } : s
      )
    );
    addLog(`Edited staging item ${id}.`);
  }

  function submitForApproval(id) {
    setStaging((prev) =>
      prev.map((s) => (s.id === id ? { ...s, status: "awaiting_approval" } : s))
    );
    addLog(`Submitted ${id} for approval.`);
  }

  // Approver actions
  function approve(id) {
    const item = staging.find((s) => s.id === id);
    if (!item) {
      addLog("Approve failed: item not found.");
      return;
    }
    setProduction((p) => [item, ...p]);
    setStaging((s) => s.filter((x) => x.id !== id));
    addLog(`Approved ${id} and moved to production.`);
  }

  function reject(id, reason = "Rejected by approver.") {
    setStaging((prev) =>
      prev.map((s) =>
        s.id === id ? { ...s, status: "rejected", reviewerComments: reason } : s
      )
    );
    addLog(`Rejected ${id}: ${reason}`);
  }

  // Topic modeling placeholder
  //   function runTopicModel(masterId) {
  //     const rec = master.find((m) => m.id === masterId);
  //     if (!rec) {
  //       addLog("Topic modeling failed: master record not found.");
  //       return;
  //     }
  //     const topics = [
  //       {
  //         id: "t1",
  //         title: "Core Concepts",
  //         keywords: ["definition", "examples", "practice"],
  //       },
  //       {
  //         id: "t2",
  //         title: "Problem Solving",
  //         keywords: ["questions", "worked examples"],
  //       },
  //     ];
  //     addLog(
  //       `Topic modeling run for ${rec.Chapter}: ${topics
  //         .map((t) => t.title)
  //         .join(", ")}`
  //     );
  //     downloadJSON(
  //       { masterId, topics },
  //       `topics_${rec.Chapter.replace(/\s+/g, "_")}.json`
  //     );
  //   }

  // UI small helpers
  const toggleSelectVector = (id) =>
    setSelectedVectors((s) => ({ ...s, [id]: !s[id] }));
  const toggleSelectCurr = (id) =>
    setSelectedCurriculum((s) => ({ ...s, [id]: !s[id] }));
  const toggleSelectGen = (id) =>
    setSelectedGenerate((s) => ({ ...s, [id]: !s[id] }));

  return (
    <div
      style={{
        display: "flex",
        minHeight: "100vh",
        fontFamily: "Inter, Arial, sans-serif",
      }}
    >
      <aside
        style={{
          width: 260,
          borderRight: "1px solid #e6e6e6",
          padding: 18,
          background: "#fff",
        }}
      >
        {/* <h2 style={{ margin: 0 }}>EduAdmin Mock</h2>
        <p style={{ color: "#666", fontSize: 13, marginTop: 6 }}>
          Single-file UI demo
        </p> */}

        <nav style={{ marginTop: 18 }}>
          {[
            "master",
            "vectors",
            "curriculum",
            "generate",
            "staging",
            "approver",
          ].map((t) => (
            <div
              key={t}
              onClick={() => setActiveTab(t)}
              style={{
                padding: "10px 8px",
                marginBottom: 8,
                cursor: "pointer",
                borderRadius: 6,
                background: activeTab === t ? "#eef3ff" : "transparent",
              }}
            >
              {t.toUpperCase()}
            </div>
          ))}
        </nav>

        {/* <div style={{ marginTop: 12 }}>
          <button
            onClick={() => {
              setCsvText(
                "Class,Subject,Book,Chapter,Language,Year,PDF\n5,Maths,NCERT Maths,Fractions,English,2024,/pdfs/..."
              );
              addLog("Reset CSV editor to example row.");
            }}
            style={{
              width: "100%",
              padding: 8,
              background: "#1E6AFF",
              color: "#fff",
              border: "none",
              borderRadius: 6,
            }}
          >
            Load Example Row
          </button>
        </div> */}

        {/* <div style={{ marginTop: 18 }}>
          <div style={{ fontSize: 13, color: "#666" }}>Activity</div>
          <div style={{ marginTop: 8, maxHeight: 240, overflow: "auto" }}>
            {logs.length === 0 ? (
              <div style={{ color: "#999" }}>No activity yet</div>
            ) : (
              logs.map((l, i) => (
                <div key={i} style={{ marginBottom: 8 }}>
                  <div style={{ fontSize: 11, color: "#999" }}>{l.at}</div>
                  <div>{l.msg}</div>
                </div>
              ))
            )}
          </div>
        </div> */}
      </aside>

      <main style={{ flex: 1, padding: 20, background: "#f6f7fb" }}>
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 18,
          }}
        >
          <div>
            <h1 style={{ margin: 0 }}>Content Upload</h1>
            {/* <div style={{ color: "#666", fontSize: 13 }}>
              Demo UI — frontend only
            </div> */}
          </div>
          {/* <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 13 }}>
              Signed in as <b>designer@org</b>
            </div>
          </div> */}
        </header>

        {/* MASTER UPLOAD */}
        {activeTab === "master" && (
          <section>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 360px",
                gap: 14,
              }}
            >
              <div style={{ background: "#fff", padding: 14, borderRadius: 8 }}>
                <h3 style={{ marginTop: 0 }}>Upload Master Excel</h3>
                {/* <p style={{ color: "#666" }}>Upload a single-file Excel.</p> */}

                {/* <div>
                  <textarea
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                    rows={6}
                    style={{
                      width: "100%",
                      fontFamily: "monospace",
                      padding: 8,
                    }}
                  />
                </div> */}

                <div
                  style={{
                    marginTop: 8,
                    display: "flex",
                    gap: 8,
                    alignItems: "center",
                  }}
                >
                  <input
                    type="file"
                    accept=".csv"
                    onChange={(e) => handleFileUpload(e.target.files?.[0])}
                  />
                  {/* <button
                    onClick={importFromCsvText}
                    style={{
                      padding: "8px 12px",
                      background: "#1E6AFF",
                      color: "#fff",
                      border: "none",
                      borderRadius: 6,
                    }}
                  >
                    Import CSV
                  </button> */}
                  <button
                    onClick={() => {
                      setMaster([]);
                      addLog("Cleared master records.");
                    }}
                    style={{
                      padding: "8px 8px",
                      background: "#f44336",
                      color: "#fff",
                      border: "none",
                      borderRadius: 6,
                    }}
                  >
                    Clear
                  </button>
                </div>

                <div style={{ marginTop: 16 }}>
                  <h4 style={{ margin: "8px 0" }}>Master Records (preview)</h4>
                  <div
                    style={{
                      border: "1px solid #eee",
                      borderRadius: 6,
                      maxHeight: 320,
                      overflow: "auto",
                    }}
                  >
                    <table
                      style={{ width: "100%", borderCollapse: "collapse" }}
                    >
                      <thead
                        style={{
                          position: "sticky",
                          top: 0,
                          background: "#fff",
                        }}
                      >
                        <tr>
                          <th style={{ textAlign: "left", padding: 8 }}>
                            Class
                          </th>
                          <th style={{ textAlign: "left", padding: 8 }}>
                            Subject
                          </th>
                          <th style={{ textAlign: "left", padding: 8 }}>
                            Book
                          </th>
                          <th style={{ textAlign: "left", padding: 8 }}>
                            Chapter
                          </th>
                          <th style={{ textAlign: "left", padding: 8 }}>
                            Year
                          </th>
                          <th style={{ textAlign: "left", padding: 8 }}>PDF</th>
                        </tr>
                      </thead>
                      <tbody>
                        {master.length === 0 ? (
                          <tr>
                            <td
                              colSpan={6}
                              style={{ padding: 12, color: "#999" }}
                            >
                              No records. Paste CSV and click Import CSV.
                            </td>
                          </tr>
                        ) : (
                          master.map((r) => (
                            <tr
                              key={r.id}
                              style={{ borderBottom: "1px solid #f1f1f1" }}
                            >
                              <td style={{ padding: 8 }}>{r.Class}</td>
                              <td style={{ padding: 8 }}>{r.Subject}</td>
                              <td style={{ padding: 8 }}>{r.Book}</td>
                              <td style={{ padding: 8 }}>{r.Chapter}</td>
                              <td style={{ padding: 8 }}>{r.Year}</td>
                              <td style={{ padding: 8 }}>{r.PDF || "—"}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <aside
                style={{ background: "#fff", padding: 14, borderRadius: 8 }}
              >
                <h4 style={{ marginTop: 0 }}>Notes</h4>
                <p style={{ color: "#666", fontSize: 13 }}>
                  Rules enforced on import:
                </p>
                <ul style={{ color: "#666", fontSize: 13 }}>
                  <li>Do not add duplicate Book+Chapter for the same Year.</li>
                  <li>
                    PDF path is stored as-is (system will copy files
                    server-side).
                  </li>
                </ul>
                {/* <div style={{ marginTop: 12 }}>
                  <button
                    onClick={() => {
                      addLog("PDF directory sync simulated.");
                    }}
                    style={{ padding: "8px 12px" }}
                  >
                    Simulate PDF Sync
                  </button>
                </div> */}
              </aside>
            </div>
          </section>
        )}

        {/* VECTORS */}
        {activeTab === "vectors" && (
          <section>
            <div style={{ background: "#fff", padding: 12, borderRadius: 8 }}>
              <h3 style={{ marginTop: 0 }}>Vector Database</h3>
              <p style={{ color: "#666" }}>
                Select chapters to embed to the vector DB. Prevents duplicate
                PDF+Year uploads.
              </p>

              <div style={{ marginBottom: 8 }}>
                <input
                  placeholder="Filter class"
                  value={filter.Class}
                  onChange={(e) =>
                    setFilter((f) => ({ ...f, Class: e.target.value }))
                  }
                  style={{ marginRight: 8 }}
                />
                <input
                  placeholder="Filter subject"
                  value={filter.Subject}
                  onChange={(e) =>
                    setFilter((f) => ({ ...f, Subject: e.target.value }))
                  }
                />
              </div>

              <div
                style={{
                  border: "1px solid #eee",
                  borderRadius: 6,
                  maxHeight: 260,
                  overflow: "auto",
                }}
              >
                <table style={{ width: "100%" }}>
                  <thead style={{ background: "#fafafa" }}>
                    <tr>
                      <th style={{ padding: 8 }}></th>
                      <th style={{ padding: 8 }}>Class</th>
                      <th style={{ padding: 8 }}>Book</th>
                      <th style={{ padding: 8 }}>Chapter</th>
                      <th style={{ padding: 8 }}>Year</th>
                      <th style={{ padding: 8 }}>PDF</th>
                      <th style={{ padding: 8 }}>Vector</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredMaster.length === 0 ? (
                      <tr>
                        <td colSpan={7} style={{ padding: 12, color: "#999" }}>
                          No records match filter.
                        </td>
                      </tr>
                    ) : (
                      filteredMaster.map((r) => {
                        const exists = vectorStore.find(
                          (v) =>
                            v.PDF === r.PDF && String(v.Year) === String(r.Year)
                        );
                        return (
                          <tr
                            key={r.id}
                            style={{ borderBottom: "1px solid #f1f1f1" }}
                          >
                            <td style={{ padding: 8 }}>
                              <input
                                type="checkbox"
                                checked={!!selectedVectors[r.id]}
                                onChange={() => toggleSelectVector(r.id)}
                              />
                            </td>
                            <td style={{ padding: 8 }}>{r.Class}</td>
                            <td style={{ padding: 8 }}>{r.Book}</td>
                            <td style={{ padding: 8 }}>{r.Chapter}</td>
                            <td style={{ padding: 8 }}>{r.Year}</td>
                            <td style={{ padding: 8 }}>{r.PDF || "—"}</td>
                            <td style={{ padding: 8 }}>
                              {exists ? (
                                <span
                                  style={{ color: "#0a7", fontWeight: 600 }}
                                >
                                  Embedded
                                </span>
                              ) : (
                                "Not Embedded"
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div style={{ marginTop: 10 }}>
                <button onClick={uploadVectors} style={{ marginRight: 8 }}>
                  Upload Selected to Vector DB
                </button>
                <button onClick={deleteSelectedVectors}>
                  Delete Selected Vectors
                </button>
              </div>

              <div style={{ marginTop: 12 }}>
                <h4>Vector Records</h4>
                <div
                  style={{
                    border: "1px solid #eee",
                    borderRadius: 6,
                    maxHeight: 160,
                    overflow: "auto",
                  }}
                >
                  <table style={{ width: "100%" }}>
                    <thead style={{ background: "#fafafa" }}>
                      <tr>
                        <th style={{ padding: 8 }}>Id</th>
                        <th style={{ padding: 8 }}>File</th>
                        <th style={{ padding: 8 }}>Book</th>
                        <th style={{ padding: 8 }}>Chapter</th>
                        <th style={{ padding: 8 }}>Year</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vectorStore.length === 0 ? (
                        <tr>
                          <td
                            colSpan={5}
                            style={{ padding: 12, color: "#999" }}
                          >
                            No vector records.
                          </td>
                        </tr>
                      ) : (
                        vectorStore.map((v) => (
                          <tr key={v.id}>
                            <td style={{ padding: 8 }}>{v.id}</td>
                            <td style={{ padding: 8 }}>{v.PDF}</td>
                            <td style={{ padding: 8 }}>{v.Book}</td>
                            <td style={{ padding: 8 }}>{v.Chapter}</td>
                            <td style={{ padding: 8 }}>{v.Year}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* CURRICULUM */}
        {activeTab === "curriculum" && (
          <section>
            <div style={{ background: "#fff", padding: 12, borderRadius: 8 }}>
              <h3 style={{ marginTop: 0 }}>Curriculum Creation (Pedagogy)</h3>
              <p style={{ color: "#666" }}>
                Select chapters and generate curriculum (JSON download
                simulated).
              </p>

              <div
                style={{
                  border: "1px solid #eee",
                  borderRadius: 6,
                  maxHeight: 260,
                  overflow: "auto",
                }}
              >
                <table style={{ width: "100%" }}>
                  <thead style={{ background: "#fafafa" }}>
                    <tr>
                      <th></th>
                      <th style={{ padding: 8 }}>Chapter</th>
                      <th style={{ padding: 8 }}>Book</th>
                      <th style={{ padding: 8 }}>Year</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredMaster.length === 0 ? (
                      <tr>
                        <td colSpan={4} style={{ padding: 12, color: "#999" }}>
                          No chapters
                        </td>
                      </tr>
                    ) : (
                      filteredMaster.map((r) => (
                        <tr key={r.id}>
                          <td style={{ padding: 8 }}>
                            <input
                              type="checkbox"
                              checked={!!selectedCurriculum[r.id]}
                              onChange={() => toggleSelectCurr(r.id)}
                            />
                          </td>
                          <td style={{ padding: 8 }}>{r.Chapter}</td>
                          <td style={{ padding: 8 }}>{r.Book}</td>
                          <td style={{ padding: 8 }}>{r.Year}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div style={{ marginTop: 8 }}>
                <button onClick={generateCurriculum} style={{ marginRight: 8 }}>
                  Generate Curriculum (JSON)
                </button>
                <button onClick={() => addLog("Generate XLS simulated")}>
                  Generate XLS (simulated)
                </button>
              </div>

              <div style={{ marginTop: 12 }}>
                <h4>Pedagogy Viewer (Excel-style)</h4>
                <div
                  style={{
                    border: "1px solid #eee",
                    borderRadius: 6,
                    padding: 8,
                    maxHeight: 160,
                    overflow: "auto",
                  }}
                >
                  {filteredMaster.length === 0 ? (
                    <div style={{ color: "#999" }}>No pedagogy rows</div>
                  ) : (
                    filteredMaster.map((r) => (
                      <div
                        key={r.id}
                        style={{
                          padding: 6,
                          borderBottom: "1px solid #f5f5f5",
                        }}
                      >
                        <b>{r.Chapter}</b> — Activity-based • Assessment:
                        Worksheet
                      </div>
                    ))
                  )}
                </div>
                <div style={{ marginTop: 8 }}>
                  <button onClick={() => addLog("Download XLS (simulated)")}>
                    Download XLS
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* GENERATE MATERIALS */}
        {activeTab === "generate" && (
          <section>
            <div style={{ background: "#fff", padding: 12, borderRadius: 8 }}>
              <h3 style={{ marginTop: 0 }}>
                Generate Lesson Plans / Quizzes / Assignments
              </h3>
              <p style={{ color: "#666" }}>
                Select chapters to generate materials and store them in staging.
              </p>

              <div
                style={{
                  border: "1px solid #eee",
                  borderRadius: 6,
                  maxHeight: 260,
                  overflow: "auto",
                }}
              >
                <table style={{ width: "100%" }}>
                  <thead style={{ background: "#fafafa" }}>
                    <tr>
                      <th></th>
                      <th style={{ padding: 8 }}>Chapter</th>
                      <th style={{ padding: 8 }}>Book</th>
                      <th style={{ padding: 8 }}>Staging Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredMaster.length === 0 ? (
                      <tr>
                        <td colSpan={4} style={{ padding: 12, color: "#999" }}>
                          No chapters
                        </td>
                      </tr>
                    ) : (
                      filteredMaster.map((r) => (
                        <tr key={r.id}>
                          <td style={{ padding: 8 }}>
                            <input
                              type="checkbox"
                              checked={!!selectedGenerate[r.id]}
                              onChange={() => toggleSelectGen(r.id)}
                            />
                          </td>
                          <td style={{ padding: 8 }}>{r.Chapter}</td>
                          <td style={{ padding: 8 }}>{r.Book}</td>
                          <td style={{ padding: 8 }}>
                            {staging.find((s) => s.masterId === r.id)
                              ? "Exists in staging"
                              : "Not generated"}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div style={{ marginTop: 10 }}>
                <button
                  onClick={() => generateMaterials("lesson")}
                  style={{ marginRight: 8 }}
                >
                  Generate Lesson Plans
                </button>
                <button
                  onClick={() => generateMaterials("quiz")}
                  style={{ marginRight: 8 }}
                >
                  Generate Quizzes
                </button>
                <button onClick={() => generateMaterials("assignment")}>
                  Generate Assignments
                </button>
              </div>
            </div>
          </section>
        )}

        {/* STAGING */}
        {activeTab === "staging" && (
          <section>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "320px 1fr 320px",
                gap: 12,
              }}
            >
              <div style={{ background: "#fff", padding: 12, borderRadius: 8 }}>
                <h4 style={{ marginTop: 0 }}>Chapters</h4>
                <div style={{ maxHeight: 460, overflow: "auto" }}>
                  {master.map((m) => (
                    <div
                      key={m.id}
                      style={{ padding: 8, borderBottom: "1px solid #f6f6f6" }}
                    >
                      {m.Chapter}
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ background: "#fff", padding: 12, borderRadius: 8 }}>
                <h4 style={{ marginTop: 0 }}>Editor (Staging Items)</h4>
                {staging.length === 0 ? (
                  <div style={{ color: "#999" }}>
                    No staging items. Generate materials to populate.
                  </div>
                ) : (
                  staging.map((s) => (
                    <div
                      key={s.id}
                      style={{
                        marginBottom: 12,
                        border: "1px solid #eee",
                        padding: 8,
                        borderRadius: 6,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                        }}
                      >
                        <div>
                          <b>{s.chapter}</b> • {s.type}
                        </div>
                        <div style={{ display: "flex", gap: 8 }}>
                          <button
                            onClick={() =>
                              editStaging(s.id, s.content + " (edited)")
                            }
                            style={{ padding: "6px 8px" }}
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => submitForApproval(s.id)}
                            style={{
                              padding: "6px 8px",
                              background: "#1E6AFF",
                              color: "#fff",
                              border: "none",
                              borderRadius: 6,
                            }}
                          >
                            Submit
                          </button>
                        </div>
                      </div>
                      <div style={{ marginTop: 8 }}>{s.content}</div>
                      <div
                        style={{ marginTop: 8, fontSize: 12, color: "#666" }}
                      >
                        Status: {s.status}
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div style={{ background: "#fff", padding: 12, borderRadius: 8 }}>
                <h4 style={{ marginTop: 0 }}>Versions & History</h4>
                <div style={{ color: "#666" }}>
                  Simple timeline placeholder (demo)
                </div>
              </div>
            </div>
          </section>
        )}

        {/* APPROVER */}
        {activeTab === "approver" && (
          <section>
            <div style={{ background: "#fff", padding: 12, borderRadius: 8 }}>
              <h3 style={{ marginTop: 0 }}>Approver Queue</h3>
              <div
                style={{
                  border: "1px solid #eee",
                  borderRadius: 6,
                  maxHeight: 300,
                  overflow: "auto",
                }}
              >
                <table style={{ width: "100%" }}>
                  <thead style={{ background: "#fafafa" }}>
                    <tr>
                      <th style={{ padding: 8 }}>Type</th>
                      <th style={{ padding: 8 }}>Chapter</th>
                      <th style={{ padding: 8 }}>Modified By</th>
                      <th style={{ padding: 8 }}>Date</th>
                      <th style={{ padding: 8 }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {staging.filter((s) => s.status === "awaiting_approval")
                      .length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ padding: 12, color: "#999" }}>
                          No pending approvals
                        </td>
                      </tr>
                    ) : (
                      staging
                        .filter((s) => s.status === "awaiting_approval")
                        .map((s) => (
                          <tr key={s.id}>
                            <td style={{ padding: 8 }}>{s.type}</td>
                            <td style={{ padding: 8 }}>{s.chapter}</td>
                            <td style={{ padding: 8 }}>{s.modifiedBy}</td>
                            <td style={{ padding: 8 }}>{s.createdAt}</td>
                            <td style={{ padding: 8 }}>
                              <button
                                onClick={() => approve(s.id)}
                                style={{ marginRight: 8 }}
                              >
                                Approve
                              </button>
                              <button
                                onClick={() =>
                                  reject(s.id, "Needs improvement")
                                }
                              >
                                Reject
                              </button>
                            </td>
                          </tr>
                        ))
                    )}
                  </tbody>
                </table>
              </div>

              <div style={{ marginTop: 12 }}>
                <h4> Approved Items</h4>
                <div>
                  {production.length === 0 ? (
                    <div style={{ color: "#999" }}>No approved items yet.</div>
                  ) : (
                    production.map((p) => (
                      <div
                        key={p.id}
                        style={{
                          padding: 8,
                          borderBottom: "1px solid #f6f6f6",
                        }}
                      >
                        {p.chapter} • {p.type}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* TOPICS */}
        {/* {activeTab === "topics" && (
          <section>
            <div style={{ background: "#fff", padding: 12, borderRadius: 8 }}>
              <h3 style={{ marginTop: 0 }}>Topic Modeling</h3>
              <p style={{ color: "#666" }}>
                Run on a master chapter or approved lesson. Output simulated
                JSON download.
              </p>
              <div style={{ marginTop: 8 }}>
                <select
                  onChange={(e) => runTopicModel(e.target.value)}
                  style={{ padding: 8 }}
                >
                  <option value="">Select chapter</option>
                  {master.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.Book} — {m.Chapter}
                    </option>
                  ))}
                </select>
              </div>
              <div
                style={{
                  marginTop: 12,
                  border: "1px dashed #eee",
                  borderRadius: 6,
                  padding: 12,
                  color: "#999",
                }}
              >
                Topic visualization placeholder
              </div>
            </div>
          </section>
        )} */}
      </main>
    </div>
  );
}
