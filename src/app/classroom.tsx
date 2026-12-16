"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Check, LogOut, Plus, Search, Settings2, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import AdminWorkspace from "./admin-workspace";
import TeacherPrograms from "./teacher-programs";

export type ClassInfo = { id: string; display_name: string; grade: number; school_id: string; schools: { name: string } | null };
export type Season = { id: string; name: string; start_date: string; end_date: string };
type Candidate = { child_id: string; first_name: string; last_name: string; birth_date: string; expected_school_name: string | null; recommended_grade: number | null };
type RosterRow = { id: string; child_id: string; actual_grade: number; recommended_grade: number; children: { first_name: string; last_name: string; birth_date: string } | null };
type Sunday = { id: string; sunday_date: string; sunday_type: string; title: string | null };
type AttendanceRow = { enrollment_id: string; status: "present" | "absent" };
export type Profile = { id: string; full_name: string; email: string; role: "admin" | "teacher" };
type Street = { id: string; name: string; school_id: string | null; schools: { name: string } | null };

export default function ClassroomWorkspace({ classes, season, profile }: { classes: ClassInfo[]; season: Season | null; profile: Profile }) {
  const supabase = useMemo(() => createClient(), []);
  const [classId, setClassId] = useState(classes[0]?.id ?? "");
  const activeClass = classes.find((item) => item.id === classId) ?? classes[0];
  const [roster, setRoster] = useState<RosterRow[]>([]);
  const [sundays, setSundays] = useState<Sunday[]>([]);
  const [attendance, setAttendance] = useState<Record<string, "present" | "absent">>({});
  const [selectedSunday, setSelectedSunday] = useState("");
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<Candidate[]>([]);
  const [expected, setExpected] = useState<Candidate[]>([]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Candidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [newChildOpen, setNewChildOpen] = useState(false);
  const [newChild, setNewChild] = useState({ first_name: "", last_name: "", street_address: "", postal_code: "", city: "", birth_date: "", phone_number: "", street_id: "", congregation_member: true, source_note: "" });
  const [childRequestOpen, setChildRequestOpen] = useState(false);
  const [childRequest, setChildRequest] = useState({ first_name: "", last_name: "", street_address: "", postal_code: "", city: "", birth_date: "", phone_number: "", street_id: "", congregation_member: true, source_note: "", note: "" });
  const [streets, setStreets] = useState<Street[]>([]);
  const [adminOpen, setAdminOpen] = useState(false);
  const [showPrograms, setShowPrograms] = useState(false);

  async function loadRoster() {
    if (!season || !activeClass) return;
    const [{ data: enrollments, error: enrollError }, { data: dates, error: sundayError }] = await Promise.all([
      supabase.from("enrollments").select("id, child_id, actual_grade, recommended_grade").eq("season_id", season.id).eq("class_id", activeClass.id).order("created_at"),
      supabase.from("season_sundays").select("id,sunday_date,sunday_type,title").eq("season_id", season.id).eq("sunday_type", "sunday_school").order("sunday_date"),
    ]);
    if (enrollError || sundayError) { setError(enrollError?.message ?? sundayError?.message ?? "Gegevens laden is niet gelukt."); return; }
    const enrollmentRows = enrollments ?? [];
    const { data: children, error: childrenError } = enrollmentRows.length
      ? await supabase.from("children").select("id,first_name,last_name,birth_date").in("id", enrollmentRows.map((row) => row.child_id))
      : { data: [], error: null };
    if (childrenError) { setError(`De namen van de kinderen konden niet worden geladen: ${childrenError.message}`); return; }
    const childrenById = new Map((children ?? []).map((child) => [child.id, child]));
    const typedRoster = enrollmentRows.map((row) => ({ ...row, children: childrenById.get(row.child_id) ?? null })) as RosterRow[];
    if (typedRoster.some((row) => !row.children)) {
      setError("Een of meer kindnamen konden niet worden geladen. Vernieuw de pagina; blijft dit gebeuren, dan gebruikt de app nog een oudere versie.");
    } else setError("");
    const typedSundays = (dates ?? []) as Sunday[];
    setRoster(typedRoster);
    setSundays(typedSundays);
    const today = localDateString();
    const currentSunday = typedSundays.find((item) => item.sunday_date >= today) ?? typedSundays[0];
    setSelectedSunday(currentSunday?.id ?? "");
    if (typedRoster.length && typedSundays.length) {
      const { data: marks, error: attendanceError } = await supabase.from("attendance").select("enrollment_id,status,sunday_id").eq("sunday_id", currentSunday?.id ?? "");
      if (attendanceError) setError(attendanceError.message);
      else setAttendance(Object.fromEntries(((marks ?? []) as (AttendanceRow & { sunday_id: string })[]).map((row) => [row.enrollment_id, row.status])));
    } else setAttendance({});
  }

  useEffect(() => { void loadRoster(); /* load when the teacher changes class or season */ }, [classId, season?.id]);

  useEffect(() => {
    void supabase.from("streets").select("id,name,school_id,schools(name)").order("name").then(({ data }) => setStreets((data ?? []) as unknown as Street[]));
  }, [supabase]);

  useEffect(() => {
    if (!editing || !season || !activeClass || query.trim().length < 2) { setResults([]); setSearching(false); setSearchFailed(false); return; }
    let cancelled = false;
    setResults([]);
    setSearching(true);
    setSearchFailed(false);
    const timer = setTimeout(async () => {
      const { data, error: searchError } = await supabase.rpc("search_children_for_enrollment", { p_class_id: activeClass.id, p_season_id: season.id, p_mode: "search", p_query: query.trim(), p_limit: 50 });
      if (cancelled) return;
      if (searchError) { setError(searchError.message); setSearchFailed(true); }
      else setResults((data ?? []) as Candidate[]);
      setSearching(false);
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, editing, activeClass?.id, season?.id, supabase]);

  async function startEditing() {
    if (!season || !activeClass) return;
    setError(""); setNotice(""); setBusy(true);
    const { data: expectedRows, error: expectedError } = await supabase.rpc("search_children_for_enrollment", { p_class_id: activeClass.id, p_season_id: season.id, p_mode: "expected", p_limit: 100 });
    if (expectedError) setError(expectedError.message);
    else {
      const all = (expectedRows ?? []) as Candidate[];
      const existing = roster.flatMap((row) => row.children ? [{ child_id: row.child_id, first_name: row.children.first_name, last_name: row.children.last_name, birth_date: row.children.birth_date, expected_school_name: activeClass.schools?.name ?? null, recommended_grade: row.recommended_grade }] : []);
      const candidates = Array.from(new Map([...all, ...existing].map((item) => [item.child_id, item])).values());
      setExpected(candidates);
      setSelected(existing);
      setEditing(true);
    }
    setBusy(false);
  }

  function toggleCandidate(candidate: Candidate) {
    setSelected((current) => current.some((item) => item.child_id === candidate.child_id) ? current.filter((item) => item.child_id !== candidate.child_id) : [...current, candidate]);
  }

  async function saveClass() {
    if (!season || !activeClass) return;
    setError(""); setBusy(true);
    const selectedIds = new Set(selected.map((item) => item.child_id));
    const existingByChild = new Map(roster.map((row) => [row.child_id, row]));
    const toRemove = roster.filter((row) => !selectedIds.has(row.child_id));
    const toAdd = selected.filter((child) => !existingByChild.has(child.child_id));
    const invalid = toAdd.find((child) => child.recommended_grade === null || child.recommended_grade < 3 || child.recommended_grade > 8);
    if (invalid) { setError(`${invalid.first_name} ${invalid.last_name} valt buiten groep 3 t/m 8 en kan niet automatisch worden ingedeeld.`); setBusy(false); return; }
    if (toAdd.length) {
      const rows = toAdd.map((child) => ({ season_id: season.id, child_id: child.child_id, class_id: activeClass.id, school_id: activeClass.school_id, recommended_grade: child.recommended_grade!, actual_grade: activeClass.grade, school_overridden: Boolean(child.expected_school_name && child.expected_school_name !== activeClass.schools?.name), grade_overridden: child.recommended_grade !== activeClass.grade, added_by: profile.id }));
      const { error: insertError } = await supabase.from("enrollments").insert(rows);
      if (insertError) { setError(insertError.message); setBusy(false); await loadRoster(); return; }
    }
    if (toRemove.length) {
      const { error: deleteError } = await supabase.from("enrollments").delete().in("id", toRemove.map((item) => item.id));
      if (deleteError) { setError(`Nieuwe kinderen zijn opgeslagen, maar de oude selectie kon niet volledig worden verwijderd: ${deleteError.message}`); setBusy(false); await loadRoster(); return; }
    }
    await loadRoster(); setEditing(false); setQuery(""); setNotice("De klasindeling is opgeslagen."); setBusy(false);
  }

  async function updateAttendance(enrollmentId: string, status: "present" | "absent") {
    if (!selectedSunday) return;
    setError("");
    const { error: saveError } = await supabase.from("attendance").upsert({ sunday_id: selectedSunday, enrollment_id: enrollmentId, status, recorded_by: profile.id }, { onConflict: "sunday_id,enrollment_id" });
    if (saveError) setError(saveError.message);
    else setAttendance((current) => ({ ...current, [enrollmentId]: status }));
  }

  function startChildRequest() {
    const nameParts = query.trim().split(/\s+/).filter(Boolean);
    setChildRequest({
      first_name: nameParts.shift() ?? "",
      last_name: nameParts.join(" "),
      street_address: "",
      postal_code: "",
      city: "",
      birth_date: "",
      phone_number: "",
      street_id: "",
      congregation_member: true,
      source_note: "",
      note: "",
    });
    setError("");
    setChildRequestOpen(true);
  }

  async function submitChildRequest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (profile.role !== "teacher" || !season || !activeClass) return;
    if (!childRequest.congregation_member && !childRequest.source_note.trim()) {
      setError("Vul de naam in van de andere gemeente.");
      return;
    }
    setBusy(true);
    setError("");
    const { error: requestError } = await supabase.from("child_requests").insert({
      requested_by: profile.id,
      class_id: activeClass.id,
      season_id: season.id,
      first_name: childRequest.first_name.trim(),
      last_name: childRequest.last_name.trim(),
      street_address: childRequest.street_address.trim(),
      postal_code: childRequest.postal_code.trim(),
      city: childRequest.city.trim(),
      birth_date: childRequest.birth_date,
      phone_number: childRequest.phone_number.trim() || null,
      street_id: childRequest.street_id || null,
      congregation_member: childRequest.congregation_member,
      source_note: childRequest.congregation_member ? null : childRequest.source_note.trim(),
      note: childRequest.note.trim() || null,
    });
    if (requestError) setError(`Aanvraag verzenden is niet gelukt: ${requestError.message}`);
    else {
      setChildRequestOpen(false);
      setQuery("");
      setNotice("De aanvraag is naar de beheerder verstuurd. Zodra het kind is toegevoegd, kun je het hier zoeken en aan je klas toevoegen.");
    }
    setBusy(false);
  }

  async function addChild(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (profile.role !== "admin") { setError("Alleen de beheerder kan nieuwe kinderen aan de kinderlijst toevoegen."); return; }
    if (!season || !activeClass) return;
    if (!newChild.congregation_member && !newChild.source_note.trim()) { setError("Vul in uit welke gemeente het kind komt."); return; }
    const cutoff = new Date(`${season.start_date.slice(0, 4)}-10-01T00:00:00`); cutoff.setDate(cutoff.getDate() - 1);
    const birth = new Date(`${newChild.birth_date}T00:00:00`);
    let age = cutoff.getFullYear() - birth.getFullYear();
    if (cutoff.getMonth() < birth.getMonth() || (cutoff.getMonth() === birth.getMonth() && cutoff.getDate() < birth.getDate())) age -= 1;
    const recommendedGrade = age - 3;
    if (recommendedGrade < 3 || recommendedGrade > 8) { setError("Alleen kinderen die op 30 september 6 t/m 11 jaar zijn, kunnen in groep 3 t/m 8 worden ingedeeld."); return; }
    setBusy(true); setError("");
    const chosenStreet = streets.find((street) => street.id === newChild.street_id);
    const { data: child, error: childError } = await supabase.from("children").insert({ first_name: newChild.first_name.trim(), last_name: newChild.last_name.trim(), street_address: newChild.street_address.trim(), postal_code: newChild.postal_code.trim(), city: newChild.city.trim(), birth_date: newChild.birth_date, phone_number: newChild.phone_number.trim() || null, street_id: newChild.street_id || null, congregation_member: newChild.congregation_member, source_note: newChild.congregation_member ? null : newChild.source_note.trim(), created_by: profile.id }).select("id").single();
    if (childError || !child) { setError(childError?.message ?? "Kind opslaan is niet gelukt."); setBusy(false); return; }
    const { error: enrollmentError } = await supabase.from("enrollments").insert({ season_id: season.id, child_id: child.id, class_id: activeClass.id, school_id: activeClass.school_id, recommended_grade: recommendedGrade, actual_grade: activeClass.grade, school_overridden: Boolean(chosenStreet && chosenStreet.school_id !== activeClass.school_id), grade_overridden: recommendedGrade !== activeClass.grade, added_by: profile.id });
    if (enrollmentError) { setError(`Kind is opgeslagen, maar de klasinschrijving is niet gelukt: ${enrollmentError.message}`); setBusy(false); await loadRoster(); return; }
    if (editing) setSelected((current) => [...current, { child_id: child.id, first_name: newChild.first_name.trim(), last_name: newChild.last_name.trim(), birth_date: newChild.birth_date, expected_school_name: chosenStreet?.schools?.name ?? activeClass.schools?.name ?? null, recommended_grade: recommendedGrade }]);
    setNewChildOpen(false); setNewChild({ first_name: "", last_name: "", street_address: "", postal_code: "", city: "", birth_date: "", phone_number: "", street_id: "", congregation_member: true, source_note: "" });
    await loadRoster(); setNotice("Het kind is toegevoegd aan deze klas."); setBusy(false);
  }

  async function signOut() { await supabase.auth.signOut(); window.location.assign("/login"); }
  const sunday = sundays.find((item) => item.id === selectedSunday);
  const attendanceCount = Object.values(attendance).filter((value) => value === "present").length;
  const nameOf = (row: RosterRow) => row.children ? `${row.children.first_name} ${row.children.last_name}` : "Naam niet beschikbaar";

  if (adminOpen && profile.role === "admin") return <AdminWorkspace profile={profile} onBack={() => setAdminOpen(false)} onSignOut={signOut}/>;
  if (!season) return <SetupMessage title="Nog geen actief seizoen" detail="De beheerder moet eerst een actief seizoen en de bijbehorende zondagen instellen." onSignOut={signOut} onAdmin={profile.role === "admin" ? () => setAdminOpen(true) : undefined}/>;
  if (!classes.length) return <SetupMessage title="Er is nog geen klas toegewezen" detail="Vraag de beheerder om je account te activeren en je aan een klas toe te wijzen." onSignOut={signOut} onAdmin={profile.role === "admin" ? () => setAdminOpen(true) : undefined}/>;

  return <main className="app-shell connected-shell">
    <aside className="sidebar connected-sidebar"><div className="brand"><img className="brand-logo" src="/gku-pkn-logo.png" alt="Logo GKU-PKN"/><div><strong>zondagsschool</strong><small>GKU-PKN · BEHEERPORTAAL</small></div></div><div className="church-switch"><div className="church-avatar">GK</div><div><b>GKU-PKN</b><span>Zondagsschool</span></div></div><div className="connected-nav-label">MIJN ZONDAGSSCHOOL</div><button className={`connected-nav ${!showPrograms ? "active" : ""}`} onClick={() => setShowPrograms(false)}><Users size={17}/> Mijn klas</button><button className={`connected-nav ${showPrograms ? "active" : ""}`} onClick={() => setShowPrograms(true)}><CalendarDays size={17}/> Kalender & informatie</button>{profile.role === "admin" && <button className="connected-nav" onClick={() => setAdminOpen(true)}><Settings2 size={17}/> Beheerinrichting</button>}<div className="sidebar-bottom"><div className="season-mini"><div className="season-mini-icon"><CalendarDays size={17}/></div><div><small>ACTIEF SEIZOEN</small><b>{season.name}</b></div><span className="live-dot"/></div><div className="profile-row"><div className="profile-avatar">{profile.full_name.split(/\s+/).map((part) => part[0]).slice(0,2).join("").toUpperCase()}</div><div><b>{profile.full_name}</b><small>{profile.role === "admin" ? "Beheerder" : "Leerkracht"}</small></div><button className="signout-button" onClick={signOut} title="Uitloggen" aria-label="Uitloggen"><LogOut size={16}/></button></div></div></aside>
    <nav className="connected-mobile-nav" aria-label="Hoofdnavigatie"><button className={!showPrograms ? "active" : ""} aria-current={!showPrograms ? "page" : undefined} onClick={() => setShowPrograms(false)}><Users size={19}/><span>Mijn klas</span></button><button className={showPrograms ? "active" : ""} aria-current={showPrograms ? "page" : undefined} onClick={() => setShowPrograms(true)}><CalendarDays size={19}/><span>Kalender</span></button>{profile.role === "admin" && <button onClick={() => setAdminOpen(true)}><Settings2 size={19}/><span>Beheer</span></button>}</nav>
    <section className="workspace"><header className="topbar"><div className="topbar-left"><span className="breadcrumb">GKU-PKN</span><span>›</span><b>Mijn klas</b></div><div className="topbar-right"><span className="season-badge"><span className="live-dot"/> {season.name}</span>{profile.role === "admin" && <button className="button secondary small" onClick={() => setAdminOpen(true)}>Beheer</button>}<button className="button secondary small" onClick={signOut}>Uitloggen</button></div></header>
         <div className="content-area"><div className="page-heading"><div><div className="eyebrow">ZONDAGSSCHOOL · {season.name.toUpperCase()}</div><h1>{showPrograms ? "Kalender & informatie" : "Mijn klas"}</h1><p>{showPrograms ? "Seizoensinformatie, taken en materiaal voor leerkrachten." : "Stel je klas samen en registreer de aanwezigheid per zondag."}</p></div>{!showPrograms && (profile.role === "admin" || profile.role === "teacher") && <div className="heading-actions">{profile.role === "admin" ? <button className="button primary" onClick={() => setNewChildOpen(true)}><Plus size={16}/> Kind toevoegen</button> : <button className="button secondary" onClick={startChildRequest}><Plus size={16}/> Kind aanvragen</button>}</div>}</div>
        {notice && <div className="connected-notice success"><Check size={16}/>{notice}</div>}{error && <div className="connected-notice error" role="alert">{error}</div>}
        {!showPrograms && <>
         <section className={`classroom-toolbar${editing ? " is-editing" : ""}`} aria-label="Klas beheren">
           <div className="panel classroom-control-card">{profile.role === "admin" || classes.length > 1 ? <div className="classroom-select"><label htmlFor="assigned-class">{profile.role === "admin" ? "Klas beheren" : "Mijn klas"}</label><select id="assigned-class" value={activeClass?.id} onChange={(event) => { setClassId(event.target.value); setEditing(false); setNotice(""); setError(""); }}>{classes.map((item) => <option key={item.id} value={item.id}>{item.display_name} · {item.schools?.name ?? "School"}</option>)}</select></div> : <div className="classroom-select"><span>Mijn klas</span><b>{activeClass?.display_name} · {activeClass?.schools?.name ?? "School"}</b></div>}</div>
           <div className="panel classroom-control-card classroom-action-card"><div className="classroom-toolbar-actions">{!editing ? <button className="button secondary" disabled={busy} onClick={() => void startEditing()}>{roster.length ? "Klas aanpassen" : "Klas samenstellen"}</button> : <><button className="button secondary" onClick={() => setEditing(false)}>Annuleren</button><button className="button primary" disabled={busy} onClick={() => void saveClass()}><Check size={16}/>{busy ? "Opslaan…" : "Selectie bevestigen"}</button></>}</div></div>
         </section>
        {editing ? <section className="panel class-builder"><div className="panel-heading"><div><div className="panel-kicker">{season.name.toUpperCase()} · GROEP {activeClass.grade}</div><h2>Stel de klas samen</h2><p className="builder-intro">De basislijst bevat kinderen van deze school die op 30 september de verwachte leeftijd voor deze groep hebben.</p></div><span className="selection-count">{selected.length} geselecteerd</span></div>
          <div className="candidate-section"><div className="candidate-heading"><div><h3>Verwacht in {activeClass.display_name}</h3><p>{expected.length} kinderen op basis van leeftijd en school</p></div><button className="text-button" onClick={() => setSelected((current) => Array.from(new Map([...current, ...expected].map((item) => [item.child_id, item])).values()))}>Selecteer basislijst</button></div>
            {expected.length ? <div className="candidate-list">{expected.map((child) => <CandidateRow key={child.child_id} candidate={child} selected={selected.some((item) => item.child_id === child.child_id)} onToggle={() => toggleCandidate(child)}/>)}</div> : <p className="no-candidates">Geen kinderen in de basislijst. Zoek hieronder handmatig een kind.</p>}
          </div><div className="candidate-section manual-search"><div className="candidate-heading"><div><h3>Ander kind zoeken</h3><p>Zoek op voor- of achternaam in de kinderlijst.</p>{profile.role === "teacher" && <p>Staat het kind niet in de lijst? Dien een aanvraag in bij de beheerder.</p>}</div></div><div className="search-box roster-search"><Search size={16}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Zoek op voor- of achternaam"/></div>{query.trim().length >= 2 && <div className="candidate-list search-results">{searching ? <p className="no-candidates">Kinderen zoeken…</p> : results.length ? results.map((child) => <CandidateRow key={child.child_id} candidate={child} selected={selected.some((item) => item.child_id === child.child_id)} onToggle={() => toggleCandidate(child)}/>) : searchFailed ? <p className="no-candidates">Kinderen zoeken is niet gelukt. Probeer het opnieuw.</p> : <div className="no-candidates">Geen kind gevonden in de database.{profile.role === "teacher" && <div className="modal-actions"><button type="button" className="button primary small" onClick={startChildRequest}><Plus size={14}/> Kind bij beheerder aanvragen</button></div>}</div>}</div>}</div>
          <div className="class-builder-footer"><span>Een kind kan per seizoen maar in één klas zijn ingedeeld.</span><button className="button primary" disabled={busy} onClick={() => void saveClass()}><Check size={16}/> Klas bevestigen ({selected.length})</button></div>
        </section> : <><div className="class-summary-grid"><div className="panel class-summary-card"><div className="class-summary-icon"><Users size={18}/></div><div><small>KLASOVERZICHT</small><h2>{activeClass.display_name} · {activeClass.schools?.name ?? "GKU-PKN"}</h2><span>{roster.length} kinderen in de klas</span></div></div><div className="panel class-summary-card"><div className="class-summary-icon attendance-summary-icon"><CalendarDays size={18}/></div><div><small>AANWEZIGHEID {sunday ? `· ${new Date(`${sunday.sunday_date}T12:00:00`).toLocaleDateString("nl-NL", { day: "numeric", month: "long" })}` : ""}</small><h2>{attendanceCount} van {roster.length} aanwezig</h2><span>{Object.keys(attendance).length} van {roster.length} registraties ingevuld</span></div></div></div>
          <section className="panel class-attendance-panel"><div className="panel-heading"><div><div className="panel-kicker">WEKELIJKSE REGISTRATIE</div><h2>Presentie bijhouden</h2></div><label className="sunday-picker"><CalendarDays size={14}/><select aria-label="Kies zondag" value={selectedSunday} onChange={async (event) => { setSelectedSunday(event.target.value); const { data } = await supabase.from("attendance").select("enrollment_id,status").eq("sunday_id", event.target.value); setAttendance(Object.fromEntries(((data ?? []) as AttendanceRow[]).map((row) => [row.enrollment_id, row.status]))); }}>{sundays.map((item) => <option key={item.id} value={item.id}>{new Date(`${item.sunday_date}T12:00:00`).toLocaleDateString("nl-NL", { weekday: "short", day: "numeric", month: "short" })}{item.title ? ` · ${item.title}` : ""}</option>)}</select></label></div>
            {!sundays.length && <div className="no-candidates">Er staan nog geen zondagen in dit seizoen. De beheerder moet eerst de seizoenskalender inrichten.</div>}{roster.length === 0 && <div className="no-candidates">Deze klas is nog leeg. Kies <b>Klas samenstellen</b> om de basislijst te bekijken.</div>}{roster.length > 0 && <div className="roster-list">{roster.map((row) => <div className="roster-row" key={row.id}><span className="candidate-avatar">{nameOf(row).split(/\s+/).map((part) => part[0]).slice(0,2).join("")}</span><span className="candidate-name"><b>{nameOf(row)}</b><small>Groep {row.actual_grade}</small></span><div className="attendance-actions"><button disabled={!selectedSunday} className={`attendance-choice present-choice ${attendance[row.id] === "present" ? "selected" : ""}`} onClick={() => void updateAttendance(row.id, "present")}><Check size={14}/> Aanwezig</button><button disabled={!selectedSunday} className={`attendance-choice absent-choice ${attendance[row.id] === "absent" ? "selected" : ""}`} onClick={() => void updateAttendance(row.id, "absent")}>Afwezig</button></div></div>)}</div>}
            <div className="class-attendance-footer"><span>Je kunt de presentie later nog aanpassen.</span><span>{roster.length} kinderen</span></div>
          </section></>}
        </>}
        {showPrograms && <TeacherPrograms profileId={profile.id} classId={activeClass.id} classGrade={activeClass.grade} seasonId={season.id}/>}
        <footer><span>© GKU-PKN · Zondagsschool</span><span><span className="footer-dot"/> Beveiligde opslag</span></footer>
      </div>
    </section>
    {newChildOpen && profile.role === "admin" && <div className="modal-backdrop" onClick={() => setNewChildOpen(false)}><form role="dialog" aria-modal="true" aria-labelledby="new-child-title" className="modal" onSubmit={(event) => void addChild(event)} onClick={(event) => event.stopPropagation()}><div className="modal-head"><div><div className="panel-kicker">NIEUW KIND</div><h2 id="new-child-title">Kind toevoegen aan {activeClass.display_name}</h2></div><button type="button" className="icon-button" onClick={() => setNewChildOpen(false)} aria-label="Sluiten">×</button></div><p>De basisgegevens worden beveiligd opgeslagen in de kinderlijst.</p><div className="form-row"><label>Voornaam<input required value={newChild.first_name} onChange={(e) => setNewChild({ ...newChild, first_name: e.target.value })}/></label><label>Achternaam<input required value={newChild.last_name} onChange={(e) => setNewChild({ ...newChild, last_name: e.target.value })}/></label></div><label>Geboortedatum<input type="date" required value={newChild.birth_date} onChange={(e) => setNewChild({ ...newChild, birth_date: e.target.value })}/></label><label>Straat en huisnummer<input required value={newChild.street_address} onChange={(e) => setNewChild({ ...newChild, street_address: e.target.value })}/></label><div className="form-row"><label>Postcode<input required value={newChild.postal_code} onChange={(e) => setNewChild({ ...newChild, postal_code: e.target.value })}/></label><label>Woonplaats<input required value={newChild.city} onChange={(e) => setNewChild({ ...newChild, city: e.target.value })}/></label></div><label>Telefoonnummer (optioneel)<input type="tel" value={newChild.phone_number} onChange={(e) => setNewChild({ ...newChild, phone_number: e.target.value })}/></label>{streets.length > 0 && <label>Straatindeling voor school (optioneel)<select value={newChild.street_id} onChange={(e) => setNewChild({ ...newChild, street_id: e.target.value })}><option value="">Nog niet ingedeeld</option>{streets.map((street) => <option key={street.id} value={street.id}>{street.name} · {street.schools?.name ?? "Nog geen school"}</option>)}</select></label>}<label className="check-label"><input type="checkbox" checked={newChild.congregation_member} onChange={(e) => setNewChild({ ...newChild, congregation_member: e.target.checked })}/> Kind is lid van GKU-PKN</label>{!newChild.congregation_member && <label>Gemeente / herkomst<input required value={newChild.source_note} onChange={(e) => setNewChild({ ...newChild, source_note: e.target.value })}/></label>}{error && <p className="auth-error" role="alert">{error}</p>}<div className="modal-actions"><button type="button" className="button secondary" onClick={() => setNewChildOpen(false)}>Annuleren</button><button className="button primary" disabled={busy}>{busy ? "Opslaan…" : "Kind opslaan"}</button></div></form></div>}
    {childRequestOpen && profile.role === "teacher" && activeClass && season && <div className="modal-backdrop" onClick={() => !busy && setChildRequestOpen(false)}><form role="dialog" aria-modal="true" aria-labelledby="child-request-title" className="modal child-edit-modal" onSubmit={(event) => void submitChildRequest(event)} onClick={(event) => event.stopPropagation()}><div className="modal-head"><div><div className="panel-kicker">AANVRAAG · {activeClass.display_name}</div><h2 id="child-request-title">Kind toevoegen aan de database aanvragen</h2></div><button type="button" className="button secondary small" onClick={() => setChildRequestOpen(false)} disabled={busy}>Sluiten</button></div><p>De aanvraag gaat naar de beheerder. Na toevoeging kun je het kind opzoeken en in je klas opnemen.</p><div className="form-row"><label>Voornaam<input autoComplete="given-name" required value={childRequest.first_name} onChange={(event) => setChildRequest({ ...childRequest, first_name: event.target.value })}/></label><label>Achternaam<input autoComplete="family-name" required value={childRequest.last_name} onChange={(event) => setChildRequest({ ...childRequest, last_name: event.target.value })}/></label></div><label>Geboortedatum<input type="date" max={localDateString()} required value={childRequest.birth_date} onChange={(event) => setChildRequest({ ...childRequest, birth_date: event.target.value })}/></label><label>Adres (straat en huisnummer)<input autoComplete="street-address" required value={childRequest.street_address} onChange={(event) => setChildRequest({ ...childRequest, street_address: event.target.value })}/></label><div className="form-row"><label>Postcode<input autoComplete="postal-code" required value={childRequest.postal_code} onChange={(event) => setChildRequest({ ...childRequest, postal_code: event.target.value })}/></label><label>Woonplaats<input autoComplete="address-level2" required value={childRequest.city} onChange={(event) => setChildRequest({ ...childRequest, city: event.target.value })}/></label></div><label>Mobiel nummer (optioneel)<input type="tel" autoComplete="tel" value={childRequest.phone_number} onChange={(event) => setChildRequest({ ...childRequest, phone_number: event.target.value })}/></label>{streets.length > 0 && <label>Straat voor schoolindeling (optioneel)<select value={childRequest.street_id} onChange={(event) => setChildRequest({ ...childRequest, street_id: event.target.value })}><option value="">Geen straat gekoppeld</option>{streets.map((street) => <option key={street.id} value={street.id}>{street.name} · {street.schools?.name ?? "Nog geen school"}</option>)}</select></label>}<label className="check-label"><input type="checkbox" checked={childRequest.congregation_member} onChange={(event) => setChildRequest({ ...childRequest, congregation_member: event.target.checked })}/> Kind is lid van GKU-PKN</label>{!childRequest.congregation_member && <label>Andere gemeente<input required value={childRequest.source_note} onChange={(event) => setChildRequest({ ...childRequest, source_note: event.target.value })}/></label>}<label>Toelichting voor de beheerder (optioneel)<textarea value={childRequest.note} onChange={(event) => setChildRequest({ ...childRequest, note: event.target.value })}/></label>{error && <div className="connected-notice error" role="alert">{error}</div>}<div className="modal-actions"><button type="button" className="button secondary" disabled={busy} onClick={() => setChildRequestOpen(false)}>Annuleren</button><button className="button primary" disabled={busy}>{busy ? "Versturen…" : "Aanvraag versturen"}</button></div></form></div>}
  </main>;
}

function CandidateRow({ candidate, selected, onToggle }: { candidate: Candidate; selected: boolean; onToggle: () => void }) {
  return <label className="candidate-row"><input type="checkbox" checked={selected} disabled={candidate.recommended_grade === null} onChange={onToggle}/><span className="candidate-avatar">{`${candidate.first_name[0] ?? ""}${candidate.last_name[0] ?? ""}`}</span><span className="candidate-name"><b>{candidate.first_name} {candidate.last_name}</b><small>{candidate.expected_school_name ?? "Schoolindeling onbekend"} · {new Date(`${candidate.birth_date}T12:00:00`).toLocaleDateString("nl-NL")}</small></span><span className="candidate-tag">{candidate.recommended_grade === null ? "Buiten groep 3–8" : `Groep ${candidate.recommended_grade}`}</span></label>;
}

function localDateString() {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${today.getFullYear()}-${month}-${day}`;
}

function SetupMessage({ title, detail, onSignOut, onAdmin }: { title: string; detail: string; onSignOut: () => void; onAdmin?: () => void }) {
  return <main className="auth-shell"><section className="auth-card"><img src="/gku-pkn-logo.png" alt="GKU-PKN"/><div className="panel-kicker">GKU-PKN · ZONDAGSSCHOOL</div><h1>{title}</h1><p>{detail}</p>{onAdmin && <button className="button primary" onClick={onAdmin}>Beheerinrichting openen</button>}<button className="button secondary" onClick={onSignOut}>Uitloggen</button></section></main>;
}

