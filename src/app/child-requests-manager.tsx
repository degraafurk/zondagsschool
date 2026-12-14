"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type ChildRequest = {
  id: string;
  requested_by: string;
  class_id: string;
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
  note: string | null;
  status: "pending" | "approved" | "rejected";
  child_id: string | null;
  created_at: string;
  classes: { display_name: string } | null;
  profiles: { full_name: string } | null;
  streets: { name: string } | null;
};

type ExistingChild = { id: string; first_name: string; last_name: string; birth_date: string };

function formatDate(date: string) {
  const [year, month, day] = date.split("-");
  return `${day}-${month}-${year}`;
}

export default function ChildRequestsManager({ profileId, children, childrenLoading, onUpdated }: {
  profileId: string;
  children: ExistingChild[];
  childrenLoading: boolean;
  onUpdated: () => Promise<void>;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [requests, setRequests] = useState<ChildRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const reload = useCallback(async () => {
    setLoading(true);
    const { data, error: requestError } = await supabase
      .from("child_requests")
      .select("id,requested_by,class_id,first_name,last_name,street_address,postal_code,city,birth_date,phone_number,street_id,congregation_member,source_note,note,status,child_id,created_at,classes(display_name),profiles!child_requests_requested_by_fkey(full_name),streets(name)")
      .order("created_at", { ascending: false });
    if (requestError) setError(`Aanvragen laden is niet gelukt: ${requestError.message}`);
    else { setRequests((data ?? []) as unknown as ChildRequest[]); setError(""); }
    setLoading(false);
  }, [supabase]);

  useEffect(() => { void reload(); }, [reload]);

  async function approve(request: ChildRequest) {
    setError("");
    setNotice("");
    setBusyId(request.id);
    const existing = children.find((child) => child.birth_date === request.birth_date
      && child.first_name.trim().toLocaleLowerCase("nl-NL") === request.first_name.trim().toLocaleLowerCase("nl-NL")
      && child.last_name.trim().toLocaleLowerCase("nl-NL") === request.last_name.trim().toLocaleLowerCase("nl-NL"));
    if (existing) {
      const shouldLink = window.confirm(`Er staat al een kind met deze naam en geboortedatum in de database. Koppel de aanvraag aan dit bestaande kind?`);
      if (!shouldLink) { setBusyId(null); return; }
      const { data: linkedRequest, error: linkError } = await supabase.from("child_requests").update({
        status: "approved",
        child_id: existing.id,
        reviewed_by: profileId,
        reviewed_at: new Date().toISOString(),
      }).eq("id", request.id).eq("status", "pending").select("id").maybeSingle();
      if (linkError) setError(`Aanvraag koppelen is niet gelukt: ${linkError.message}`);
      else if (!linkedRequest) setError("Deze aanvraag is inmiddels afgehandeld. Vernieuw het overzicht.");
      else setNotice(`De aanvraag is gekoppeld aan ${existing.first_name} ${existing.last_name}.`);
    } else {
      const { error: approvalError } = await supabase.rpc("approve_child_request", { p_request_id: request.id });
      if (approvalError) setError(`Kind toevoegen is niet gelukt: ${approvalError.message}`);
      else setNotice(`${request.first_name} ${request.last_name} is aan de kinddatabase toegevoegd.`);
    }
    setBusyId(null);
    await Promise.all([reload(), onUpdated()]);
  }

  async function reject(request: ChildRequest) {
    setError("");
    setNotice("");
    setBusyId(request.id);
    const { data: rejectedRequest, error: rejectError } = await supabase.from("child_requests").update({
      status: "rejected",
      reviewed_by: profileId,
      reviewed_at: new Date().toISOString(),
    }).eq("id", request.id).eq("status", "pending").select("id").maybeSingle();
    if (rejectError) setError(`Aanvraag afwijzen is niet gelukt: ${rejectError.message}`);
    else if (!rejectedRequest) setError("Deze aanvraag is inmiddels afgehandeld. Vernieuw het overzicht.");
    else setNotice(`De aanvraag voor ${request.first_name} ${request.last_name} is afgewezen.`);
    setBusyId(null);
    await reload();
  }

  const pendingCount = requests.filter((request) => request.status === "pending").length;

  return <section className="panel admin-panel child-requests-panel">
    <div className="panel-heading"><div><div className="panel-kicker">AANVRAGEN · {pendingCount} OPENSTAAND</div><h2>Nieuwe kinderen aangevraagd</h2></div></div>
    <p className="admin-help">Leerkrachten kunnen een ontbrekend kind aanvragen. Voeg het na controle toe aan de kinddatabase; daarna kan de leerkracht het kind zelf in de klas opnemen.</p>
    {notice && <div className="connected-notice success">{notice}</div>}
    {error && <div className="connected-notice error" role="alert">{error}</div>}
    {loading ? <p className="no-candidates">Aanvragen laden…</p> : requests.length ? <ul className="admin-list child-request-list">{requests.map((request) => <li key={request.id}>
      <div className="child-request-info">
        <b>{request.first_name} {request.last_name}</b>
        <small>{request.street_address} · {request.postal_code} {request.city}{request.streets?.name ? ` · ${request.streets.name}` : ""}</small>
        <small>Geboren {formatDate(request.birth_date)} · {request.classes?.display_name ?? "Klas verwijderd"} · aangevraagd door {request.profiles?.full_name ?? "Leerkracht"}</small>
        {request.phone_number && <small>Mobiel: {request.phone_number}</small>}
        <small>{request.congregation_member ? "Lid van GKU-PKN" : `Andere gemeente: ${request.source_note ?? "niet vermeld"}`}{request.note ? ` · ${request.note}` : ""}</small>
      </div>
      {request.status === "pending" ? <div className="child-request-actions">
        <button className="button primary small" disabled={busyId !== null || childrenLoading} onClick={() => void approve(request)}><Check size={14}/>{busyId === request.id ? "Bezig…" : childrenLoading ? "Kinderen laden…" : "Kind toevoegen"}</button>
        <button className="button secondary small" disabled={busyId !== null} onClick={() => void reject(request)}><X size={14}/> Afwijzen</button>
      </div> : <span className={`member-status ${request.status === "rejected" ? "request-rejected" : ""}`}>{request.status === "approved" ? "Afgehandeld" : "Afgewezen"}</span>}
    </li>)}</ul> : <p className="no-candidates">Er zijn geen aanvragen.</p>}
  </section>;
}
