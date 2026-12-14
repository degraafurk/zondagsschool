"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Download, Pencil } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import ChildRequestsManager from "./child-requests-manager";
import ChildImportManager from "./child-import-manager";

type ChildRecord = {
  id: string;
  first_name: string;
  last_name: string;
  street_address: string;
  postal_code: string;
  city: string;
  birth_date: string;
  phone_number: string | null;
  street_id: string | null;
  congregation_member: boolean;
  source_note: string | null;
  is_active: boolean;
  streets: { name: string; school_id: string | null } | null;
};

type StreetOption = { id: string; name: string };
type SeasonOption = { id: string; name: string };
type MissingStreet = { name: string; childIds: string[] };
type ChildForm = Omit<ChildRecord, "id" | "streets" | "phone_number" | "street_id" | "source_note"> & {
  phone_number: string;
  street_id: string;
  source_note: string;
};

const pageSize = 500;

function formatDate(date: string) {
  const [year, month, day] = date.split("-");
  return `${day}-${month}-${year}`;
}

function streetNameFromAddress(address: string) {
  // Child addresses are stored as "Street name 12a". Remove only a trailing
  // house number so street names containing numbers remain intact.
  return address.trim().replace(/[\s,]+\d+[a-zA-Z]?(?:[-/]\d+[a-zA-Z]?)?\s*$/, "").trim();
}

