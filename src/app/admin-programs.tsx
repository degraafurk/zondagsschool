"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, ExternalLink, Plus, Printer, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Season = { id: string; name: string; start_date: string; invitation_start_date: string | null; end_date: string; is_active: boolean };
type School = { id: string; name: string };
type ClassRow = { id: string; school_id: string; display_name: string; grade: number; schools: { name: string } | null };
type TeacherContactOption = { id: string; full_name: string; phone_number: string; profile_id: string | null };
type Sunday = { id: string; sunday_date: string; sunday_type: string; title: string | null };
type Child = { id: string; first_name: string; last_name: string; street_address: string; postal_code: string; city: string; birth_date: string; is_active: boolean; street_id: string | null; streets: { school_id: string | null } | null };
type Invite = { id: string; child_id: string; expected_grade: number | null; school_id: string | null; children: Child | null; schools: { name: string } | null };
type ContactAssignment = { class_id: string; created_at: string; teacher_contacts: { full_name: string; profile_id: string | null } | null };
type DutyPreviewRow = { sunday: Sunday; school: School; classRow: ClassRow; playgroundTeacher: string; consistoryTeacher: string; confirmed: boolean; playgroundDone: boolean; consistoryDone: boolean };
type SeasonLessonMaterial = { id: string; grade_from: number; grade_to: number; title: string; web_url: string };
type AdminProgramsProps = { seasons: Season[]; schools: School[]; classes: ClassRow[]; teacherContacts: TeacherContactOption[]; onSeasonUpdate: (seasonId: string, updates: Partial<Season>) => void };
type Panel = "Uitnodigingen" | "Kalender" | "Taken" | "Lesmateriaal" | "Links" | "Bestuur";

function expectedGrade(birthDate: string, seasonStart: string) {
  const cutoff = new Date(`${seasonStart.slice(0, 4)}-10-01T12:00:00`);
  cutoff.setDate(cutoff.getDate() - 1);
  const birth = new Date(`${birthDate}T12:00:00`);
  let age = cutoff.getFullYear() - birth.getFullYear();
  if (cutoff.getMonth() < birth.getMonth() || (cutoff.getMonth() === birth.getMonth() && cutoff.getDate() < birth.getDate())) age -= 1;
  const grade = age - 3;
  return grade >= 3 && grade <= 8 ? grade : null;
}

