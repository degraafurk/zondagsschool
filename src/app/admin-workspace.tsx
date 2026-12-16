"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { ArrowLeft, CalendarDays, Check, LogOut, Pencil, Plus, Settings2, Trash2, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import ChildrenManager from "./children-manager";
import AdminPrograms from "./admin-programs";

type Profile = { id: string; full_name: string; email: string; role: "admin" | "teacher" };
type School = { id: string; name: string };
type ClassRow = { id: string; display_name: string; grade: number; school_id: string; schools: { name: string } | null };
type Season = { id: string; name: string; start_date: string; invitation_start_date: string | null; end_date: string; is_active: boolean };
type Teacher = { id: string; full_name: string; email: string; role: "admin" | "teacher"; is_active: boolean };
type TeacherContact = { id: string; full_name: string; street_address: string; postal_code: string; city: string; phone_number: string; email: string | null; service_start_date: string | null; profile_id: string | null };
type Assignment = { class_id: string; teacher_id: string | null; teacher_contact_id: string | null; classes: { display_name: string } | null; profiles: { full_name: string } | null; teacher_contacts: { full_name: string; profile_id: string | null } | null };
type ContactAssignment = { class_id: string; teacher_contact_id: string; classes: { display_name: string } | null; teacher_contacts: { full_name: string; profile_id: string | null } | null };
type Street = { id: string; name: string; school_id: string | null; schools: { name: string } | null };
function whatsappNumber(phone: string) { const digits = phone.replace(/\D/g, ""); return digits.startsWith("00") ? digits.slice(2) : digits.startsWith("0") ? `31${digits.slice(1)}` : digits; }

