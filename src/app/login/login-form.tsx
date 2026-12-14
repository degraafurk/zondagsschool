"use client";

import { FormEvent, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const supabase = createClient();
      const { data, error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (signInError) throw signInError;
      if (!data.session) throw new Error("De aanmelding heeft geen geldige sessie opgeleverd. Controleer het account bij de beheerder.");
      const statusResponse = await fetch("/api/auth-status", { cache: "no-store", credentials: "same-origin" });
      const status = await statusResponse.json() as { authenticated?: boolean };
      if (!statusResponse.ok || !status.authenticated) {
        throw new Error("Je gegevens zijn herkend, maar de inlogsessie wordt niet door Safari bewaard. Open de app in een gewoon Safari-tabblad en zorg dat cookies zijn toegestaan. Via een beveiligde HTTPS-link werkt inloggen ook.");
      }
      window.location.assign("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Inloggen is niet gelukt.");
      setBusy(false);
    }
  }

  return <form className="auth-form" onSubmit={submit}>
    <label htmlFor="email">E-mailadres</label><input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required/>
    <label htmlFor="password">Wachtwoord</label><input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required/>
    {error && <p className="auth-error" role="alert">{error}</p>}
    <button className="button primary" disabled={busy}>{busy ? "Bezig met inloggen…" : "Inloggen"}</button>
    <small>Accounts worden door de beheerder aangemaakt. Zelf registreren is uitgeschakeld.</small>
  </form>;
}