function dateLabel(date: string) { return new Date(`${date}T12:00:00`).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" }); }
function whatsappNumber(phone: string) { const digits = phone.replace(/\D/g, ""); return digits.startsWith("00") ? digits.slice(2) : digits.startsWith("0") ? `31${digits.slice(1)}` : digits; }
function nextDutyRotation(classes: ClassRow[], classIndex: number, rotationIndex: number, teacherCount: number) {
  if (classes.length && teacherCount >= 2 && rotationIndex + 1 < teacherCount) return { classIndex, rotationIndex: rotationIndex + 1 };
  return { classIndex: classes.length ? (classIndex + 1) % classes.length : 0, rotationIndex: 0 };
}

export default function AdminPrograms({ seasons, schools, classes, teacherContacts, onSeasonUpdate }: AdminProgramsProps) {
  const supabase = useMemo(() => createClient(), []);
  const [panel, setPanel] = useState<Panel>("Uitnodigingen");
  const [sundays, setSundays] = useState<Sunday[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [enrollmentStats, setEnrollmentStats] = useState<Array<{ child_id: string; actual_grade: number; school_id: string; class_id: string }>>([]);
  const [links, setLinks] = useState<Array<{ id: string; title: string; url: string; description: string | null }>>([]);
  const [board, setBoard] = useState<Array<{ id: string; teacher_id: string | null; teacher_contact_id: string | null; full_name: string | null; mobile_phone: string | null; position: string | null; sort_order: number }>>([]);
  const [materials, setMaterials] = useState<Array<{ id: string; sunday_id: string; class_id: string; title: string; web_url: string | null }>>([]);
  const [seasonMaterialUrls, setSeasonMaterialUrls] = useState<Record<string, string>>({ "3-4": "", "5-6": "", "7-8": "" });
  const [duties, setDuties] = useState<Array<{ id: string; sunday_id: string; school_id: string; class_id: string; teacher_id: string | null; teacher_contact_id: string | null; assigned_teacher_name: string | null; duty: "playground" | "consistory"; rotation_index: number; is_completed: boolean; profiles: { full_name: string } | null; classes: { display_name: string } | null; schools: { name: string } | null }>>([]);
  const [contactAssignments, setContactAssignments] = useState<ContactAssignment[]>([]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const activeSeason = seasons.find((season) => season.is_active) ?? null;
  const [linkForm, setLinkForm] = useState({ title: "", url: "https://", description: "" });
  const [materialForm, setMaterialForm] = useState({ sunday_id: "", class_id: "", title: "", web_url: "https://" });
  const [boardTeacher, setBoardTeacher] = useState("");
  const [calendarRange, setCalendarRange] = useState({ start: "", end: "" });
  const [activityForm, setActivityForm] = useState({ date: "", type: "other_activity", title: "" });
  const [invitationGroup, setInvitationGroup] = useState("all");
  const [invitationStartDate, setInvitationStartDate] = useState("");

  useEffect(() => {
    setInvitationStartDate(activeSeason?.invitation_start_date ?? activeSeason?.start_date ?? "");
  }, [activeSeason?.id, activeSeason?.invitation_start_date, activeSeason?.start_date]);

  const reload = useCallback(async () => {
    const [sundayResult, linkResult, boardResult, materialResult, seasonMaterialResult, dutyResult, contactAssignmentResult, invitationResult, enrollmentStatsResult] = await Promise.all([
      activeSeason ? supabase.from("season_sundays").select("id,sunday_date,sunday_type,title").eq("season_id", activeSeason.id).order("sunday_date") : Promise.resolve({ data: [], error: null }),
      supabase.from("external_links").select("id,title,url,description").order("sort_order").order("title"),
      supabase.from("board_members").select("id,teacher_id,teacher_contact_id,full_name,mobile_phone,position,sort_order").order("sort_order"),
      activeSeason ? supabase.from("lesson_materials").select("id,sunday_id,class_id,title,web_url").eq("season_id", activeSeason.id).order("sunday_id") : Promise.resolve({ data: [], error: null }),
      activeSeason ? supabase.from("season_lesson_materials").select("id,grade_from,grade_to,title,web_url").eq("season_id", activeSeason.id).order("grade_from") : Promise.resolve({ data: [], error: null }),
      activeSeason ? supabase.from("teacher_duties").select("id,sunday_id,school_id,class_id,teacher_id,teacher_contact_id,assigned_teacher_name,duty,rotation_index,is_completed,profiles(full_name),classes(display_name),schools(name)").eq("season_id", activeSeason.id).order("sunday_id") : Promise.resolve({ data: [], error: null }),
      supabase.from("class_teacher_contacts").select("class_id,created_at,teacher_contacts(full_name,profile_id)").order("created_at"),
      activeSeason ? supabase.from("invitations").select("id,child_id,expected_grade,school_id,children(id,first_name,last_name,street_address,postal_code,city,birth_date,is_active,street_id,streets(school_id)),schools(name)").eq("season_id", activeSeason.id).eq("included", true).order("expected_grade").order("child_id") : Promise.resolve({ data: [], error: null }),
      activeSeason ? supabase.from("enrollments").select("child_id,actual_grade,school_id,class_id").eq("season_id", activeSeason.id) : Promise.resolve({ data: [], error: null }),
    ]);
    const firstError = [sundayResult.error, linkResult.error, boardResult.error, materialResult.error, seasonMaterialResult.error, dutyResult.error, contactAssignmentResult.error, invitationResult.error, enrollmentStatsResult.error].find(Boolean);
    if (firstError) { setError(firstError.message); return; }
    setSundays((sundayResult.data ?? []) as Sunday[]);
    setLinks((linkResult.data ?? []) as typeof links);
    setBoard((boardResult.data ?? []) as typeof board);
    setMaterials((materialResult.data ?? []) as typeof materials);
    const loadedSeasonMaterials = (seasonMaterialResult.data ?? []) as SeasonLessonMaterial[];
    setSeasonMaterialUrls(Object.fromEntries(["3-4", "5-6", "7-8"].map((band) => {
      const [gradeFrom, gradeTo] = band.split("-").map(Number);
      return [band, loadedSeasonMaterials.find((item) => item.grade_from === gradeFrom && item.grade_to === gradeTo)?.web_url ?? ""];
    })));
    setDuties((dutyResult.data ?? []) as unknown as typeof duties);
    setContactAssignments((contactAssignmentResult.data ?? []) as unknown as ContactAssignment[]);
    setInvites((invitationResult.data ?? []) as unknown as Invite[]);
    setEnrollmentStats((enrollmentStatsResult.data ?? []) as typeof enrollmentStats);
    const firstSunday = (sundayResult.data ?? [])[0] as Sunday | undefined;
    if (!materialForm.sunday_id && firstSunday) setMaterialForm((current) => ({ ...current, sunday_id: firstSunday.id }));
  }, [activeSeason?.id, materialForm.sunday_id, supabase]);

  useEffect(() => { void reload(); }, [reload]);

  async function run(action: () => PromiseLike<{ error: { message: string } | null }>, success: string) {
    setBusy(true); setError(""); setNotice("");
    const result = await action();
    if (result.error) setError(result.error.message);
    else { setNotice(success); await reload(); }
    setBusy(false);
  }

  async function makeCalendar() {
    if (!activeSeason) return;
    const seasonYear = Number(activeSeason.start_date.slice(0, 4));
    const start = calendarRange.start || getLastSundayOfSeptember(seasonYear);
    const end = calendarRange.end || getPentecost(seasonYear + 1);
    let cursor = new Date(`${start}T12:00:00`);
    while (cursor.getDay() !== 0) cursor.setDate(cursor.getDate() + 1);
    const rows: Array<{ season_id: string; sunday_date: string; sunday_type: string; title: string | null }> = [];
    while (cursor <= new Date(`${end}T12:00:00`)) {
      const date = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}-${String(cursor.getDate()).padStart(2, "0")}`;
      const pentecost = getPentecost(cursor.getFullYear());
      const firstSundaySeptember = getFirstSundayOfSeptember(cursor.getFullYear());
      const isPentecost = pentecost === date;
      const isSummerBreak = date > pentecost && date < firstSundaySeptember;
      if (!isSummerBreak) rows.push({ season_id: activeSeason.id, sunday_date: date, sunday_type: isPentecost ? "farewell_service" : "sunday_school", title: isPentecost ? "Gezamenlijke afscheidsdienst groep 8" : null });
      cursor.setDate(cursor.getDate() + 7);
    }
    if (!rows.length) { setError("Er vallen geen zondagen binnen de gekozen periode."); return; }
    await run(async () => {
      const { error: insertError } = await supabase.from("season_sundays").upsert(rows, { onConflict: "season_id,sunday_date", ignoreDuplicates: true });
      if (insertError) return { error: insertError };
      const pentecost = rows.find((row) => row.sunday_type === "farewell_service");
      if (!pentecost) return { error: null };
      const { error: holidayError } = await supabase.from("season_sundays").update({ sunday_type: "farewell_service", title: pentecost.title }).eq("season_id", activeSeason.id).eq("sunday_date", pentecost.sunday_date);
      return { error: holidayError };
    }, `${rows.length} zondagen gecontroleerd/toegevoegd. Pinksteren is gemarkeerd als gezamenlijke afscheidsdienst.`);
  }

  async function addCalendarActivity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeSeason) { setError("Maak eerst een actief seizoen aan."); return; }
    await run(async () => {
      const result = await supabase.from("season_sundays").insert({
        season_id: activeSeason.id,
        sunday_date: activityForm.date,
        sunday_type: activityForm.type,
        title: activityForm.title.trim() || (activityForm.type === "meeting" ? "Vergadering" : "Activiteit"),
      });
      if (!result.error) setActivityForm({ date: "", type: "other_activity", title: "" });
      return result;
    }, "Activiteit aan de kalender toegevoegd.");
  }

  async function generateInvites() {
    if (!activeSeason) return;
    setBusy(true); setError(""); setNotice("");
    const { data: childRows, error: childError } = await supabase.from("children").select("id,birth_date,is_active,street_id,streets(school_id)").eq("is_active", true);
    if (childError) { setError(childError.message); setBusy(false); return; }
    const rows = (childRows ?? []).flatMap((child) => {
      const grade = expectedGrade(child.birth_date, activeSeason.start_date);
      if (grade === null) return [];
      const linkedStreet = child.streets as unknown as { school_id: string | null } | null;
      return [{ season_id: activeSeason.id, child_id: child.id, school_id: linkedStreet?.school_id ?? null, expected_grade: grade, included: true, generated_at: new Date().toISOString() }];
    });
    const { data: previousInvites, error: oldInvitesError } = await supabase.from("invitations").select("id,child_id").eq("season_id", activeSeason.id).eq("included", true);
    if (oldInvitesError) { setError(oldInvitesError.message); setBusy(false); return; }
    const { error: saveError } = rows.length ? await supabase.from("invitations").upsert(rows, { onConflict: "season_id,child_id" }) : { error: null };
    if (saveError) setError(saveError.message);
    else {
      const activeChildIds = new Set(rows.map((row) => row.child_id));
      const noLongerEligible = (previousInvites ?? []).filter((item) => !activeChildIds.has(item.child_id)).map((item) => item.id);
      if (noLongerEligible.length) {
        const { error: disableError } = await supabase.from("invitations").update({ included: false }).in("id", noLongerEligible);
        if (disableError) setError(`Uitnodigingen vernieuwd, maar verouderde uitnodigingen konden niet worden uitgezet: ${disableError.message}`);
        else setNotice(`${rows.length} uitnodigingen zijn bijgewerkt en ${noLongerEligible.length} oude uitnodigingen zijn uitgezet. Controleer straten zonder schooltoewijzing.`);
      }
      else setNotice(`${rows.length} uitnodigingen zijn bijgewerkt. Controleer de school- en straatindeling voor kinderen zonder verwachte school.`);
    }
    await reload(); setBusy(false);
  }

  async function printInvites() {
    if (!invites.length) { setError("Genereer eerst de uitnodigingen voor het actieve seizoen."); return; }
    setError("");
    const printable = selectedInvites.filter((invite) => invite.school_id && invite.expected_grade !== null);
    if (!printable.length) { setError("Er zijn geen geselecteerde kinderen met een verwachte school en groep. Controleer eerst de straat- en klasindeling."); return; }
    if (printable.length !== selectedInvites.length) setNotice(`${selectedInvites.length - printable.length} uitnodigingen zonder verwachte school of groep zijn niet afgedrukt.`);
    const popup = window.open("", "_blank", "width=1050,height=800");
    if (!popup) { setError("Het afdrukvenster is geblokkeerd. Sta pop-ups voor deze app toe en probeer opnieuw."); return; }
    const escape = (value: string) => value.replace(/[&<>\"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" })[char]!);
    const labels = printable.map((invite) => {
      const child = invite.children;
      const assignedClass = enrollmentStats.find((item) => item.child_id === invite.child_id)?.class_id;
      const groupClassName = classes.find((item) => item.id === assignedClass)?.display_name ?? (invite.expected_grade ? `groep ${invite.expected_grade}` : "[groep]");
      const content = [child ? `${child.first_name} ${child.last_name}` : "Kind", child?.street_address ?? "", `${child?.postal_code ?? ""} ${child?.city ?? ""}`.trim(), `Op ${activeSeason ? dateLabel(invitationStartDate || activeSeason.start_date) : "[datum]"} begint de zondagsschool weer. Je wordt om 14.30 uur verwacht in ${invite.schools?.name ?? "[school]"}, in ${groupClassName}.`];
      return `<article class="label"><strong>${escape(content[0])}</strong><span>${escape(content[1])}</span><span>${escape(content[2])}</span><p>${escape(content[3])}</p></article>`;
    }).join("");
    popup.document.open();
    popup.document.write(`<!doctype html><html lang="nl"><head><meta charset="utf-8"><title>Uitnodigingslabels ${escape(activeSeason?.name ?? "")}</title><style>@page{size:A4 portrait;margin:15.1mm 7.2mm 0}*{box-sizing:border-box}body{margin:0;color:#111;font:8pt Arial,sans-serif}.sheet{display:grid;grid-template-columns:repeat(3,63.5mm);grid-auto-rows:38.1mm;column-gap:2.5mm;row-gap:0;width:195.5mm}.label{height:38.1mm;padding:3mm 3.5mm;overflow:hidden;display:flex;flex-direction:column;gap:1mm;break-inside:avoid}.label strong{font-size:10pt}.label p{font-size:7pt;line-height:1.2;margin:1mm 0 0}</style></head><body><main class="sheet">${labels}</main><script>window.onload=()=>{window.focus();window.print()}</script></body></html>`);
    popup.document.close();
  }

  async function saveInvitationStartDate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeSeason || !invitationStartDate) return;
    setBusy(true); setError(""); setNotice("");
    const { error: saveError } = await supabase.from("seasons").update({ invitation_start_date: invitationStartDate }).eq("id", activeSeason.id);
    if (saveError) setError(saveError.message);
    else {
      onSeasonUpdate(activeSeason.id, { invitation_start_date: invitationStartDate });
      setNotice("De uitnodigingsdatum is opgeslagen.");
    }
    setBusy(false);
  }

  async function generateDuties() {
    if (!activeSeason) return;
    setBusy(true); setError(""); setNotice("");
    const { data, error: scheduleError } = await supabase.rpc("schedule_teacher_duties_for_season", { p_season_id: activeSeason.id });
    if (scheduleError) setError(scheduleError.message);
    else {
      const result = Array.isArray(data) ? data[0] as { inserted_count?: number; skipped_classes?: string[] } | undefined : undefined;
      const skipped = result?.skipped_classes ?? [];
      setNotice(`${result?.inserted_count ?? 0} taakregels ingepland voor de resterende zondagen van het seizoen.${skipped.length ? ` Overgeslagen omdat er minder dan twee leerkrachten zijn gekoppeld: ${skipped.join(", ")}.` : " Alle klassen met minimaal twee toegewezen leerkrachten zijn opgenomen."}`);
    }
    await reload(); setBusy(false);
  }

  async function saveLink(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await run(() => supabase.from("external_links").insert({ title: linkForm.title.trim(), url: linkForm.url.trim(), description: linkForm.description.trim() || null }), "De link is toegevoegd.");
    setLinkForm({ title: "", url: "https://", description: "" });
  }

  async function saveMaterial(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeSeason) return;
    await run(() => supabase.from("lesson_materials").upsert({ season_id: activeSeason.id, sunday_id: materialForm.sunday_id, class_id: materialForm.class_id, title: materialForm.title.trim(), web_url: materialForm.web_url.trim() }, { onConflict: "sunday_id,class_id" }), "Het lesmateriaal is opgeslagen.");
    setMaterialForm((current) => ({ ...current, title: "", web_url: "https://" }));
  }

  async function saveSeasonMaterials(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeSeason) return;
    const ranges = [
      { grade_from: 3, grade_to: 4, title: "Lesmateriaal groepen 3 en 4", key: "3-4" },
      { grade_from: 5, grade_to: 6, title: "Lesmateriaal groepen 5 en 6", key: "5-6" },
      { grade_from: 7, grade_to: 8, title: "Lesmateriaal groepen 7 en 8", key: "7-8" },
    ];
    const missing = ranges.find((item) => !seasonMaterialUrls[item.key]?.trim());
    if (missing) { setError(`Vul de OneDrive-link voor groep ${missing.key} in.`); return; }
    await run(() => supabase.from("season_lesson_materials").upsert(ranges.map((item) => ({ season_id: activeSeason.id, grade_from: item.grade_from, grade_to: item.grade_to, title: item.title, web_url: seasonMaterialUrls[item.key].trim() })), { onConflict: "season_id,grade_from,grade_to" }), "De seizoensmappen voor lesmateriaal zijn opgeslagen.");
  }

  const selectedInvites = invites.filter((invite) => invitationGroup === "all" || String(invite.expected_grade ?? "") === invitationGroup);
  const dutyPreview = useMemo(() => {
    if (!activeSeason) return [] as DutyPreviewRow[];
    const today = new Date();
    const todayString = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const upcomingSundays = sundays.filter((item) => item.sunday_type === "sunday_school" && item.sunday_date >= todayString);
    const result: DutyPreviewRow[] = [];
    const rosterByClass = new Map<string, string[]>();
    for (const assignment of [...contactAssignments].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
      if (assignment.teacher_contacts?.full_name) rosterByClass.set(assignment.class_id, [...(rosterByClass.get(assignment.class_id) ?? []), assignment.teacher_contacts.full_name]);
    }
    for (const school of schools) {
      const schoolClasses = classes.filter((item) => item.school_id === school.id && item.grade >= 3 && item.grade <= 8).sort((a, b) => a.grade - b.grade || a.display_name.localeCompare(b.display_name, "nl-NL"));
      if (!schoolClasses.length) continue;
      let classIndex = 0;
      let rotationIndex = 0;
      const schoolSundays = sundays.filter((item) => item.sunday_type === "sunday_school").sort((a, b) => a.sunday_date.localeCompare(b.sunday_date));
      const firstUpcomingIndex = schoolSundays.findIndex((item) => item.sunday_date >= todayString);
      const consideredSundays = firstUpcomingIndex < 0 ? [] : schoolSundays.slice(0, firstUpcomingIndex + upcomingSundays.length);
      for (const sunday of consideredSundays.filter((item) => item.sunday_date < todayString)) {
        const pair = duties.filter((item) => item.sunday_id === sunday.id && item.school_id === school.id);
        if (!pair.length) continue;
        const index = schoolClasses.findIndex((item) => item.id === pair[0].class_id);
        if (index < 0) continue;
        if (pair.length !== 2 || !pair.every((item) => item.is_completed)) {
          classIndex = index;
          rotationIndex = pair[0].rotation_index ?? 0;
          break;
        }
        const next = nextDutyRotation(schoolClasses, index, pair[0].rotation_index ?? 0, (rosterByClass.get(pair[0].class_id) ?? []).length);
        classIndex = next.classIndex;
        rotationIndex = next.rotationIndex;
      }
      for (const sunday of upcomingSundays) {
        const existing = duties.filter((item) => item.sunday_id === sunday.id && item.school_id === school.id);
        const existingClass = existing.length ? schoolClasses.find((item) => item.id === existing[0].class_id) : null;
        const classRow = existingClass ?? schoolClasses[classIndex % schoolClasses.length];
        if (existing.length) rotationIndex = existing[0].rotation_index ?? 0;
        const assignedContacts = rosterByClass.get(classRow.id) ?? [];
        const playground = existing.find((item) => item.duty === "playground");
        const consistory = existing.find((item) => item.duty === "consistory");
        result.push({
          sunday, school, classRow,
          playgroundTeacher: playground?.assigned_teacher_name ?? playground?.profiles?.full_name ?? assignedContacts[rotationIndex % Math.max(assignedContacts.length, 1)] ?? "Leerkracht nog niet gekoppeld",
          consistoryTeacher: consistory?.assigned_teacher_name ?? consistory?.profiles?.full_name ?? assignedContacts[(rotationIndex + 1) % Math.max(assignedContacts.length, 1)] ?? "Leerkracht nog niet gekoppeld",
          confirmed: existing.length === 2,
          playgroundDone: Boolean(playground?.is_completed),
          consistoryDone: Boolean(consistory?.is_completed),
        });
        // Forecast each next rotation position assuming both tasks are completed.
        const currentClassIndex = schoolClasses.findIndex((item) => item.id === classRow.id);
        const next = nextDutyRotation(schoolClasses, currentClassIndex, rotationIndex, assignedContacts.length);
        classIndex = next.classIndex;
        rotationIndex = next.rotationIndex;
      }
    }
    return result.sort((a, b) => a.sunday.sunday_date.localeCompare(b.sunday.sunday_date) || a.school.name.localeCompare(b.school.name, "nl-NL"));
  }, [activeSeason?.id, classes, contactAssignments, duties, schools, sundays]);
  const turnoutFor = (grade?: number) => {
    const invited = invites.filter((item) => grade === undefined || item.expected_grade === grade).length;
    const enrolled = enrollmentStats.filter((item) => grade === undefined || item.actual_grade === grade).length;
    return { invited, enrolled, percent: invited ? Math.round(enrolled / invited * 100) : 0 };
  };
  const assignedContactIds = new Set(board.flatMap((item) => item.teacher_contact_id ? [item.teacher_contact_id] : []));
  const missingInvitationSchoolCount = invites.filter((invite) => !invite.school_id).length;

  return <>
    <div className="admin-tabs program-tabs">{(["Uitnodigingen", "Kalender", "Taken", "Lesmateriaal", "Links", "Bestuur"] as const).map((item) => <button key={item} className={`button ${panel === item ? "primary" : "secondary"}`} onClick={() => { setPanel(item); setNotice(""); setError(""); }}>{item}</button>)}</div>
    {error && <div className="connected-notice error" role="alert">{error}</div>}{notice && <div className="connected-notice success" role="status">{notice}</div>}
    {panel === "Uitnodigingen" && <>
      <section className="panel admin-panel"><div className="panel-heading"><div><div className="panel-kicker">AVERY L7160 · {activeSeason?.name ?? "GEEN ACTIEF SEIZOEN"}</div><h2>Jaarlijkse uitnodigingen</h2></div><button className="button secondary" disabled={busy || !activeSeason} onClick={() => void printInvites()}><Printer size={15}/> Print geselecteerde labels</button></div><p className="admin-help">Elk label bevat naam, adres, woonplaats, uitnodigingsdatum, school en verwachte groep. De indeling volgt straat + leeftijd op 30 september.</p><form className="program-toolbar" onSubmit={(event) => void saveInvitationStartDate(event)}><label>Datum op uitnodiging<input type="date" value={invitationStartDate} required disabled={!activeSeason || busy} onChange={(event) => setInvitationStartDate(event.target.value)}/></label><button className="button secondary" disabled={busy || !activeSeason}>Datum opslaan</button></form><div className="program-toolbar"><button className="button primary" disabled={busy || !activeSeason} onClick={() => void generateInvites()}>{busy ? "Bezig…" : "Uitnodigingen genereren"}</button><label>Print selectie<select value={invitationGroup} onChange={(event) => setInvitationGroup(event.target.value)}><option value="all">Alle verwachte groepen</option>{[3,4,5,6,7,8].map((grade) => <option key={grade} value={String(grade)}>Groep {grade}</option>)}</select></label><span>{selectedInvites.length} labels · {invites.length} in seizoen</span></div>{missingInvitationSchoolCount > 0 && <p className="admin-help">{missingInvitationSchoolCount} kinderen hebben nog geen verwachte school. Wijs eerst hun straat toe bij Organisatie en genereer de uitnodigingen opnieuw.</p>}<h3 className="program-subheading">Opkomst op basis van uitnodigingen</h3><div className="program-stats-grid">{[{ title: "Totaal", ...turnoutFor() }, ...[3,4,5,6,7,8].map((grade) => ({ title: `Groep ${grade}`, ...turnoutFor(grade) }))].map((row) => <div className="program-stat" key={row.title}><small>{row.title}</small><b>{row.enrolled} / {row.invited}</b><span>{row.percent}% ingedeeld</span></div>)}</div><p className="admin-help">In de teller staan de ingedeelde kinderen; de noemer is het aantal uitgenodigde kinderen.</p></section>
    </>}
    {panel === "Kalender" && <section className="panel admin-panel"><div className="panel-heading"><div><div className="panel-kicker">GEDEELDE KALENDER · {activeSeason?.name ?? "GEEN ACTIEF SEIZOEN"}</div><h2>Seizoenskalender plannen</h2></div><CalendarDays size={19}/></div>{activeSeason ? <><p className="admin-help">De actieve periode loopt vanaf de laatste zondag van september tot en met Pinksterzondag. Beide scholen gebruiken dezelfde kalender. Pinksteren wordt als gezamenlijke afscheidsdienst van groep 8 gemarkeerd.</p><form className="program-toolbar" onSubmit={(event) => { event.preventDefault(); void makeCalendar(); }}><label>Vanaf<input type="date" value={calendarRange.start || getLastSundayOfSeptember(Number(activeSeason.start_date.slice(0, 4)))} onChange={(event) => setCalendarRange({ ...calendarRange, start: event.target.value })}/></label><label>Tot en met<input type="date" value={calendarRange.end || getPentecost(Number(activeSeason.start_date.slice(0, 4)) + 1)} onChange={(event) => setCalendarRange({ ...calendarRange, end: event.target.value })}/></label><button className="button primary" disabled={busy}>{busy ? "Kalender maken…" : "Zondagen toevoegen"}</button><span>{sundays.length} datums ingepland</span></form><section className="calendar-activity-form"><h3>Extra datum of activiteit</h3><p className="admin-help">Voeg bijvoorbeeld een viering, uitje, bijeenkomst of vergadering toe. Deze items verschijnen in de kalender voor leerkrachten en tellen niet mee voor presentie of taken.</p><form className="program-toolbar" onSubmit={(event) => void addCalendarActivity(event)}><label>Datum<input type="date" required value={activityForm.date} onChange={(event) => setActivityForm({ ...activityForm, date: event.target.value })}/></label><label>Soort<select value={activityForm.type} onChange={(event) => setActivityForm({ ...activityForm, type: event.target.value })}><option value="other_activity">Activiteit</option><option value="meeting">Vergadering</option></select></label><label>{activityForm.type === "meeting" ? "Omschrijving (optioneel)" : "Activiteit"}<input required={activityForm.type !== "meeting"} maxLength={160} value={activityForm.title} onChange={(event) => setActivityForm({ ...activityForm, title: event.target.value })} placeholder={activityForm.type === "meeting" ? "Bijv. leerkrachtenoverleg" : "Bijv. startdienst of uitje"}/></label><button className="button secondary" disabled={busy || (activityForm.type !== "meeting" && !activityForm.title.trim())}><Plus size={15}/> {activityForm.type === "meeting" ? "Vergadering toevoegen" : "Activiteit toevoegen"}</button></form></section><ul className="admin-list">{sundays.map((item) => <li key={item.id}><div><b>{dateLabel(item.sunday_date)} · {item.title ?? ({ sunday_school: "Zondagsschool", no_sunday_school: "Geen zondagsschool", joint_service: "Gezamenlijke dienst", farewell_service: "Afscheidsdienst groep 8", other_activity: "Activiteit", meeting: "Vergadering" } as Record<string, string>)[item.sunday_type]}</b></div><label className="calendar-type-select"><span className="sr-only">Type van {item.sunday_date}</span><select value={item.sunday_type} disabled={busy} onChange={(event) => void run(() => supabase.from("season_sundays").update({ sunday_type: event.target.value, title: event.target.value === "farewell_service" ? "Gezamenlijke afscheidsdienst groep 8" : item.title }).eq("id", item.id), "Kalender bijgewerkt.")}><option value="sunday_school">Zondagsschool</option><option value="no_sunday_school">Geen zondagsschool</option><option value="joint_service">Gezamenlijke kerkdienst</option><option value="farewell_service">Afscheidsdienst groep 8</option><option value="other_activity">Activiteit</option><option value="meeting">Vergadering</option></select></label></li>)}</ul></> : <p className="no-candidates">Maak eerst een seizoen aan en activeer dit.</p>}</section>}
    {panel === "Taken" && <section className="panel admin-panel"><div className="panel-heading"><div><div className="panel-kicker">PLEINWACHT → CONSISTORIEDIENST · {dutyPreview.length} SCHOOLWEEKBEURTEN</div><h2>Volledig opdrachtenoverzicht</h2></div></div><p className="admin-help">Hier staan alle komende zondagschoolbeurten voor beide scholen met groep en leerkrachten. “Verwacht” is een vooruitblik op basis van de groepsvolgorde, als taken op tijd worden afgerond; “Vastgelegd” komt uit de taakregistratie. Dezelfde klas blijft aan de beurt totdat alle leerkrachten in de rotatie zijn geweest; de taken wisselen per zondag.</p><button className="button primary" disabled={busy || !activeSeason} onClick={() => void generateDuties()}>{busy ? "Verdelen…" : "Seizoensplanning maken / bijwerken"}</button><ul className="admin-list duty-preview-list">{dutyPreview.map((row) => <li key={`${row.sunday.id}-${row.school.id}`}><div><b>{dateLabel(row.sunday.sunday_date)} · {row.school.name} · {row.classRow.display_name}</b><small>Pleinwacht: {row.playgroundTeacher}{row.confirmed ? ` · ${row.playgroundDone ? "uitgevoerd" : "open"}` : ""}</small><small>Consistoriedienst: {row.consistoryTeacher}{row.confirmed ? ` · ${row.consistoryDone ? "uitgevoerd" : "open"}` : ""}</small></div><span className="member-status">{row.confirmed ? "Vastgelegd" : "Verwacht"}</span></li>)}</ul>{!dutyPreview.length && <p className="no-candidates">Er zijn geen komende zondagsschoolzondagen. Controleer de seizoenskalender.</p>}{contactAssignments.length < classes.length && <p className="admin-help">Niet alle groepen hebben leerkrachten gekoppeld. Koppel ze eerst bij Leerkrachten; zonder leerkrachtaccounts kan een taak nog niet als uitgevoerd worden afgevinkt.</p>}</section>}
    {panel === "Lesmateriaal" && <div className="admin-grid"><section className="panel admin-panel season-material-panel"><div className="panel-heading"><div><div className="panel-kicker">ONEDRIVE · {activeSeason?.name ?? "GEEN ACTIEF SEIZOEN"}</div><h2>Lesmateriaal voor het hele seizoen</h2></div></div><p className="admin-help">Leerkrachten zien automatisch de map voor de groep van hun klas.</p><form className="admin-form" onSubmit={(event) => void saveSeasonMaterials(event)}><label>Alle groepen 3 en 4<input type="url" required value={seasonMaterialUrls["3-4"]} onChange={(event) => setSeasonMaterialUrls({ ...seasonMaterialUrls, "3-4": event.target.value })}/></label><label>Alle groepen 5 en 6<input type="url" required value={seasonMaterialUrls["5-6"]} onChange={(event) => setSeasonMaterialUrls({ ...seasonMaterialUrls, "5-6": event.target.value })}/></label><label>Alle groepen 7 en 8<input type="url" required value={seasonMaterialUrls["7-8"]} onChange={(event) => setSeasonMaterialUrls({ ...seasonMaterialUrls, "7-8": event.target.value })}/></label><button className="button primary" disabled={busy}>Seizoensmappen opslaan</button></form></section><section className="panel admin-panel"><div className="panel-heading"><div><div className="panel-kicker">EXTRA MATERIAAL</div><h2>Materiaal per zondag en groep</h2></div></div><p className="admin-help">Voeg hier een specifieke map of een lesbestand toe dat voorrang heeft naast de vaste seizoensmap.</p><form className="admin-form" onSubmit={(event) => void saveMaterial(event)}><label>Zondag<select required value={materialForm.sunday_id} onChange={(event) => setMaterialForm({ ...materialForm, sunday_id: event.target.value })}><option value="">Kies zondag</option>{sundays.map((item) => <option key={item.id} value={item.id}>{dateLabel(item.sunday_date)} · {item.title ?? item.sunday_type}</option>)}</select></label><label>Groep<select required value={materialForm.class_id} onChange={(event) => setMaterialForm({ ...materialForm, class_id: event.target.value })}><option value="">Kies groep</option>{classes.map((item) => <option key={item.id} value={item.id}>{item.display_name} · {item.schools?.name}</option>)}</select></label><label>Titel<input required value={materialForm.title} onChange={(event) => setMaterialForm({ ...materialForm, title: event.target.value })}/></label><label>OneDrive-link<input type="url" required value={materialForm.web_url} onChange={(event) => setMaterialForm({ ...materialForm, web_url: event.target.value })}/></label><button className="button primary" disabled={busy}><Plus size={15}/> Materiaal opslaan</button></form></section><section className="panel admin-panel"><div className="panel-heading"><div><div className="panel-kicker">MATERIAAL PER ZONDAG · {materials.length}</div><h2>Extra materialen</h2></div></div><ul className="admin-list">{materials.map((item) => <li key={item.id}><div><b>{item.title}</b><small>{sundays.find((day) => day.id === item.sunday_id)?.sunday_date} · {classes.find((klass) => klass.id === item.class_id)?.display_name}</small></div>{item.web_url && <a className="text-button" href={item.web_url} target="_blank" rel="noreferrer"><ExternalLink size={13}/> Openen</a>}</li>)}</ul></section></div>}
    {panel === "Links" && <div className="admin-grid"><section className="panel admin-panel"><div className="panel-heading"><div><div className="panel-kicker">EXTERNE INFORMATIE</div><h2>Verwijzing toevoegen</h2></div></div><form className="admin-form" onSubmit={(event) => void saveLink(event)}><label>Titel<input required value={linkForm.title} onChange={(event) => setLinkForm({ ...linkForm, title: event.target.value })}/></label><label>Webadres<input type="url" required value={linkForm.url} onChange={(event) => setLinkForm({ ...linkForm, url: event.target.value })}/></label><label>Toelichting<input value={linkForm.description} onChange={(event) => setLinkForm({ ...linkForm, description: event.target.value })}/></label><button className="button primary" disabled={busy}><Plus size={15}/> Link opslaan</button></form></section><section className="panel admin-panel"><div className="panel-heading"><div><div className="panel-kicker">LINKS · {links.length}</div><h2>Verwijzingen</h2></div></div><ul className="admin-list">{links.map((link) => <li key={link.id}><div><b>{link.title}</b><small>{link.description ?? link.url}</small></div><button className="text-button admin-delete" disabled={busy} onClick={() => void run(() => supabase.from("external_links").delete().eq("id", link.id), "De verwijzing is verwijderd.")}><Trash2 size={13}/> Verwijderen</button></li>)}</ul>{!links.length && <p className="no-candidates">Er zijn nog geen externe links toegevoegd.</p>}</section></div>}
    {panel === "Bestuur" && <section className="panel admin-panel"><div className="panel-heading"><div><div className="panel-kicker">BESTUUR ZONDAGSSCHOOL</div><h2>Bestuursleden kiezen</h2></div></div><p className="admin-help">Je kunt iedere leerkracht uit de contactlijst kiezen, ook als die nog geen account heeft.</p><form className="program-toolbar" onSubmit={(event) => { event.preventDefault(); const contact = teacherContacts.find((item) => item.id === boardTeacher); if (!contact) return; void run(() => supabase.from("board_members").insert({ teacher_id: contact.profile_id, teacher_contact_id: contact.id, full_name: contact.full_name, mobile_phone: contact.phone_number, position: null, sort_order: board.length }), "Bestuurslid toegevoegd.").then(() => setBoardTeacher("")); }}><label>Leerkracht<select value={boardTeacher} onChange={(event) => setBoardTeacher(event.target.value)}><option value="">Kies leerkracht</option>{teacherContacts.filter((item) => !assignedContactIds.has(item.id) && !(item.profile_id && board.some((member) => member.teacher_id === item.profile_id))).map((item) => <option key={item.id} value={item.id}>{item.full_name}{item.profile_id ? " · account gekoppeld" : " · account volgt later"}</option>)}</select></label><button className="button primary" disabled={busy || !boardTeacher}><Plus size={15}/> Aan bestuur toevoegen</button></form><ul className="admin-list">{board.map((item) => <li key={item.id}><div><b>{item.full_name ?? "Leerkracht"}</b>{item.position && <small>{item.position}</small>}</div><button className="text-button admin-delete" disabled={busy} onClick={() => void run(() => supabase.from("board_members").delete().eq("id", item.id), "Bestuurslid verwijderd.")}><Trash2 size={13}/> Verwijderen</button></li>)}</ul>{!board.length && <p className="no-candidates">Het bestuur is nog niet ingesteld.</p>}</section>}
  </>;
}

function getPentecost(year: number) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  const easter = new Date(year, month - 1, day, 12); easter.setDate(easter.getDate() + 49);
  return `${easter.getFullYear()}-${String(easter.getMonth() + 1).padStart(2, "0")}-${String(easter.getDate()).padStart(2, "0")}`;
}

function getLastSundayOfSeptember(year: number) {
  const last = new Date(year, 8, 30, 12);
  last.setDate(last.getDate() - last.getDay());
  return `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, "0")}-${String(last.getDate()).padStart(2, "0")}`;
}

function getFirstSundayOfSeptember(year: number) {
  const first = new Date(year, 8, 1, 12);
  first.setDate(first.getDate() + (7 - first.getDay()) % 7);
  return `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, "0")}-${String(first.getDate()).padStart(2, "0")}`;
}