export default function AdminWorkspace({ profile, onBack, onSignOut }: { profile: Profile; onBack: () => void; onSignOut: () => void }) {
  const supabase = useMemo(() => createClient(), []);
  const [tab, setTab] = useState<"Organisatie" | "Leerkrachten" | "Kinderen" | "Programma's" | "Seizoen">("Organisatie");
  const [schools, setSchools] = useState<School[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [teacherContacts, setTeacherContacts] = useState<TeacherContact[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [streets, setStreets] = useState<Street[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [streetName, setStreetName] = useState("");
  const [streetSchool, setStreetSchool] = useState("");
  const [classSchool, setClassSchool] = useState("");
  const [classGrade, setClassGrade] = useState(3);
  const [classSuffix, setClassSuffix] = useState("");
  const [teacherAssignmentId, setTeacherAssignmentId] = useState("");
  const [teacherContactId, setTeacherContactId] = useState<string | null>(null);
  const [teacherContact, setTeacherContact] = useState({ full_name: "", street_address: "", postal_code: "", city: "", phone_number: "", email: "", service_start_date: "" });
  const [teacherClass, setTeacherClass] = useState("");
  const [seasonName, setSeasonName] = useState("");
  const [seasonStart, setSeasonStart] = useState("");
  const [seasonEnd, setSeasonEnd] = useState("");
  const [sundayDate, setSundayDate] = useState("");
  const [sundayType, setSundayType] = useState("sunday_school");
  const [sundayTitle, setSundayTitle] = useState("");
  const activeSeason = seasons.find((season) => season.is_active);
  const availableTeacherContacts = useMemo(() => teacherContacts.filter((contact) => !assignments.some((assignment) => assignment.class_id === teacherClass && assignment.teacher_contact_id === contact.id)), [assignments, teacherClass, teacherContacts]);

  async function reload() {
    const [schoolRows, classRows, seasonRows, profileRows, assignmentRows, contactAssignmentRows, streetRows, teacherContactRows] = await Promise.all([
      supabase.from("schools").select("id,name").order("name"),
      supabase.from("classes").select("id,display_name,grade,school_id,schools(name)").order("grade"),
      supabase.from("seasons").select("id,name,start_date,invitation_start_date,end_date,is_active").order("start_date", { ascending: false }),
      supabase.from("profiles").select("id,full_name,email,role,is_active").order("full_name"),
      supabase.from("class_teachers").select("class_id,teacher_id,classes(display_name),profiles(full_name)"),
      supabase.from("class_teacher_contacts").select("class_id,teacher_contact_id,classes(display_name),teacher_contacts(full_name,profile_id)"),
      supabase.from("streets").select("id,name,school_id,schools(name)").order("name"),
      supabase.from("teacher_contacts").select("id,full_name,street_address,postal_code,city,phone_number,email,service_start_date,profile_id").order("full_name"),
    ]);
    const errors = [schoolRows.error, classRows.error, seasonRows.error, profileRows.error, assignmentRows.error, contactAssignmentRows.error, streetRows.error, teacherContactRows.error].filter(Boolean);
    if (errors.length) { setError(errors[0]?.message ?? "Beheergegevens konden niet worden geladen."); return; }
    setSchools((schoolRows.data ?? []) as School[]);
    setClasses((classRows.data ?? []) as unknown as ClassRow[]);
    setSeasons((seasonRows.data ?? []) as Season[]);
    setTeachers((profileRows.data ?? []) as Teacher[]);
    const contactAssignmentData = (contactAssignmentRows.data ?? []) as unknown as ContactAssignment[];
    const mergedAssignments: Assignment[] = contactAssignmentData.map((assignment) => ({
      ...assignment,
      teacher_id: assignment.teacher_contacts?.profile_id ?? null,
      profiles: null,
    }));
    for (const assignment of (assignmentRows.data ?? []) as unknown as Array<Omit<Assignment, "teacher_contact_id" | "teacher_contacts">>) {
      const linkedContact = (teacherContactRows.data ?? []).find((contact) => contact.profile_id === assignment.teacher_id);
      if (linkedContact && contactAssignmentData.some((contactAssignment) => contactAssignment.class_id === assignment.class_id && contactAssignment.teacher_contact_id === linkedContact.id)) continue;
      mergedAssignments.push({ ...assignment, teacher_contact_id: linkedContact?.id ?? null, teacher_contacts: linkedContact ? { full_name: linkedContact.full_name, profile_id: linkedContact.profile_id } : null });
    }
    setAssignments(mergedAssignments);
    setStreets((streetRows.data ?? []) as unknown as Street[]);
    setTeacherContacts((teacherContactRows.data ?? []) as TeacherContact[]);
    if (!classSchool && schoolRows.data?.[0]) setClassSchool(schoolRows.data[0].id);
    if (!teacherClass && classRows.data?.[0]) setTeacherClass(classRows.data[0].id);
    if (!teacherAssignmentId && teacherContactRows.data?.[0]) setTeacherAssignmentId(teacherContactRows.data[0].id);
  }

  useEffect(() => { void reload(); }, [supabase]);

  useEffect(() => {
    if (!availableTeacherContacts.some((contact) => contact.id === teacherAssignmentId)) {
      setTeacherAssignmentId(availableTeacherContacts[0]?.id ?? "");
    }
  }, [availableTeacherContacts, teacherAssignmentId]);

  async function submit(event: FormEvent<HTMLFormElement>, action: () => Promise<{ error: { message: string } | null }>) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    const result = await action();
    if (result.error) setError(result.error.message);
    else { setNotice("Opgeslagen."); await reload(); }
    setBusy(false);
  }

  async function addSchool() {
    return supabase.from("schools").insert({ name: schoolName.trim() });
  }
  async function addStreet() {
    return supabase.from("streets").insert({ name: streetName.trim(), school_id: streetSchool || null });
  }
  async function assignStreet(street: Street, schoolId: string) {
    setBusy(true); setError(""); setNotice("");
    const { error: updateError } = await supabase.from("streets").update({ school_id: schoolId || null }).eq("id", street.id);
    if (updateError) setError(updateError.message);
    else { setNotice(`${street.name} ${schoolId ? `toegewezen aan ${schools.find((school) => school.id === schoolId)?.name ?? "school"}` : "niet toegewezen"}.`); await reload(); }
    setBusy(false);
  }
  async function removeStreet(street: Street) {
    setBusy(true); setError(""); setNotice("");
    const { count, error: countError } = await supabase.from("children").select("id", { count: "exact", head: true }).eq("street_id", street.id);
    if (countError) { setError(`Controleren welke kinderen aan ${street.name} gekoppeld zijn lukte niet: ${countError.message}`); setBusy(false); return; }
    const linkedChildren = count ?? 0;
    const detail = linkedChildren ? ` ${linkedChildren} ${linkedChildren === 1 ? "kind wordt" : "kinderen worden"} losgekoppeld van deze straat; hun adres blijft bewaard.` : "";
    if (!window.confirm(`Straat ${street.name} verwijderen?${detail}`)) { setBusy(false); return; }
    const { error: deleteError } = await supabase.from("streets").delete().eq("id", street.id);
    if (deleteError) setError(deleteError.message);
    else { setNotice(`Straat ${street.name} verwijderd.${linkedChildren ? ` ${linkedChildren} kinderen moeten opnieuw aan een straat worden gekoppeld.` : ""}`); await reload(); }
    setBusy(false);
  }
  async function addClass() {
    return supabase.from("classes").insert({ school_id: classSchool, grade: classGrade, display_name: `${classGrade}${classSuffix}` });
  }
  async function assignTeacher() {
    const teacher = teacherContacts.find((contact) => contact.id === teacherAssignmentId);
    if (!teacher) return { error: { message: "Selecteer een leerkracht uit de lijst." } };
    if (assignments.some((assignment) => assignment.class_id === teacherClass && assignment.teacher_contact_id === teacher.id)) {
      return { error: { message: `${teacher.full_name} is al aan deze klas gekoppeld.` } };
    }
    const { error: contactError } = await supabase.from("class_teacher_contacts").upsert({ class_id: teacherClass, teacher_contact_id: teacher.id }, { onConflict: "class_id,teacher_contact_id" });
    if (contactError) return { error: contactError };
    const linkedProfile = teachers.find((item) => item.id === teacher.profile_id && item.role === "teacher");
    if (!linkedProfile) return { error: null };
    const { error: profileError } = await supabase.from("class_teachers").upsert({ class_id: teacherClass, teacher_id: linkedProfile.id }, { onConflict: "class_id,teacher_id" });
    return { error: profileError };
  }
  async function addTeacherContact() {
    const normalizedEmail = teacherContact.email.trim().toLowerCase() || null;
    const existingProfile = normalizedEmail ? teachers.find((teacher) => teacher.email.toLowerCase() === normalizedEmail) : undefined;
    const values = {
      ...teacherContact,
      full_name: teacherContact.full_name.trim(),
      street_address: teacherContact.street_address.trim(),
      postal_code: teacherContact.postal_code.trim(),
      city: teacherContact.city.trim(),
      phone_number: teacherContact.phone_number.trim(),
      email: normalizedEmail,
      service_start_date: teacherContact.service_start_date || null,
      profile_id: existingProfile?.id ?? null,
    };
    const { error: insertError } = teacherContactId
      ? await supabase.from("teacher_contacts").update(values).eq("id", teacherContactId)
      : await supabase.from("teacher_contacts").insert(values);
    let mobileSyncError: { message: string } | null = null;
    if (!insertError && values.profile_id) {
      const { error: syncError } = await supabase.from("profiles").update({ mobile_phone: values.phone_number }).eq("id", values.profile_id);
      mobileSyncError = syncError;
    }
    if (!insertError && !mobileSyncError) {
      setTeacherContact({ full_name: "", street_address: "", postal_code: "", city: "", phone_number: "", email: "", service_start_date: "" });
      setTeacherContactId(null);
    }
    return { error: insertError ?? mobileSyncError };
  }
  function editTeacherContact(teacher: TeacherContact) {
    setTeacherContactId(teacher.id);
    setTeacherContact({ full_name: teacher.full_name, street_address: teacher.street_address, postal_code: teacher.postal_code, city: teacher.city, phone_number: teacher.phone_number, email: teacher.email ?? "", service_start_date: teacher.service_start_date ?? "" });
    setError(""); setNotice("");
  }
  async function removeTeacherContact(teacher: TeacherContact) {
    const impact = teacher.profile_id
      ? " De bijbehorende login wordt gedeactiveerd. Klas- en bestuurskoppelingen worden verwijderd; historische taakregistraties blijven bewaard."
      : " Klas- en bestuurskoppelingen worden verwijderd.";
    if (!window.confirm(`Leerkracht ${teacher.full_name} verwijderen?${impact}`)) return;

    setBusy(true); setError(""); setNotice("");
    const { error: deleteError } = await supabase.from("teacher_contacts").delete().eq("id", teacher.id);
    if (deleteError) setError(`De leerkracht kon niet worden verwijderd: ${deleteError.message}`);
    else {
      if (teacherContactId === teacher.id) {
        setTeacherContactId(null);
        setTeacherContact({ full_name: "", street_address: "", postal_code: "", city: "", phone_number: "", email: "", service_start_date: "" });
      }
      if (teacherAssignmentId === teacher.id) setTeacherAssignmentId(teacherContacts.find((contact) => contact.id !== teacher.id)?.id ?? "");
      setNotice(`${teacher.full_name} is verwijderd. Historische taakregistraties zijn bewaard.`);
      await reload();
    }
    setBusy(false);
  }
  async function removeAssignment(row: Assignment) {
    setBusy(true); setError("");
    const { error: contactDeleteError } = row.teacher_contact_id
      ? await supabase.from("class_teacher_contacts").delete().eq("class_id", row.class_id).eq("teacher_contact_id", row.teacher_contact_id)
      : { error: null };
    const { error: profileDeleteError } = row.teacher_id
      ? await supabase.from("class_teachers").delete().eq("class_id", row.class_id).eq("teacher_id", row.teacher_id)
      : { error: null };
    const deleteError = contactDeleteError ?? profileDeleteError;
    if (deleteError) setError(deleteError.message); else { setNotice("Toewijzing verwijderd."); await reload(); }
    setBusy(false);
  }
  async function removeClass(row: ClassRow) {
    if (!window.confirm(`Klas ${row.display_name} verwijderen? Leerkrachttoewijzingen worden ook verwijderd.`)) return;
    setBusy(true); setError(""); setNotice("");
    const [enrollmentCheck, dutyCheck, lessonCheck] = await Promise.all([
      supabase.from("enrollments").select("id", { count: "exact", head: true }).eq("class_id", row.id),
      supabase.from("teacher_duties").select("id", { count: "exact", head: true }).eq("class_id", row.id),
      supabase.from("lesson_materials").select("id", { count: "exact", head: true }).eq("class_id", row.id),
    ]);
    const checkError = enrollmentCheck.error ?? dutyCheck.error ?? lessonCheck.error;
    if (checkError) { setError(`Controleren of de klas veilig verwijderd kan worden lukte niet: ${checkError.message}`); setBusy(false); return; }
    const hasHistory = (enrollmentCheck.count ?? 0) > 0 || (dutyCheck.count ?? 0) > 0 || (lessonCheck.count ?? 0) > 0;
    if (hasHistory) { setError(`Klas ${row.display_name} heeft inschrijvingen, taken of lesmateriaal. Daarom is verwijderen geblokkeerd, zodat die gegevens behouden blijven.`); setBusy(false); return; }
    const { error: deleteError } = await supabase.from("classes").delete().eq("id", row.id);
    if (deleteError) setError(deleteError.message);
    else { setNotice(`Klas ${row.display_name} verwijderd.`); await reload(); }
    setBusy(false);
  }
  async function addSeason() {
    const { data: created, error: insertError } = await supabase.from("seasons").insert({ name: seasonName.trim(), start_date: seasonStart, end_date: seasonEnd, is_active: false }).select("id").single();
    if (insertError || !created) return { error: insertError ?? { message: "Seizoen kon niet worden aangemaakt." } };
    return { error: null };
  }
  async function activateSeason(id: string) {
    setBusy(true); setError(""); setNotice("");
    const { error: activeError } = await supabase.from("seasons").update({ is_active: true }).eq("id", id);
    if (activeError) { setError(activeError.message); setBusy(false); return; }
    const { error: otherError } = await supabase.from("seasons").update({ is_active: false }).neq("id", id);
    if (otherError) setError(`Dit seizoen is actief, maar andere seizoenen konden niet worden uitgezet: ${otherError.message}`);
    else setNotice("Actief seizoen bijgewerkt.");
    await reload(); setBusy(false);
  }
  async function addSunday() {
    if (!activeSeason) return { error: { message: "Maak eerst een actief seizoen aan." } };
    return supabase.from("season_sundays").insert({ season_id: activeSeason.id, sunday_date: sundayDate, sunday_type: sundayType, title: sundayTitle.trim() || null });
  }

  return <main className="app-shell connected-shell">
    <aside className="sidebar connected-sidebar"><div className="brand"><img className="brand-logo" src="/gku-pkn-logo.png" alt="Logo GKU-PKN"/><div><strong>zondagsschool</strong><small>GKU-PKN · BEHEERPORTAAL</small></div></div><div className="church-switch"><div className="church-avatar">GK</div><div><b>GKU-PKN</b><span>Beheerinstellingen</span></div></div><div className="connected-nav-label">BEHEER</div><button className="connected-nav" onClick={onBack}><ArrowLeft size={17}/> Terug naar mijn klas</button><div className="sidebar-bottom"><div className="profile-row"><div className="profile-avatar">{profile.full_name.slice(0, 1).toUpperCase()}</div><div><b>{profile.full_name}</b><small>Beheerder</small></div><button className="signout-button" onClick={onSignOut} aria-label="Uitloggen"><LogOut size={16}/></button></div></div></aside>
    <section className="workspace"><header className="topbar"><div className="topbar-left"><span className="breadcrumb">GKU-PKN</span><span>›</span><b>Instellingen</b></div><div className="topbar-right"><button className="button secondary small" onClick={onBack}>Mijn klas</button></div></header><div className="content-area"><div className="page-heading"><div><div className="eyebrow">BEHEER · GKU-PKN</div><h1>Inrichting</h1><p>Beheer kinderen, scholen, leerkrachten, klassen en het actieve seizoen.</p></div></div>
      <div className="admin-tabs">{(["Organisatie", "Leerkrachten", "Kinderen", "Programma's", "Seizoen"] as const).map((item) => <button key={item} className={`button ${tab === item ? "primary" : "secondary"}`} onClick={() => { setTab(item); setError(""); setNotice(""); }}>{item === "Organisatie" ? <Settings2 size={15}/> : item === "Leerkrachten" ? <Users size={15}/> : item === "Kinderen" ? <Users size={15}/> : <CalendarDays size={15}/>} {item}</button>)}</div>
      {notice && <div className="connected-notice success"><Check size={16}/>{notice}</div>}{error && <div className="connected-notice error" role="alert">{error}</div>}
      {tab === "Organisatie" && <div className="admin-grid"><section className="panel admin-panel"><div className="panel-heading"><div><div className="panel-kicker">SCHOLEN</div><h2>Scholen beheren</h2></div></div><form className="admin-form" onSubmit={(event) => void submit(event, addSchool)}><label>Naam nieuwe school<input value={schoolName} onChange={(e) => setSchoolName(e.target.value)} required placeholder="Naam school"/></label><button className="button primary" disabled={busy}><Plus size={15}/> School toevoegen</button></form><ul className="admin-list">{schools.map((school) => <li key={school.id}><b>{school.name}</b><span>{streets.filter((street) => street.school_id === school.id).length} straten</span></li>)}</ul></section>
        <section className="panel admin-panel"><div className="panel-heading"><div><div className="panel-kicker">STRAATINDELING · {streets.length} STRATEN</div><h2>Wijs straten toe aan een school</h2></div></div><form className="admin-form" onSubmit={(event) => void submit(event, addStreet)}><label>Straatnaam<input value={streetName} onChange={(e) => setStreetName(e.target.value)} required placeholder="Straatnaam"/></label><label>School<select value={streetSchool} onChange={(e) => setStreetSchool(e.target.value)}><option value="">Nog niet toegewezen</option>{schools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}</select></label><button className="button primary" disabled={busy}><Plus size={15}/> Straat toevoegen</button></form><p className="admin-help">Kies per straat een school. Straten die nog niet zijn ingedeeld blijven beschikbaar zonder toewijzing.</p><ul className="admin-list">{streets.map((street) => <li key={street.id}><b>{street.name}</b><label className="street-assignment"><span className="sr-only">School voor {street.name}</span><select aria-label={`School voor ${street.name}`} disabled={busy} value={street.school_id ?? ""} onChange={(e) => void assignStreet(street, e.target.value)}><option value="">Nog niet toegewezen</option>{schools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}</select></label><button className="text-button admin-delete" disabled={busy} onClick={() => void removeStreet(street)} aria-label={`Verwijder straat ${street.name}`}><Trash2 size={13}/> Verwijderen</button></li>)}</ul>{streets.length === 0 && <p className="no-candidates">Er zijn nog geen straten toegevoegd.</p>}</section>
        <section className="panel admin-panel"><div className="panel-heading"><div><div className="panel-kicker">KLASSEN</div><h2>Klassen aanmaken</h2></div></div><form className="admin-form compact-admin-form" onSubmit={(event) => void submit(event, addClass)}><label>School<select required value={classSchool} onChange={(e) => setClassSchool(e.target.value)}><option value="">Kies school</option>{schools.map((school) => <option key={school.id} value={school.id}>{school.name}</option>)}</select></label><label>Groep<select value={classGrade} onChange={(e) => setClassGrade(Number(e.target.value))}>{[3,4,5,6,7,8].map((grade) => <option key={grade}>{grade}</option>)}</select></label><label>Letter<select value={classSuffix} onChange={(e) => setClassSuffix(e.target.value)}><option value="">Geen letter</option>{Array.from({ length: 26 }, (_, index) => String.fromCharCode(97 + index)).map((letter) => <option key={letter} value={letter}>{letter}</option>)}</select></label><button className="button primary" disabled={busy || !schools.length}><Plus size={15}/> Klas {classGrade}{classSuffix} toevoegen</button></form><p className="admin-help">Maak één klas zonder letter, of meerdere parallelklassen zoals 3a, 3b en 3c.</p><ul className="admin-list">{classes.map((item) => <li key={item.id}><div><b>{item.display_name}</b><small>{item.schools?.name}</small></div><button className="text-button admin-delete" disabled={busy} onClick={() => void removeClass(item)} aria-label={`Verwijder klas ${item.display_name}`}><Trash2 size={13}/> Verwijderen</button></li>)}</ul></section></div>}
      {tab === "Leerkrachten" && <div className="admin-grid"><section className="panel admin-panel"><div className="panel-heading"><div><div className="panel-kicker">LEERKRACHTGEGEVENS</div><h2>{teacherContactId ? "Leerkrachtgegevens wijzigen" : "Leerkracht toevoegen"}</h2></div></div><form className="admin-form" onSubmit={(event) => void submit(event, addTeacherContact)}><label>Naam<input autoComplete="name" value={teacherContact.full_name} onChange={(e) => setTeacherContact({ ...teacherContact, full_name: e.target.value })} required/></label><label>Adres (straat en huisnummer)<input autoComplete="street-address" value={teacherContact.street_address} onChange={(e) => setTeacherContact({ ...teacherContact, street_address: e.target.value })} required/></label><div className="form-row"><label>Postcode<input autoComplete="postal-code" value={teacherContact.postal_code} onChange={(e) => setTeacherContact({ ...teacherContact, postal_code: e.target.value })} required/></label><label>Woonplaats<input autoComplete="address-level2" value={teacherContact.city} onChange={(e) => setTeacherContact({ ...teacherContact, city: e.target.value })} required/></label></div><label>Mobiel nummer (voor WhatsApp)<input type="tel" autoComplete="tel" value={teacherContact.phone_number} onChange={(e) => setTeacherContact({ ...teacherContact, phone_number: e.target.value })} required/></label><label>E-mailadres (optioneel)<input type="email" value={teacherContact.email} onChange={(e) => setTeacherContact({ ...teacherContact, email: e.target.value })}/></label><label>Startdatum bij de zondagsschool (optioneel)<input type="date" value={teacherContact.service_start_date} onChange={(e) => setTeacherContact({ ...teacherContact, service_start_date: e.target.value })}/></label><div className="modal-actions"><button className="button primary" disabled={busy}>{teacherContactId ? "Wijzigingen opslaan" : <><Plus size={15}/> Leerkracht opslaan</>}</button>{teacherContactId && <button type="button" className="button secondary" disabled={busy} onClick={() => { setTeacherContactId(null); setTeacherContact({ full_name: "", street_address: "", postal_code: "", city: "", phone_number: "", email: "", service_start_date: "" }); }}>Annuleren</button>}</div></form></section><section className="panel admin-panel"><div className="panel-heading"><div><div className="panel-kicker">CONTACTLIJST · {teacherContacts.length}</div><h2>Leerkrachten</h2></div></div><ul className="admin-list">{teacherContacts.map((teacher) => { const whatsapp = whatsappNumber(teacher.phone_number); return <li key={teacher.id}><div><b>{teacher.full_name}</b><small>{teacher.street_address} · {teacher.postal_code} {teacher.city}</small><small><a href={`tel:${teacher.phone_number}`}>{teacher.phone_number}</a>{teacher.email ? <> · <a href={`mailto:${teacher.email}`}>{teacher.email}</a></> : " · E-mailadres ontbreekt"}</small><small>{teacher.service_start_date ? `In dienst sinds ${new Date(`${teacher.service_start_date}T12:00:00`).toLocaleDateString("nl-NL")}` : "Startdatum niet ingevuld"}</small></div><div className="teacher-contact-actions"><span>{teacher.profile_id ? "Account gekoppeld" : "Nog geen account"}</span>{whatsapp && <a className="text-button" href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer">WhatsApp openen</a>}<button className="text-button" disabled={busy} onClick={() => editTeacherContact(teacher)} aria-label={`Wijzig gegevens van ${teacher.full_name}`}><Pencil size={13}/> Wijzigen</button><button className="text-button admin-delete" disabled={busy} onClick={() => void removeTeacherContact(teacher)} aria-label={`Verwijder leerkracht ${teacher.full_name}`}><Trash2 size={13}/> Verwijderen</button></div></li>; })}</ul>{!teacherContacts.length && <p className="no-candidates">Er zijn nog geen leerkrachten toegevoegd.</p>}<p className="admin-help">Nodig een leerkracht zonder account daarna uit via Supabase Auth → Users. Het account wordt automatisch gekoppeld op basis van het e-mailadres; de beheerder activeert het profiel daar.</p></section><section className="panel admin-panel"><div className="panel-heading"><div><div className="panel-kicker">KLASTOEWIJZING</div><h2>Leerkracht aan een klas koppelen</h2></div></div><p className="admin-help">Je kunt alle toegevoegde leerkrachten alvast aan een klas toewijzen. Een loginaccount is daarvoor niet nodig.</p><form className="admin-form" onSubmit={(event) => void submit(event, assignTeacher)}><label>Leerkracht<select value={teacherAssignmentId} onChange={(e) => setTeacherAssignmentId(e.target.value)} required><option value="">{availableTeacherContacts.length ? "Kies leerkracht" : "Alle leerkrachten zijn al gekoppeld aan deze klas"}</option>{availableTeacherContacts.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.full_name}{teacher.profile_id ? " · account gekoppeld" : " · account volgt later"}</option>)}</select></label><label>Klas<select value={teacherClass} onChange={(e) => setTeacherClass(e.target.value)} required><option value="">Kies klas</option>{classes.map((item) => <option key={item.id} value={item.id}>{item.display_name} · {item.schools?.name}</option>)}</select></label><button className="button primary" disabled={busy || !availableTeacherContacts.length || !classes.length}><Plus size={15}/> Toewijzen</button></form></section><section className="panel admin-panel"><div className="panel-heading"><div><div className="panel-kicker">HUIDIGE TOEWIJZINGEN</div><h2>Leerkrachten per klas</h2></div></div><p className="admin-help">Een groep hoort minimaal twee leerkrachten te hebben.</p><ul className="admin-list">{assignments.map((item) => <li key={`${item.class_id}-${item.teacher_contact_id ?? item.teacher_id}`}><div><b>{item.classes?.display_name}</b><small>{item.teacher_contacts?.full_name ?? item.profiles?.full_name}{item.teacher_contact_id ? (item.teacher_contacts?.profile_id ? " · account gekoppeld" : " · account volgt later") : ""} · {assignments.filter((assignment) => assignment.class_id === item.class_id).length} toegewezen</small></div><button className="text-button" disabled={busy} onClick={() => void removeAssignment(item)}>Verwijderen</button></li>)}</ul>{!assignments.length && <p className="no-candidates">Er zijn nog geen leerkrachten toegewezen.</p>}</section></div>}
      {tab === "Kinderen" && <ChildrenManager profileId={profile.id}/>}
      {tab === "Programma's" && <AdminPrograms seasons={seasons} schools={schools} classes={classes} teacherContacts={teacherContacts} onSeasonUpdate={(seasonId, updates) => setSeasons((current) => current.map((season) => season.id === seasonId ? { ...season, ...updates } : season))}/>}
      {tab === "Seizoen" && <div className="admin-grid"><section className="panel admin-panel"><div className="panel-heading"><div><div className="panel-kicker">SEIZOEN</div><h2>Nieuw seizoen toevoegen</h2></div></div><form className="admin-form" onSubmit={(event) => void submit(event, addSeason)}><label>Naam<input value={seasonName} onChange={(e) => setSeasonName(e.target.value)} required placeholder="2026–2027"/></label><div className="form-row"><label>Startdatum<input type="date" value={seasonStart} onChange={(e) => setSeasonStart(e.target.value)} required/></label><label>Einddatum<input type="date" value={seasonEnd} onChange={(e) => setSeasonEnd(e.target.value)} required/></label></div><button className="button primary" disabled={busy}><Plus size={15}/> Seizoen toevoegen</button></form><ul className="admin-list">{seasons.map((season) => <li key={season.id}><div><b>{season.name}</b><small>{season.start_date} t/m {season.end_date}</small></div>{season.is_active ? <span className="member-status">Actief</span> : <button className="text-button" disabled={busy} onClick={() => void activateSeason(season.id)}>Actief maken</button>}</li>)}</ul></section>
        <section className="panel admin-panel"><div className="panel-heading"><div><div className="panel-kicker">KALENDER {activeSeason ? `· ${activeSeason.name}` : ""}</div><h2>Zondagen toevoegen</h2></div></div>{activeSeason ? <><form className="admin-form" onSubmit={(event) => void submit(event, addSunday)}><label>Datum<input type="date" value={sundayDate} onChange={(e) => setSundayDate(e.target.value)} required/></label><label>Type<select value={sundayType} onChange={(e) => setSundayType(e.target.value)}><option value="sunday_school">Zondagsschool</option><option value="no_sunday_school">Geen zondagsschool</option><option value="joint_service">Gezamenlijke dienst</option><option value="farewell_service">Afscheidsdienst</option><option value="meeting">Vergadering</option></select></label><label>Titel / notitie<input value={sundayTitle} onChange={(e) => setSundayTitle(e.target.value)} placeholder="Optioneel"/></label><button className="button primary" disabled={busy}><Plus size={15}/> Zondag toevoegen</button></form><p className="admin-help">Alleen zondagen met type “Zondagsschool” verschijnen bij de presentieregistratie. Vergaderingen worden niet aan kindpresentie gekoppeld.</p></> : <p className="no-candidates">Maak eerst een seizoen aan en activeer dit om zondagen toe te voegen.</p>}</section></div>}
      <footer><span>© GKU-PKN · Beheer</span><span><span className="footer-dot"/> Beveiligde opslag</span></footer>
    </div></section>
  </main>;
}

