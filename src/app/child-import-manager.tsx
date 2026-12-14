"use client";

import { ChangeEvent, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Child = {
  id: string; first_name: string; last_name: string; street_address: string; postal_code: string; city: string;
  birth_date: string; phone_number: string | null; street_id: string | null; congregation_member: boolean;
  source_note: string | null; is_active: boolean; streets?: { name: string } | null;
};
type Street = { id: string; name: string };
type Field = "first_name" | "last_name" | "full_name" | "birth_date" | "street_address" | "postal_code" | "city" | "phone_number" | "street" | "congregation_member" | "source_note";
type Draft = Record<Field, string>;
type StoredRow = Omit<Draft, "congregation_member"> & {
  congregation_member: boolean | null;
  id: string; source_row: number; child_id: string | null; review_status: string; admin_decision: string | null;
  original_data: Record<string, unknown> | null; potential: Child | null;
};
type Batch = { id: string; filename: string; imported_at: string; total_rows: number; status: string; complete_roster: boolean };
const labels: Record<Field, string> = {
  first_name: "Voornaam", last_name: "Achternaam", full_name: "Volledige naam", birth_date: "Geboortedatum",
  street_address: "Adres", postal_code: "Postcode", city: "Woonplaats", phone_number: "Telefoon",
  street: "Straat (voor school)", congregation_member: "Lid GKU-PKN", source_note: "Andere gemeente",
};
const fields = Object.keys(labels) as Field[];
const emptyDraft = (): Draft => ({ first_name: "", last_name: "", full_name: "", birth_date: "", street_address: "", postal_code: "", city: "", phone_number: "", street: "", congregation_member: "", source_note: "" });
const clean = (value: unknown) => String(value ?? "").trim();
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("nl-NL").replace(/[^a-z0-9]/g, "");
const childSnapshot = (child: Child) => ({
  first_name: child.first_name, last_name: child.last_name, street_address: child.street_address, postal_code: child.postal_code,
  city: child.city, birth_date: child.birth_date, phone_number: child.phone_number, street_id: child.street_id,
  congregation_member: child.congregation_member, source_note: child.source_note, is_active: child.is_active,
});
function dateValue(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.valueOf())) return value.toISOString().slice(0, 10);
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000);
    return date.toISOString().slice(0, 10);
  }
  const raw = clean(value);
  if (!raw) return "";
  if (/^\d{4}-\d{1,2}-\d{1,2}/.test(raw)) {
    const [y, m, d] = raw.slice(0, 10).split("-");
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  const match = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (match) return `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
  return "";
}
function different(draft: Draft | StoredRow, child: Child, streets: Street[] = []) {
  const fieldsToCompare: Array<[Field, keyof Child]> = [
    ["first_name", "first_name"], ["last_name", "last_name"], ["street_address", "street_address"],
    ["postal_code", "postal_code"], ["city", "city"], ["birth_date", "birth_date"], ["phone_number", "phone_number"],
    ["source_note", "source_note"],
  ];
  const changes = fieldsToCompare.filter(([field, key]) => draft[field] !== "" && draft[field] !== null && normalize(String(draft[field])) !== normalize(String(child[key] ?? "")));
  if (draft.street) {
    const importedStreet = streets.find((street) => normalize(street.name) === normalize(draft.street));
    if (importedStreet?.id !== child.street_id) changes.push(["street", "street_id"]);
  }
  if (draft.congregation_member !== "" && draft.congregation_member !== null) {
    const importedMember = typeof draft.congregation_member === "boolean"
      ? draft.congregation_member
      : !/^(nee|no|false|0)$/i.test(draft.congregation_member);
    if (importedMember !== child.congregation_member) changes.push(["congregation_member", "congregation_member"]);
  }
  return changes;
}
function suggest(headers: string[], field: Field) {
  const terms: Record<Field, string[]> = {
    first_name: ["voornaam", "first name"], last_name: ["achternaam", "familienaam", "last name"],
    full_name: ["volledige naam", "naam kind"], birth_date: ["geboortedatum", "geboren", "birth"],
    street_address: ["adres", "woonadres"], postal_code: ["postcode", "postal"], city: ["woonplaats", "plaats"],
    phone_number: ["telefoon", "mobiel", "phone"], street: ["straat"], congregation_member: ["lid", "gemeente"],
    source_note: ["andere gemeente", "herkomst"],
  };
  return headers.find((header) => terms[field].some((term) => normalize(header).includes(normalize(term)))) ?? "";
}

export default function ChildImportManager({ profileId, children, streets, onUpdated }: {
  profileId: string; children: Child[]; streets: Street[]; onUpdated: () => Promise<void>;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [activeBatch, setActiveBatch] = useState<string | null>(null);
  const [activeRows, setActiveRows] = useState<StoredRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<unknown[][]>([]);
  const [headerLine, setHeaderLine] = useState(0);
  const [mapping, setMapping] = useState<Record<Field, string>>(() => emptyDraft());
  const [completeRoster, setCompleteRoster] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [showSetup, setShowSetup] = useState(false);
  const [selectedSheet, setSelectedSheet] = useState("");
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [workbookRows, setWorkbookRows] = useState<Record<string, unknown[][]>>({});
  const [filter, setFilter] = useState("open");

  const loadBatches = async () => {
    const { data } = await supabase.from("import_batches").select("id,filename,imported_at,total_rows,status,complete_roster").order("imported_at", { ascending: false }).limit(12);
    setBatches((data ?? []) as Batch[]);
  };
  useEffect(() => { void loadBatches(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const readSheet = async (name: string, bookRows = workbookRows) => {
    const rows = bookRows[name] ?? [];
    setSelectedSheet(name);
    setRawRows(rows);
    const maxCols = Math.max(0, ...rows.slice(0, 30).map((row) => row.length));
    const row0 = rows[0] ?? [];
    const nextHeaders = Array.from({ length: maxCols }, (_, i) => clean(row0[i]) || `Kolom ${i + 1}`);
    setHeaders(nextHeaders);
    setHeaderLine(0);
    const nextMap = emptyDraft();
    for (const field of fields) nextMap[field] = suggest(nextHeaders, field);
    setMapping(nextMap);
  };
  const changeHeader = (line: number) => {
    setHeaderLine(line);
    const row = rawRows[line] ?? [];
    const nextHeaders = row.map((value, index) => clean(value) || `Kolom ${index + 1}`);
    setHeaders(nextHeaders);
    const nextMapping = emptyDraft();
    for (const field of fields) nextMapping[field] = suggest(nextHeaders, field);
    setMapping(nextMapping);
  };
  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const XLSX = await import("xlsx");
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
      const rowsBySheet: Record<string, unknown[][]> = {};
      for (const name of workbook.SheetNames) rowsBySheet[name] = XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, defval: "", raw: true }) as unknown[][];
      setFileName(file.name); setSheetNames(workbook.SheetNames); setWorkbookRows(rowsBySheet);
      setShowSetup(true); setActiveBatch(null);
      if (workbook.SheetNames[0]) await readSheet(workbook.SheetNames[0], rowsBySheet);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Dit Excel-bestand kon niet worden gelezen.");
    } finally { setBusy(false); event.target.value = ""; }
  };
  const preview = useMemo(() => {
    const dataRows = rawRows.slice(headerLine + 1);
    const headerValues = (rawRows[headerLine] ?? []).map((value, index) => clean(value) || `Kolom ${index + 1}`);
    const getValue = (row: unknown[], headerName: string) => clean(row[headerValues.indexOf(headerName)]);
    return dataRows.map((row, index) => {
      const draft = emptyDraft();
      for (const field of fields) {
        const value = mapping[field] ? getValue(row, mapping[field]) : "";
        draft[field] = field === "birth_date" ? dateValue(row[headerValues.indexOf(mapping[field])]) : value;
      }
      if (!draft.first_name && draft.full_name) {
        const parts = draft.full_name.split(/\s+/);
        draft.first_name = parts.shift() ?? "";
        draft.last_name = parts.join(" ");
      }
      const match = draft.birth_date ? children.find((child) =>
        normalize(child.first_name) === normalize(draft.first_name) &&
        normalize(child.last_name) === normalize(draft.last_name) && child.birth_date === draft.birth_date
      ) : undefined;
      const candidate = !match ? children.find((child) =>
        (draft.birth_date && child.birth_date === draft.birth_date) ||
        (draft.first_name && draft.last_name && normalize(child.first_name) === normalize(draft.first_name) && normalize(child.last_name) === normalize(draft.last_name))
      ) : undefined;
      const street = streets.find((item) => normalize(item.name) === normalize(draft.street));
      const isMember = /^(nee|no|false|0)$/i.test(draft.congregation_member) ? false : draft.congregation_member ? true : null;
      const filled = Object.fromEntries(Object.entries(draft).filter(([, value]) => value)) as Partial<Draft>;
      return { source_row: headerLine + index + 2, draft, match, candidate, street_id: street?.id ?? null, is_member: isMember, filled };
    }).filter((item) => item.draft.first_name && item.draft.last_name && item.draft.birth_date);
  }, [rawRows, headerLine, mapping, children, streets]);
  const unrecognizedCount = rawRows.slice(headerLine + 1).filter((row) => row.some((cell) => clean(cell))).length - preview.length;

  const openCount = activeRows.filter((row) => row.review_status !== "resolved").length;
  const filteredRows = activeRows.filter((row) => filter === "all" || (filter === "open" ? row.review_status !== "resolved" : row.review_status === "resolved"));
  const activeBatchData = batches.find((batch) => batch.id === activeBatch);

  const startBatch = async () => {
    if (!preview.length) { setError("Er zijn geen rijen gevonden met een voornaam, achternaam en geldige geboortedatum. Controleer de kopregel en kolomkeuze."); return; }
    setBusy(true); setError(""); setNotice("");
    const { data: season } = await supabase.from("seasons").select("id").eq("is_active", true).maybeSingle();
    const { data: batch, error: batchError } = await supabase.from("import_batches").insert({
      season_id: season?.id ?? null, filename: fileName, imported_by: profileId, total_rows: preview.length,
      status: "reviewing", complete_roster: completeRoster,
    }).select("id").single();
    if (batchError || !batch) { setError(batchError?.message ?? "Import kon niet worden aangemaakt."); setBusy(false); return; }
    const foundIds = new Set(preview.flatMap((item) => item.match ? [item.match.id] : []));
    const rowsToInsert = preview.map((item) => {
      const source = item.match;
      const changed = source ? different(item.draft, source, streets).length > 0 : true;
      const rowStatus = source ? (changed ? "matched" : "resolved") : "new_child";
      const rowDecision = source ? (changed ? null : "keep") : null;
      return {
        batch_id: batch.id, child_id: source?.id ?? null, source_row: item.source_row,
        first_name: item.draft.first_name, last_name: item.draft.last_name, street_address: item.draft.street_address || null,
        postal_code: item.draft.postal_code || null, city: item.draft.city || null, birth_date: item.draft.birth_date,
        phone_number: item.draft.phone_number || null, street_id: item.street_id, congregation_member: item.is_member,
        source_note: item.draft.source_note || null, review_status: rowStatus, admin_decision: rowDecision,
        original_data: source ? childSnapshot(source) : null,
      };
    });
    if (completeRoster) {
      children.filter((child) => child.is_active && !foundIds.has(child.id)).forEach((child, index) => rowsToInsert.push({
        batch_id: batch.id, child_id: child.id, source_row: 1000000 + index,
        first_name: child.first_name, last_name: child.last_name, street_address: child.street_address,
        postal_code: child.postal_code, city: child.city, birth_date: child.birth_date, phone_number: child.phone_number,
        street_id: child.street_id, congregation_member: child.congregation_member, source_note: child.source_note,
        review_status: "missing_from_file", admin_decision: null, original_data: childSnapshot(child),
      }));
    }
    const insertRows = rowsToInsert as Array<Record<string, unknown>>;
    for (let start = 0; start < insertRows.length; start += 200) {
      const { error: rowsError } = await supabase.from("import_rows").insert(insertRows.slice(start, start + 200));
      if (rowsError) {
        await supabase.from("import_batches").delete().eq("id", batch.id);
        setError(`De importregels konden niet worden opgeslagen: ${rowsError.message}`);
        setBusy(false); return;
      }
    }
    setShowSetup(false); setActiveBatch(batch.id); await loadBatch(batch.id); await loadBatches();
    setNotice(`Import aangemaakt met ${preview.length} Excel-rijen${completeRoster ? " en ontbrekende kinderen ter controle" : ""}. Beoordeel elke regel hieronder.`);
    setBusy(false);
  };

  const loadBatch = async (id: string) => {
    const { data, error: rowsError } = await supabase.from("import_rows")
      .select("id,source_row,child_id,first_name,last_name,street_address,postal_code,city,birth_date,phone_number,street_id,congregation_member,source_note,review_status,admin_decision,original_data")
      .eq("batch_id", id).order("source_row");
    if (rowsError) { setError(rowsError.message); return; }
    const rows = (data ?? []) as unknown as StoredRow[];
    setActiveRows(rows.map((row) => {
      const potential = row.child_id ? null : children.find((child) =>
        child.birth_date === row.birth_date ||
        (normalize(child.first_name) === normalize(row.first_name) && normalize(child.last_name) === normalize(row.last_name))
      ) ?? null;
      return { ...row, potential };
    }));
    setActiveBatch(id); setError(""); setNotice("");
  };
  const review = async (row: StoredRow, decision: string, linkedChild?: Child) => {
    const child = linkedChild ?? (row.child_id ? children.find((item) => item.id === row.child_id) : undefined);
    const status = "resolved";
    const payload: Record<string, unknown> = {
      review_status: status, admin_decision: decision, reviewed_by: profileId, reviewed_at: new Date().toISOString(),
    };
    if (child && !row.child_id) {
      payload.child_id = child.id;
      payload.original_data = childSnapshot(child);
    }
    const { error: updateError } = await supabase.from("import_rows").update(payload).eq("id", row.id);
    if (updateError) { setError(updateError.message); return; }
    if (child && activeBatch && ((row.review_status === "missing_from_file" && decision === "keep_active") || (!row.child_id && decision === "keep"))) {
      await supabase.from("import_rows").update({ review_status: "resolved", admin_decision: "keep_active", reviewed_by: profileId, reviewed_at: new Date().toISOString() }).eq("batch_id", activeBatch).eq("child_id", child.id).eq("review_status", "missing_from_file");
    }
    if (activeBatch) await loadBatch(activeBatch);
  };
  const apply = async () => {
    if (!activeBatch) return;
    if (openCount) { setError(`Beoordeel eerst alle ${openCount} openstaande regels.`); return; }
    const deactivateCount = activeRows.filter((row) => row.admin_decision === "deactivate").length;
    if (!window.confirm(`Deze import toepassen? De app voegt nieuwe kinderen toe, werkt goedgekeurde gegevens bij en maakt ${deactivateCount} kinderen inactief. Dit wordt in één databasebewerking verwerkt.`)) return;
    setBusy(true); setError(""); setNotice("");
    const { data, error: applyError } = await supabase.rpc("apply_child_import_batch", { p_batch_id: activeBatch });
    if (applyError) setError(applyError.message);
    else {
      const counts = data as Record<string, number>;
      setNotice(`Import verwerkt: ${counts.added ?? 0} toegevoegd, ${counts.updated ?? 0} bijgewerkt, ${counts.deactivated ?? 0} inactief gemaakt, ${counts.skipped ?? 0} overgeslagen.`);
      setActiveBatch(null); setActiveRows([]); await loadBatches(); await onUpdated();
    }
    setBusy(false);
  };
  const cancelBatch = async () => {
    if (!activeBatch || !window.confirm("Deze import annuleren? De importgeschiedenis blijft bewaard; de kindgegevens worden niet aangepast.")) return;
    const { error: cancelError } = await supabase.from("import_batches").update({ status: "cancelled" }).eq("id", activeBatch);
    if (cancelError) setError(cancelError.message);
    else { setNotice("Import geannuleerd. Er zijn geen kindgegevens aangepast."); setActiveBatch(null); setActiveRows([]); await loadBatches(); }
  };
  const displayDate = (date: string) => date ? new Intl.DateTimeFormat("nl-NL", { dateStyle: "medium" }).format(new Date(`${date}T12:00:00`)) : "Onbekend";

  return <section className="panel admin-panel child-import-panel">
    <div className="panel-heading"><div><div className="panel-kicker">JAARLIJKSE CONTROLE</div><h2>Excel-import leerlingen</h2></div><label className="button primary">{busy ? "Bezig…" : "Excel-bestand kiezen"}<input type="file" accept=".xls,.xlsx,.xlsm" hidden disabled={busy} onChange={(event) => void onFile(event)}/></label></div>
    <p className="admin-help">Vergelijk het nieuwe leerlingenbestand met de database. Excel wordt lokaal in je browser gelezen; alleen de gekozen leerlingvelden gaan naar de database.</p>
    {notice && <div className="connected-notice success">{notice}</div>}{error && <div className="connected-notice error" role="alert">{error}</div>}
    {showSetup && <div className="import-setup">
      <h3>Bestand controleren · {fileName}</h3>
      <div className="form-row"><label>Werkblad<select value={selectedSheet} onChange={(event) => void readSheet(event.target.value)}>{sheetNames.map((name) => <option key={name}>{name}</option>)}</select></label><label>Rij met kolomnamen<input type="number" min={1} max={rawRows.length} value={headerLine + 1} onChange={(event) => changeHeader(Math.max(0, Number(event.target.value) - 1))}/></label></div>
      <p className="admin-help">Koppel de kolommen uit Excel. Een lege keuze betekent dat deze gegevens niet uit het bestand komen.</p>
      <div className="import-mapping-grid">{fields.map((field) => <label key={field}>{labels[field]}<select value={mapping[field]} onChange={(event) => setMapping({ ...mapping, [field]: event.target.value })}><option value="">Niet gebruiken</option>{headers.map((header) => <option key={header}>{header}</option>)}</select></label>)}</div>
      <label className="import-roster-check"><input type="checkbox" checked={completeRoster} onChange={(event) => setCompleteRoster(event.target.checked)}/><span><b>Dit bestand is de volledige jaarlijkse leerlingenlijst</b><small>Dan worden kinderen die ontbreken als aparte regels ter beoordeling toegevoegd. Ze worden niet automatisch inactief gemaakt.</small></span></label>
      <div className="import-preview-summary"><b>{preview.length} herkende leerlingen</b><span>{preview.filter((row) => row.match).length} exacte matches · {preview.filter((row) => row.candidate && !row.match).length} mogelijke matches · {preview.filter((row) => !row.match && !row.candidate).length} nieuwe leerlingen</span>{unrecognizedCount > 0 && <span className="import-warning">{unrecognizedCount} niet-herkende rijen (naam/geboortedatum ontbreekt of kolom niet gekoppeld)</span>}{completeRoster && <span>{children.filter((child) => child.is_active && !preview.some((row) => row.match?.id === child.id)).length} actieve kinderen ontbreken in dit bestand</span>}</div>
      <div className="modal-actions"><button className="button secondary" onClick={() => setShowSetup(false)}>Annuleren</button><button className="button primary" disabled={busy || preview.length === 0} onClick={() => void startBatch()}>{busy ? "Vergelijken…" : "Vergelijking starten"}</button></div>
    </div>}
    {!showSetup && !activeBatch && <div className="import-history"><h3>Eerdere imports</h3>{batches.length ? <ul className="admin-list">{batches.map((batch) => <li key={batch.id}><div><b>{batch.filename}</b><small>{displayDate(batch.imported_at.slice(0, 10))} · {batch.total_rows} Excel-rijen · {batch.status === "completed" ? "Verwerkt" : batch.status === "cancelled" ? "Geannuleerd" : "Ter beoordeling"}</small></div>{batch.status === "reviewing" && <button className="button secondary small" onClick={() => void loadBatch(batch.id)}>Verder beoordelen</button>}</li>)}</ul> : <p className="no-candidates">Er zijn nog geen jaarimports verwerkt.</p>}</div>}
    {activeBatch && <div className="import-review">
      <div className="import-review-heading"><div><h3>{activeBatchData?.filename ?? "Leerlingenimport"}</h3><small>{openCount === 0 ? "Alle regels zijn beoordeeld" : `${openCount} regels wachten op beoordeling`}{activeBatchData?.complete_roster ? " · volledige lijst bevestigd" : " · alleen wijzigingen uit bestand"}</small></div><div><button className="button secondary small" disabled={busy || openCount > 0} onClick={() => void apply()}>Import toepassen</button><button className="button secondary small" disabled={busy} onClick={() => void cancelBatch()}>Annuleren</button></div></div>
      <div className="import-filter"><button className={filter === "open" ? "active" : ""} onClick={() => setFilter("open")}>Open ({openCount})</button><button className={filter === "resolved" ? "active" : ""} onClick={() => setFilter("resolved")}>Beoordeeld ({activeRows.length - openCount})</button><button className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>Alles ({activeRows.length})</button></div>
      <ul className="import-review-list">{filteredRows.map((row) => {
        const child = row.child_id ? children.find((item) => item.id === row.child_id) : null;
        const changes = child ? different(row, child, streets) : [];
        const resolved = row.review_status === "resolved";
        const isMissing = row.review_status === "missing_from_file";
        return <li key={row.id} className={resolved ? "resolved" : ""}>
          <div className="import-row-main"><div><b>{row.first_name} {row.last_name}</b><small>{isMissing ? "Ontbreekt in bestand" : `Excel-rij ${row.source_row} · geboren ${displayDate(row.birth_date ?? "")}`}{child && !isMissing ? ` · bestaande databasevermelding` : ""}</small></div><span className={resolved ? "import-status done" : "import-status"}>{resolved ? `Beoordeeld: ${row.admin_decision}` : isMissing ? "Controle nodig" : child ? `${changes.length} verschil(len)` : "Nieuw / mogelijke dubbeling"}</span></div>
          {changes.length > 0 && <div className="import-changes">{changes.map(([field]) => <div key={field}><span>{labels[field]}</span><small>{field === "street" ? (child?.streets?.name ?? "Geen straat") : String(child?.[field as keyof Child] ?? "—")} <b>→</b> {field === "congregation_member" ? (row.congregation_member === false ? "Nee" : "Ja") : String(row[field] ?? "—")}</small></div>)}</div>}
          {row.street_address && !isMissing && <small className="import-address">{row.street_address} · {row.postal_code} {row.city}</small>}
          {!resolved && <div className="import-row-actions">
            {isMissing ? <><button className="button secondary small" onClick={() => void review(row, "deactivate")}>Inactief maken</button><button className="button secondary small" onClick={() => void review(row, "keep_active")}>Actief houden</button></>
              : child ? <><button className="button primary small" onClick={() => void review(row, "update")}>Gegevens bijwerken</button><button className="button secondary small" onClick={() => void review(row, "keep")}>Databasegegevens behouden</button><button className="button secondary small" onClick={() => void review(row, "skip")}>Overslaan</button></>
              : <><button className="button primary small" disabled={!row.street_address || !row.postal_code || !row.city} onClick={() => void review(row, "add")}>Als nieuw kind toevoegen</button><button className="button secondary small" onClick={() => void review(row, "skip")}>Overslaan</button>{row.potential && <button className="button secondary small" onClick={() => void review(row, "keep", row.potential!)}>Koppel aan {row.potential.first_name} {row.potential.last_name}</button>}</>}
          </div>}
        </li>;
      })}</ul>
    </div>}
  </section>;
}
