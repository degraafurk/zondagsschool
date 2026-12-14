import LoginForm from "./login-form";

export default function LoginPage() {
  return <main className="auth-shell"><section className="auth-card"><img src="/gku-pkn-logo.png" alt="GKU-PKN"/><div className="panel-kicker">GKU-PKN · ZONDAGSSCHOOL</div><h1>Inloggen</h1><p>Gebruik het account dat je van de beheerder hebt ontvangen.</p><LoginForm/></section></main>;
}