export default function ChildrenManager({ profileId }: { profileId: string }) {
  const supabase = useMemo(() => createClient(), []);
  const [children, setChildren] = useState<ChildRecord[]>([]);
  const [streets, setStreets] = useState<StreetOption[]>([]);
  const [activeSeason, setActiveSeason] = useState<SeasonOption | null>(null);
  const [enrolledChildIds, setEnrolledChildIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [editingChildId, setEditingChildId] = useState<string | null>(null);
  const [isCreatingChild, setIsCreatingChild] = useState(false);
  const [form, setForm] = useState<ChildForm | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const filteredChildren = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("nl-NL");
    if (!query) return children;
    return children.filter((child) => [child.first_name, child.last_name, child.street_address, child.postal_code, child.city, child.phone_number ?? "", child.source_note ?? ""].join(" ").toLocaleLowerCase("nl-NL").includes(query));
  }, [children, search]);
  const notEnrolledCount = useMemo(
    () => children.filter((child) => child.is_active && !enrolledChildIds.has(child.id)).length,
    [children, enrolledChildIds],
  );

  const missingStreets = useMemo(() => {
    const knownNames = new Set(streets.map((street) => street.name.trim().toLocaleLowerCase("nl-NL")));
    const byName = new Map<string, MissingStreet>();
    for (const child of children) {
      if (child.street_id) continue;
      const name = streetNameFromAddress(child.street_address);
      const key = name.toLocaleLowerCase("nl-NL");
      if (!name || knownNames.has(key)) continue;
      const item = byName.get(key) ?? { name, childIds: [] };
      item.childIds.push(child.id);
      byName.set(key, item);
    }
    return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name, "nl-NL"));
  }, [children, streets]);

  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    const allChildren: ChildRecord[] = [];
    for (let start = 0; ; start += pageSize) {
      const { data, error: childError } = await supabase
        .from("children")
        .select("id,first_name,last_name,street_address,postal_code,city,birth_date,phone_number,street_id,congregation_member,source_note,is_active,streets(name,school_id)")
        .order("last_name")
        .order("first_name")
        .order("id")
        .range(start, start + pageSize - 1);
      if (childError) { setError(childError.message); setLoading(false); return; }
      allChildren.push(...((data ?? []) as unknown as ChildRecord[]));
      if (!data || data.length < pageSize) break;
    }
    const { data: streetRows, error: streetError } = await supabase.from("streets").select("id,name").order("name");
    if (streetError) { setError(streetError.message); setLoading(false); return; }
    const { data: season, error: seasonError } = await supabase.from("seasons").select("id,name").eq("is_active", true).maybeSingle();
    if (seasonError) { setError(seasonError.message); setLoading(false); return; }
    const seasonEnrollments = new Set<string>();
    if (season) {
      for (let start = 0; ; start += pageSize) {
        const { data: enrollmentRows, error: enrollmentError } = await supabase
          .from("enrollments").select("child_id").eq("season_id", season.id).range(start, start + pageSize - 1);
        if (enrollmentError) { setError(enrollmentError.message); setLoading(false); return; }
        for (const enrollment of enrollmentRows ?? []) seasonEnrollments.add(enrollment.child_id);
        if (!enrollmentRows || enrollmentRows.length < pageSize) break;
      }
    }
    setChildren(allChildren);
    setStreets((streetRows ?? []) as StreetOption[]);
    setActiveSeason(season as SeasonOption | null);
    setEnrolledChildIds(seasonEnrollments);
    setLoading(false);
  }, [supabase]);

  useEffect(() => { void reload(); }, [reload]);

  function editChild(child: ChildRecord) {
    setEditingChildId(child.id);
    setIsCreatingChild(false);
    setForm({
      first_name: child.first_name,
      last_name: child.last_name,
      street_address: child.street_address,
      postal_code: child.postal_code,
      city: child.city,
      birth_date: child.birth_date,
      phone_number: child.phone_number ?? "",
      street_id: child.street_id ?? "",
      congregation_member: child.congregation_member,
      source_note: child.source_note ?? "",
      is_active: child.is_active,
    });
    setError("");
    setNotice("");
  }

  function closeEditor() {
    setEditingChildId(null);
    setIsCreatingChild(false);
    setForm(null);
  }

  function startAddingChild() {
    setEditingChildId(null);
    setIsCreatingChild(true);
    setForm({ first_name: "", last_name: "", street_address: "", postal_code: "", city: "", birth_date: "", phone_number: "", street_id: "", congregation_member: true, source_note: "", is_active: true });
    setError("");
    setNotice("");
  }

  async function saveChild(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if ((!editingChildId && !isCreatingChild) || !form) return;
    if (!form.congregation_member && !form.source_note.trim()) { setError("Vul de naam in van de andere gemeente."); return; }
    setBusy(true);
    setError("");
    setNotice("");
    const values = {
      first_name: form.first_name.trim(),
      last_name: form.last_name.trim(),
      street_address: form.street_address.trim(),
      postal_code: form.postal_code.trim(),
      city: form.city.trim(),
      birth_date: form.birth_date,
      phone_number: form.phone_number.trim() || null,
      street_id: form.street_id || null,
      congregation_member: form.congregation_member,
      source_note: form.congregation_member ? null : form.source_note.trim(),
      is_active: form.is_active,
    };
    const result = isCreatingChild
      ? await supabase.from("children").insert({ ...values, created_by: profileId }).select("id").single()
      : await supabase.from("children").update(values).eq("id", editingChildId!).select("id").maybeSingle();
    if (result.error) setError(result.error.message);
    else if (!result.data) setError("De gegevens zijn niet gewijzigd. Vernieuw de lijst en probeer het opnieuw.");
    else {
      setNotice(isCreatingChild ? "Het kind is aan de kinderlijst toegevoegd." : "De kindgegevens zijn opgeslagen.");
      closeEditor();
      await reload();
    }
    setBusy(false);
  }

  async function addMissingStreets() {
    if (!missingStreets.length) return;
    setBusy(true);
    setError("");
    setNotice("");
    const { data: inserted, error: insertError } = await supabase
      .from("streets")
      .insert(missingStreets.map(({ name }) => ({ name, school_id: null })))
      .select("id,name");
    if (insertError) {
      setError(`Adressen konden niet aan de lijst worden toegevoegd: ${insertError.message}`);
      setBusy(false);
      return;
    }
    const created = (inserted ?? []) as StreetOption[];
    const updatedCounts = await Promise.all(created.map(async (street) => {
      const item = missingStreets.find((candidate) => candidate.name.toLocaleLowerCase("nl-NL") === street.name.toLocaleLowerCase("nl-NL"));
      if (!item) return { count: 0, error: null as string | null };
      const { data, error: updateError } = await supabase.from("children").update({ street_id: street.id }).in("id", item.childIds).select("id");
      return { count: data?.length ?? 0, error: updateError?.message ?? null };
    }));
    const linkedCount = updatedCounts.reduce((total, item) => total + item.count, 0);
    const updateFailure = updatedCounts.find((item) => item.error);
    if (updateFailure) setError(`De straten zijn toegevoegd, maar sommige kinderen konden niet automatisch gekoppeld worden: ${updateFailure.error}`);
    else setNotice(`${created.length} ${created.length === 1 ? "straat" : "straten"} toegevoegd en ${linkedCount} kinderen gekoppeld. Wijs deze straten daarna toe aan een school bij Organisatie.`);
    await reload();
    setBusy(false);
  }

  async function exportNotEnrolledChildren() {
    if (!activeSeason) { setError("Er is geen actief seizoen ingesteld."); return; }
    const notEnrolled = children
      .filter((child) => child.is_active && !enrolledChildIds.has(child.id))
      .sort((a, b) => a.last_name.localeCompare(b.last_name, "nl-NL") || a.first_name.localeCompare(b.first_name, "nl-NL"));
    const XLSX = await import("xlsx");
    const sheet = XLSX.utils.aoa_to_sheet([
      ["Voornaam", "Achternaam", "Adres", "Postcode", "Woonplaats"],
      ...notEnrolled.map((child) => [child.first_name, child.last_name, child.street_address, child.postal_code, child.city]),
    ]);
    sheet["!cols"] = [{ wch: 20 }, { wch: 24 }, { wch: 34 }, { wch: 12 }, { wch: 22 }];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, "Niet ingedeeld");
    const safeSeason = activeSeason.name.replace(/[^a-z0-9-]+/gi, "-").replace(/^-|-$/g, "");
    XLSX.writeFile(workbook, `kinderen-niet-ingedeeld-${safeSeason || "actief-seizoen"}.xlsx`);
    setNotice(`Excelbestand gemaakt met ${notEnrolled.length} actieve kinderen die niet in een klas zijn ingedeeld voor seizoen ${activeSeason.name}.`);
    setError("");
  }

  return <>
    <ChildRequestsManager profileId={profileId} children={children} childrenLoading={loading} onUpdated={reload}/>
    <ChildImportManager profileId={profileId} children={children} streets={streets} onUpdated={reload}/>
    <section className="panel admin-panel child-directory-panel">
      <div className="panel-heading"><div><div className="panel-kicker">KINDDATABASE · {children.length} KINDEREN</div><h2>Kinderen beheren</h2></div><div className="child-directory-actions"><button className="button secondary" disabled={loading || !activeSeason} title={activeSeason ? `Actieve kinderen zonder klas in seizoen ${activeSeason.name}` : "Er is geen actief seizoen"} onClick={() => void exportNotEnrolledChildren()}><Download size={14}/> Excel niet ingedeeld · {notEnrolledCount}</button><button className="button primary" onClick={startAddingChild}>+ Kind toevoegen</button></div></div>
      <p className="admin-help">Zoek kinderen op naam of adres. Pas persoonsgegevens, herkomst en de actieve status aan.</p>
      {notice && <div className="connected-notice success">{notice}</div>}
      {error && !editingChildId && <div className="connected-notice error" role="alert">{error}</div>}
      {missingStreets.length > 0 && <div className="missing-streets-box"><div><b>{missingStreets.length} adressen ontbreken in de straatlijst</b><p>Voeg de gevonden straatnamen toe. Kinderen worden meteen aan de nieuwe straat gekoppeld; daarna kun je per straat een school kiezen bij Organisatie.</p><details><summary>Ontbrekende straten bekijken</summary><ul>{missingStreets.map((street) => <li key={street.name}>{street.name} · {street.childIds.length} {street.childIds.length === 1 ? "kind" : "kinderen"}</li>)}</ul></details></div><button className="button primary" disabled={busy} onClick={() => void addMissingStreets()}><Pencil size={14}/> {busy ? "Toevoegen…" : "Straten toevoegen"}</button></div>}
      <div className="child-directory-toolbar"><label>Zoeken<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Naam, straat, postcode of woonplaats"/></label><span>{filteredChildren.length} van {children.length}</span></div>
      {loading ? <p className="no-candidates">Kinderen laden…</p> : filteredChildren.length ? <ul className="admin-list child-directory-list">{filteredChildren.map((child) => <li key={child.id}><div><b>{child.first_name} {child.last_name}</b><small>{child.street_address}{child.streets?.name ? ` · ${child.streets.name}` : ""} · {child.postal_code} {child.city}</small><small>Geboren {formatDate(child.birth_date)} · {child.phone_number || "Geen telefoonnummer"} · {child.congregation_member ? "Lid van GKU-PKN" : `Andere gemeente: ${child.source_note ?? "niet vermeld"}`} · {child.is_active ? "Actief" : "Inactief"}</small></div><button className="text-button" disabled={busy} onClick={() => editChild(child)} aria-label={`Wijzig gegevens van ${child.first_name} ${child.last_name}`}><Pencil size={13}/> Wijzigen</button></li>)}</ul> : <p className="no-candidates">Geen kinderen gevonden.</p>}
    </section>
    {(editingChildId || isCreatingChild) && form && <div className="modal-backdrop"><section className="modal child-edit-modal" role="dialog" aria-modal="true" aria-labelledby="child-edit-title"><div className="modal-head"><div><div className="panel-kicker">KINDGEGEVENS</div><h2 id="child-edit-title">{isCreatingChild ? "Nieuw kind toevoegen" : `${form.first_name} ${form.last_name} wijzigen`}</h2></div><button type="button" className="button secondary small" onClick={closeEditor} disabled={busy}>Sluiten</button></div>{error && <div className="connected-notice error" role="alert">{error}</div>}<form className="admin-form" onSubmit={(event) => void saveChild(event)}><div className="form-row"><label>Voornaam<input autoComplete="given-name" value={form.first_name} onChange={(event) => setForm({ ...form, first_name: event.target.value })} required/></label><label>Achternaam<input autoComplete="family-name" value={form.last_name} onChange={(event) => setForm({ ...form, last_name: event.target.value })} required/></label></div><label>Adres (straat en huisnummer)<input autoComplete="street-address" value={form.street_address} onChange={(event) => setForm({ ...form, street_address: event.target.value })} required/></label><div className="form-row"><label>Postcode<input autoComplete="postal-code" value={form.postal_code} onChange={(event) => setForm({ ...form, postal_code: event.target.value })} required/></label><label>Woonplaats<input autoComplete="address-level2" value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} required/></label></div><label>Straat voor schoolindeling<select value={form.street_id} onChange={(event) => setForm({ ...form, street_id: event.target.value })}><option value="">Geen straat gekoppeld</option>{streets.map((street) => <option key={street.id} value={street.id}>{street.name}</option>)}</select></label><div className="form-row"><label>Geboortedatum<input type="date" value={form.birth_date} onChange={(event) => setForm({ ...form, birth_date: event.target.value })} required/></label><label>Telefoonnummer (optioneel)<input type="tel" autoComplete="tel" value={form.phone_number} onChange={(event) => setForm({ ...form, phone_number: event.target.value })}/></label></div><div className="form-row"><label>Lid van GKU-PKN<select value={String(form.congregation_member)} onChange={(event) => setForm({ ...form, congregation_member: event.target.value === "true" })}><option value="true">Ja</option><option value="false">Nee</option></select></label><label>Status<select value={String(form.is_active)} onChange={(event) => setForm({ ...form, is_active: event.target.value === "true" })}><option value="true">Actief</option><option value="false">Inactief</option></select></label></div>{!form.congregation_member && <label>Andere gemeente<input value={form.source_note} onChange={(event) => setForm({ ...form, source_note: event.target.value })} required/></label>}<div className="modal-actions"><button type="button" className="button secondary" disabled={busy} onClick={closeEditor}>Annuleren</button><button className="button primary" disabled={busy}>{busy ? "Opslaan…" : isCreatingChild ? "Kind toevoegen" : "Wijzigingen opslaan"}</button></div></form></section></div>}
  </>;
}
