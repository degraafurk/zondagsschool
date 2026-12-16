"use client";

import { useEffect, useMemo, useState } from "react";
import { ExternalLink, MessageCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Props = { profileId: string; classId: string; classGrade: number; seasonId: string; seasonStartDate: string };
type Sunday = { id: string; sunday_date: string; sunday_type: string; title: string | null };
type Material = { id: string; sunday_id: string; class_id: string; title: string; web_url: string | null };
type SeasonMaterial = { id: string; grade_from: number; grade_to: number; title: string; web_url: string };
type Duty = { id: string; sunday_id: string; duty: "playground" | "consistory"; is_completed: boolean; class_id: string; school_id: string; teacher_id: string | null; assigned_teacher_name: string | null; classes: { display_name: string } | null; schools: { name: string } | null };
type ForecastRow = { school_id: string; school_name: string; grade: number; expected_children: number };

const views = ["Kalender", "Taken", "Lesmateriaal", "Links", "Bestuur", "Leerkrachten", "Statistieken", "Voorspelling"] as const;
type View = typeof views[number];
function whatsappNumber(phone: string) { const digits = phone.replace(/\D/g, ""); return digits.startsWith("00") ? digits.slice(2) : digits.startsWith("0") ? `31${digits.slice(1)}` : digits; }
function localDateString() {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  return `${today.getFullYear()}-${month}-${day}`;
}

export default function TeacherPrograms({ profileId, classId, classGrade, seasonId, seasonStartDate }: Props) {
  const supabase = useMemo(() => createClient(), []);
  const [view, setView] = useState<View>("Kalender");
  const [sundays, setSundays] = useState<Sunday[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [seasonMaterials, setSeasonMaterials] = useState<SeasonMaterial[]>([]);
  const [duties, setDuties] = useState<Duty[]>([]);
  const [links, setLinks] = useState<Array<{ id: string; title: string; url: string; description: string | null }>>([]);
  const [board, setBoard] = useState<Array<{ id: string; teacher_id: string | null; teacher_contact_id: string | null; full_name: string | null; mobile_phone: string | null; position: string | null }>>([]);
  const [people, setPeople] = useState<Array<{ id: string; full_name: string; mobile_phone: string | null }>>([]);
  const [rosterIds, setRosterIds] = useState<string[]>([]);
  const [rosterNames, setRosterNames] = useState<Record<string, string>>({});
  const [attendanceTotals, setAttendanceTotals] = useState<Record<string, number>>({});
  const [canViewForecast, setCanViewForecast] = useState(false);
  const [forecastRows, setForecastRows] = useState<ForecastRow[]>([]);
  const [forecastLoading, setForecastLoading] = useState(false);
  const [forecastError, setForecastError] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    const [calendarResult, materialResult, seasonMaterialResult, dutyResult, linkResult, boardResult, staffResult, enrollmentResult, forecastAccessResult] = await Promise.all([
      supabase.from("season_sundays").select("id,sunday_date,sunday_type,title").eq("season_id", seasonId).order("sunday_date"),
      supabase.from("lesson_materials").select("id,sunday_id,class_id,title,web_url").eq("season_id", seasonId).eq("class_id", classId),
      supabase.from("season_lesson_materials").select("id,grade_from,grade_to,title,web_url").eq("season_id", seasonId),
      supabase.from("teacher_duties").select("id,sunday_id,duty,is_completed,class_id,school_id,teacher_id,assigned_teacher_name,classes(display_name),schools(name)").eq("season_id", seasonId).eq("class_id", classId).order("sunday_id"),
      supabase.from("external_links").select("id,title,url,description").order("sort_order").order("title"),
      supabase.from("board_members").select("id,teacher_id,teacher_contact_id,full_name,mobile_phone,position").order("sort_order"),
      supabase.from("teacher_directory").select("id,full_name,mobile_phone").order("full_name"),
      supabase.from("enrollments").select("id,child_id").eq("season_id", seasonId).eq("class_id", classId),
      supabase.rpc("can_view_new_season_forecast"),
    ]);
    setSundays((calendarResult.data ?? []) as Sunday[]);
    setMaterials((materialResult.data ?? []) as Material[]);
    setSeasonMaterials((seasonMaterialResult.data ?? []) as SeasonMaterial[]);
    setDuties((dutyResult.data ?? []) as unknown as Duty[]);
    setLinks((linkResult.data ?? []) as typeof links);
    setBoard((boardResult.data ?? []) as typeof board);
    setPeople((staffResult.data ?? []) as typeof people);
    const canForecast = forecastAccessResult.data === true;
    setCanViewForecast(canForecast);
    if (canForecast) {
      setForecastLoading(true);
      setForecastError("");
      const nextSeasonStart = new Date(`${seasonStartDate}T12:00:00`);
      nextSeasonStart.setFullYear(nextSeasonStart.getFullYear() + 1);
      const nextSeasonStartDate = `${nextSeasonStart.getFullYear()}-${String(nextSeasonStart.getMonth() + 1).padStart(2, "0")}-${String(nextSeasonStart.getDate()).padStart(2, "0")}`;
      const { data: forecast, error: forecastLoadError } = await supabase.rpc("forecast_new_season", { p_season_start_date: nextSeasonStartDate });
      if (forecastLoadError) { setForecastError(forecastLoadError.message); setForecastRows([]); }
      else setForecastRows((forecast ?? []) as ForecastRow[]);
      setForecastLoading(false);
    } else {
      setForecastRows([]);
      setForecastError("");
      setForecastLoading(false);
    }
    const enrollmentRows = enrollmentResult.data ?? [];
    setRosterIds(enrollmentRows.map((item) => item.id));
    if (enrollmentRows.length) {
      const { data: children } = await supabase.from("children").select("id,first_name,last_name").in("id", enrollmentRows.map((item) => item.child_id));
      const namesByChildId = Object.fromEntries((children ?? []).map((child) => [child.id, `${child.first_name} ${child.last_name}`]));
      setRosterNames(Object.fromEntries(enrollmentRows.map((item) => [item.id, namesByChildId[item.child_id] ?? "Naam niet beschikbaar"])));
    } else setRosterNames({});
    if (enrollmentRows.length) {
      const { data: records } = await supabase.from("attendance").select("enrollment_id,status").in("enrollment_id", enrollmentRows.map((item) => item.id));
      const totals: Record<string, number> = {};
      for (const record of records ?? []) if (record.status === "present") totals[record.enrollment_id] = (totals[record.enrollment_id] ?? 0) + 1;
      setAttendanceTotals(totals);
    } else setAttendanceTotals({});
  }

  useEffect(() => { void load(); }, [seasonId, classId, seasonStartDate]);

  async function completeDuty(duty: Duty) {
    setMessage("");
    const { error } = await supabase.from("teacher_duties").update({ is_completed: !duty.is_completed, completed_at: !duty.is_completed ? new Date().toISOString() : null }).eq("id", duty.id).eq("teacher_id", profileId);
    if (error) setMessage(error.message);
    else { setMessage("Taak bijgewerkt."); await load(); }
  }

  const classDuties = duties.filter((item) => item.class_id === classId).sort((a, b) => {
    const dateA = sundays.find((day) => day.id === a.sunday_id)?.sunday_date ?? "";
    const dateB = sundays.find((day) => day.id === b.sunday_id)?.sunday_date ?? "";
    return dateA.localeCompare(dateB) || (a.duty === b.duty ? 0 : a.duty === "playground" ? -1 : 1);
  });
  const pentecostDate = sundays.find((item) => item.sunday_type === "farewell_service")?.sunday_date;
  const upcomingSundays = sundays.filter((item) => item.sunday_date >= localDateString() && (!pentecostDate || item.sunday_date <= pentecostDate));
  const attendanceSum = Object.values(attendanceTotals).reduce((sum, value) => sum + value, 0);
  const forecastBySchool = Object.values(forecastRows.reduce<Record<string, { school_id: string; school_name: string; total: number; grades: ForecastRow[] }>>((groups, row) => {
    const group = groups[row.school_id] ?? { school_id: row.school_id, school_name: row.school_name, total: 0, grades: [] };
    group.total += row.expected_children;
    group.grades.push(row);
    groups[row.school_id] = group;
    return groups;
  }, {})).sort((a, b) => a.school_name.localeCompare(b.school_name, "nl-NL"));
  const forecastTotal = forecastRows.reduce((sum, row) => sum + row.expected_children, 0);
  const nextSeasonYear = Number(seasonStartDate.slice(0, 4)) + 1;
  const nextSeasonLabel = `${nextSeasonYear}–${nextSeasonYear + 1}`;

  return <section className="panel teacher-programs">
    <div className="panel-heading"><div><div className="panel-kicker">SEIZOEN · ZONDAGSSCHOOL</div><h2>Informatie voor leerkrachten</h2></div></div>
    <div className="admin-tabs teacher-program-tabs">{views.filter((item) => item !== "Voorspelling" || canViewForecast).map((item) => <button key={item} className={`button ${view === item ? "primary" : "secondary"}`} onClick={() => setView(item)}>{item}</button>)}</div>
    {message && <div className="connected-notice success">{message}</div>}
    {view === "Kalender" && <ul className="admin-list">{upcomingSundays.map((item) => <li key={item.id}><div><b>{new Date(`${item.sunday_date}T12:00:00`).toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long" })}</b><small>{item.title ?? ({ sunday_school: "Zondagsschool", no_sunday_school: "Geen zondagsschool", joint_service: "Gezamenlijke kerkdienst", farewell_service: "Gezamenlijke afscheidsdienst groep 8", other_activity: "Activiteit", meeting: "Vergadering" } as Record<string, string>)[item.sunday_type]}</small></div></li>)}{!upcomingSundays.length && <li>Er zijn geen komende datums ingepland.</li>}</ul>}
    {view === "Taken" && <ul className="admin-list">{classDuties.map((item) => { const precedingPlayground = item.duty !== "consistory" || classDuties.some((other) => other.sunday_id === item.sunday_id && other.class_id === item.class_id && other.duty === "playground" && other.is_completed); const canUpdate = item.teacher_id === profileId; return <li key={item.id}><div><b>{new Date(`${sundays.find((day) => day.id === item.sunday_id)?.sunday_date ?? "2026-01-04"}T12:00:00`).toLocaleDateString("nl-NL", { day: "numeric", month: "long" })} · {item.duty === "playground" ? "Pleinwacht" : "Consistoriedienst"}</b><small>{item.classes?.display_name} · {item.schools?.name} · {item.assigned_teacher_name ?? (canUpdate ? "Jij" : "Leerkracht")}</small></div>{canUpdate && <button className={`button ${item.is_completed ? "secondary" : "primary"} small`} disabled={item.is_completed || !precedingPlayground} onClick={() => void completeDuty(item)}>{item.is_completed ? "Uitgevoerd" : item.duty === "consistory" && !precedingPlayground ? "Na pleinwacht" : "Markeer uitgevoerd"}</button>}</li>; })}{!classDuties.length && <li><div><b>Er zijn nog geen taken ingepland voor jouw klas.</b><small>Beheerinrichting → Taken: de beheerder moet de seizoensplanning maken of bijwerken. Leerkrachten worden ingepland op basis van de klaskoppelingen.</small></div></li>}</ul>}
    {view === "Lesmateriaal" && <ul className="admin-list">{seasonMaterials.filter((item) => item.grade_from <= classGrade && item.grade_to >= classGrade).map((item) => <li key={`season-${item.id}`}><div><b>{item.title}</b><small>Vaste map voor het hele seizoen · groep {item.grade_from}–{item.grade_to}</small></div><a className="button secondary small" href={item.web_url} target="_blank" rel="noreferrer"><ExternalLink size={14}/> Open in OneDrive</a></li>)}{materials.map((item) => <li key={item.id}><div><b>{item.title}</b><small>{sundays.find((day) => day.id === item.sunday_id)?.sunday_date} · extra materiaal</small></div>{item.web_url && <a className="button secondary small" href={item.web_url} target="_blank" rel="noreferrer"><ExternalLink size={14}/> Open in OneDrive</a>}</li>)}{!seasonMaterials.some((item) => item.grade_from <= classGrade && item.grade_to >= classGrade) && !materials.length && <li>Er is nog geen lesmateriaal voor deze groep ingepland.</li>}</ul>}
    {view === "Links" && <ul className="admin-list">{links.map((item) => <li key={item.id}><div><b>{item.title}</b><small>{item.description ?? item.url}</small></div><a className="button secondary small" href={item.url} target="_blank" rel="noreferrer"><ExternalLink size={14}/> Open link</a></li>)}{!links.length && <li>Er zijn nog geen verwijzingen toegevoegd.</li>}</ul>}
    {view === "Bestuur" && <ul className="admin-list">{board.map((item) => { const contact = people.find((person) => person.id === item.teacher_contact_id); const name = item.full_name ?? contact?.full_name ?? "Leerkracht"; const mobile = item.mobile_phone ?? contact?.mobile_phone ?? ""; const waNumber = mobile ? whatsappNumber(mobile) : ""; return <li key={item.id}><div><b>{name}</b><small>{item.position ?? "Bestuur zondagsschool"}{mobile ? ` · ${mobile}` : " · Mobiel nummer ontbreekt"}</small></div>{waNumber && <a className="button secondary small" href={`https://wa.me/${waNumber}`} target="_blank" rel="noreferrer"><MessageCircle size={14}/> WhatsApp</a>}</li>; })}{!board.length && <li>Het bestuur is nog niet ingesteld.</li>}</ul>}
    {view === "Leerkrachten" && <ul className="admin-list">{people.map((teacher) => { const waNumber = teacher.mobile_phone ? whatsappNumber(teacher.mobile_phone) : ""; return <li key={teacher.id}><div><b>{teacher.full_name}</b><small>{teacher.mobile_phone ?? "Mobiel nummer ontbreekt"}</small></div>{waNumber && <a className="button secondary small" href={`https://wa.me/${waNumber}`} target="_blank" rel="noreferrer"><MessageCircle size={14}/> WhatsApp</a>}</li>; })}{!people.length && <li>Er zijn geen actieve leerkrachten gevonden.</li>}</ul>}
    {view === "Statistieken" && <><div className="class-summary-grid"><div className="panel class-summary-card"><div><small>INGEDEELDE KINDEREN</small><h2>{rosterIds.length}</h2><span>In deze klas dit seizoen</span></div></div><div className="panel class-summary-card"><div><small>AANWEZIGHEIDSHISTORIE</small><h2>{attendanceSum}</h2><span>Geregistreerde aanwezigheid van de hele klas</span></div></div></div><ul className="admin-list">{rosterIds.map((id) => <li key={id}><b>{rosterNames[id]}</b><span>{attendanceTotals[id] ?? 0} keer aanwezig</span></li>)}</ul><p className="admin-help">De beheerder ziet de opkomstpercentages tegenover de uitgenodigde kinderen per groep en totaal.</p></>}
    {view === "Voorspelling" && canViewForecast && <section className="forecast-panel"><div className="panel-heading"><div><div className="panel-kicker">VERWACHTING · SEIZOEN {nextSeasonLabel}</div><h2>Voorspelling nieuw seizoen</h2></div><strong className="forecast-total">{forecastTotal} kinderen</strong></div><p className="admin-help">Verwachte groepen op basis van leeftijd op 30 september {nextSeasonYear}. Parallelklassen zoals 3a, 3b en 3c zijn samengevoegd tot groep 3. Kinderen die dit seizoen in groep 8 zitten, stromen uit en tellen niet mee. Kinderen zonder schoolindeling zijn niet meegeteld.</p>{forecastLoading ? <p className="admin-help">De voorspelling wordt berekend…</p> : forecastError ? <div className="connected-notice error" role="alert">De voorspelling kon niet worden geladen: {forecastError}</div> : <div className="forecast-school-grid">{forecastBySchool.map((school) => <div className="panel forecast-school-card" key={school.school_id}><div className="panel-heading"><h3>{school.school_name}</h3><span>{school.total} kinderen</span></div><ul className="admin-list">{school.grades.sort((a, b) => a.grade - b.grade).map((row) => <li key={row.grade}><b>Groep {row.grade}</b><span>{row.expected_children} {row.expected_children === 1 ? "kind" : "kinderen"}</span></li>)}</ul></div>)}{!forecastBySchool.length && <p className="no-candidates">Er zijn nog geen scholen of kinderen met een schoolindeling om mee te rekenen.</p>}</div>}</section>}
  </section>;
}

