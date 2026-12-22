// Screens before the app when it works with a site server: loading, the server's address (installed
// app), the first set-up of the server, signing in, and the server out of reach. The ship stands in the dock
// beside the form, drawn as in the app: the site is what one signs in to. While nothing can be shown yet, the
// page holds one quiet line.
import React, { useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { cleanAddress, health, isDesktop, request } from '../lib/api.js';
import { BrandMark, Mark, Segmented } from './ui.jsx';
import DockedShip from './drawing/DockedShip.jsx';
import { serverError } from './Admin.jsx';

// Shown with the sessions of an account, so its owner can tell their devices apart.
const device = () => { try { return navigator.userAgent || ''; } catch (e) { return ''; } };
// Where this screen reaches the server: the address kept by the installed app, or the page's own.
const addressOf = (base) => { if (base) return base; try { return window.location.origin; } catch (e) { return ''; } };
// The wheel that turns on a button while its request is on its way.
const busyMark = <LoaderCircle size={16} className="spin" aria-hidden="true" />;

// The cell under the title: the server's address, and on the installed app the way to change it.
function AddressCell({ base, tx, onChange, changeLabel }) {
  const addr = addressOf(base);
  if (!addr) return null;
  return (
    <div className="gate-cell">
      <div className="gate-fact"><span className="gate-key">{tx('Adresse du serveur', 'Server address')}</span><span className="gate-addr">{addr}</span></div>
      {onChange && <button type="button" className="gate-link" onClick={onChange}>{changeLabel}</button>}
    </div>);
}

function Unreachable({ base, tx, onSignOut }) {
  return (
    <div className="gate-out">
      <div className="gate-title-cell"><h1 className="gate-title">{tx('Serveur injoignable', 'Server unreachable')}</h1></div>
      <AddressCell base={base} tx={tx} />
      <div className="gate-body"><p className="gate-text">{tx('Nouvel essai automatique toutes les quelques secondes. Le chantier s’affiche dès que le serveur répond.', 'Trying again every few seconds. The site shows as soon as the server answers.')}</p></div>
      <div className="gate-actions"><button type="button" className="btn" onClick={onSignOut}>{tx('Se déconnecter', 'Sign out')}</button></div>
    </div>);
}

function Connect({ base, tx, onConnect }) {
  const [addr, setAddr] = useState(base || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const b = cleanAddress(addr);
    if (!b) { setErr(tx('Adresse non valide.', 'Invalid address.')); return; }
    setBusy(true); setErr(null);
    try { await health(b, 6000); onConnect(b); }
    catch (x) {
      setErr(x.code === 'not-a-server'
        ? tx('Cette adresse répond, mais ce n’est pas un serveur DryDock Safety.', 'This address answers, but it is not a DryDock Safety server.')
        : /^https:/i.test(b)
          ? tx('Aucun serveur ne répond à cette adresse, ou ce poste ne reconnaît pas son certificat. Vérifiez l’adresse, et que le certificat du serveur est installé sur ce poste.', 'No server answers at this address, or this computer does not trust its certificate. Check the address, and that the server’s certificate is installed on this computer.')
          : tx('Aucun serveur ne répond à cette adresse. Vérifiez-la, et que ce poste est sur le réseau du chantier.', 'No server answers at this address. Check it, and that this computer is on the site network.'));
      setBusy(false);
    }
  }
  return (
    <form className="gate-form" onSubmit={submit}>
      <div className="gate-title-cell"><h1 className="gate-title">{tx('Serveur du chantier', 'Site server')}</h1></div>
      <div className="gate-body">
        <p className="gate-text">{tx('Saisissez l’adresse affichée dans la fenêtre du serveur, par exemple 192.168.1.20:8080. Elle est gardée sur ce poste.', 'Enter the address shown in the server window, for example 192.168.1.20:8080. This computer keeps it.')}</p>
        <label className="field"><span className="lbl">{tx('Adresse du serveur', 'Server address')}</span>
          <input className={'input' + (err ? ' err' : '')} value={addr} onChange={(e) => { setAddr(e.target.value); setErr(null); }} inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="192.168.1.20:8080" aria-invalid={!!err} autoFocus />
        </label>
        {err && <p className="err-text gate-err" role="alert">{err}</p>}
      </div>
      <div className="gate-actions">
        <button type="submit" className="btn primary block" disabled={busy || !addr.trim()}>{busy && busyMark}{tx('Se connecter au serveur', 'Connect to the server')}</button>
      </div>
    </form>);
}

function Down({ base, tx, onRetry, onChangeServer }) {
  return (
    <div className="gate-out">
      <div className="gate-title-cell"><h1 className="gate-title">{tx('Serveur injoignable', 'Server unreachable')}</h1></div>
      <div className="gate-body">
        <p className="gate-text">{tx('Le serveur du chantier ne répond pas à l’adresse ', 'The site server does not answer at ')}<span className="gate-addr">{base}</span>{tx('. Vérifiez que l’ordinateur du serveur est allumé et que ce poste est sur le même réseau.', '. Check that the server computer is on and that this computer is on the same network.')}</p>
      </div>
      <div className="gate-actions">
        <button type="button" className="btn primary" onClick={onRetry}>{tx('Réessayer', 'Try again')}</button>
        <button type="button" className="btn" onClick={onChangeServer}>{tx('Changer d’adresse', 'Change address')}</button>
      </div>
    </div>);
}

function Login({ base, site, note, tx, desktop, onSession, onChangeServer }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setErr(null);
    try {
      const r = await request(base, null, 'POST', '/api/login', { email: email.trim(), password, device: device() });
      onSession({ base, token: r.token, me: r.me, site: r.site || site || '' });
    } catch (x) { setErr(serverError(x, tx)); setBusy(false); }
  }
  return (
    <form className="gate-form" onSubmit={submit}>
      <div className="gate-title-cell">
        {site && <span className="gate-key">{tx('Chantier', 'Site')}</span>}
        <h1 className="gate-title">{site || tx('Serveur du chantier', 'Site server')}</h1>
      </div>
      <AddressCell base={base} tx={tx} onChange={desktop ? onChangeServer : null} changeLabel={tx('Changer de serveur', 'Change server')} />
      {note === 'expired' && <div className="gate-note" role="status"><Mark kind="warn" /><p>{tx('Votre session a pris fin. Reconnectez-vous.', 'Your session has ended. Please sign in again.')}</p></div>}
      <div className="gate-body">
        <p className="gate-text">{tx('Connectez-vous avec le compte que l’administrateur du chantier vous a créé.', 'Sign in with the account the site administrator created for you.')}</p>
        <label className="field"><span className="lbl">{tx('Email', 'Email')}</span>
          <input className="input" type="email" name="email" inputMode="email" autoComplete="username" autoCapitalize="off" spellCheck={false} value={email} onChange={(e) => { setEmail(e.target.value); setErr(null); }} autoFocus />
        </label>
        <label className="field"><span className="lbl">{tx('Mot de passe', 'Password')}</span>
          <input className="input" type="password" name="password" autoComplete="current-password" value={password} onChange={(e) => { setPassword(e.target.value); setErr(null); }} />
        </label>
        {err && <p className="err-text gate-err" role="alert">{err}</p>}
      </div>
      <div className="gate-actions">
        <button type="submit" className="btn primary block" disabled={busy || !email.trim() || !password}>{busy && busyMark}{tx('Se connecter', 'Sign in')}</button>
        <p className="hint">{tx('Pas de compte, ou mot de passe oublié : demandez à l’administrateur du chantier.', 'No account, or forgot your password: ask the site administrator.')}</p>
      </div>
    </form>);
}

// First start of a site server: the person who installed it creates the administrator account, with the
// code the server printed in its window, so nobody else on the network can take the server first.
function Setup({ base, tx, onSession, onRetry }) {
  const [f, setF] = useState({ code: '', site: '', name: '', email: '', password: '', vessel: '', sample: false });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const set = (k) => (e) => { const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value; setF((x) => ({ ...x, [k]: v })); setErr(null); };
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    if (f.password.length < 8) { setErr(serverError({ code: 'weak-password' }, tx)); return; }
    setBusy(true); setErr(null);
    try {
      const r = await request(base, null, 'POST', '/api/setup', { ...f, code: f.code.trim(), email: f.email.trim(), device: device() });
      onSession({ base, token: r.token, me: r.me, site: r.site || f.site });
    } catch (x) {
      if (x.code === 'already-set-up') { onRetry(); return; }
      setErr(serverError(x, tx)); setBusy(false);
    }
  }
  return (
    <form className="gate-form" onSubmit={submit}>
      <div className="gate-title-cell"><h1 className="gate-title">{tx('Installation du serveur', 'Server set-up')}</h1></div>
      <AddressCell base={base} tx={tx} />
      <div className="gate-body">
        <p className="gate-text">{tx('Premier démarrage : créez le compte administrateur du chantier. Vous créerez ensuite les comptes des autres personnes.', 'First start: create the site administrator account. You will then create the other people’s accounts.')}</p>
        <label className="field"><span className="lbl">{tx('Code d’installation', 'Set-up code')}</span>
          <input className="input" value={f.code} onChange={set('code')} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder="XXXX-XXXX" autoFocus />
          <span className="hint">{tx('Affiché dans la fenêtre du serveur.', 'Shown in the server window.')}</span>
        </label>
        <label className="field"><span className="lbl">{tx('Nom du chantier', 'Site name')}</span><input className="input" value={f.site} onChange={set('site')} autoComplete="organization" placeholder={tx('Forme 2, chantier naval', 'Dry dock 2, shipyard')} /></label>
        <div className="field-row">
          <label className="field"><span className="lbl">{tx('Votre nom', 'Your name')}</span><input className="input" value={f.name} onChange={set('name')} autoComplete="name" /></label>
          <label className="field"><span className="lbl">{tx('Email', 'Email')}</span><input className="input" type="email" inputMode="email" autoCapitalize="off" spellCheck={false} value={f.email} onChange={set('email')} autoComplete="username" /></label>
        </div>
        <label className="field"><span className="lbl">{tx('Mot de passe', 'Password')}</span><input className="input" type="password" value={f.password} onChange={set('password')} autoComplete="new-password" placeholder={tx('8 caractères minimum', 'At least 8 characters')} /></label>
        <label className="field"><span className="lbl">{tx('Premier navire', 'First vessel')}</span><input className="input" value={f.sample ? '' : f.vessel} onChange={set('vessel')} disabled={f.sample} placeholder={f.sample ? tx('Navire d’exemple', 'Sample vessel') : tx('Nom du navire en cale', 'Name of the vessel in dock')} /></label>
        <label className="check-row"><input type="checkbox" checked={f.sample} onChange={set('sample')} /><span>{tx('Commencer avec le navire d’exemple', 'Start with the sample vessel')}<small>{tx('Zones, permis et montants fictifs, pour essayer avant d’entrer les vraies données.', 'Made-up zones, permits and amounts, to try it out before entering real data.')}</small></span></label>
        {err && <p className="err-text gate-err" role="alert">{err}</p>}
      </div>
      <div className="gate-actions">
        <button type="submit" className="btn primary block" disabled={busy || !f.code.trim() || !f.name.trim() || !f.email.trim() || !f.password}>{busy && busyMark}{tx('Créer le compte administrateur', 'Create the administrator account')}</button>
      </div>
    </form>);
}

export default function Gate({ kind, base, site, note, lang, setLang, langs, tx, offline, onSession, onConnect, onChangeServer, onRetry, onSignOut }) {
  const desktop = isDesktop();
  // Nothing to show yet: one line, which appears only if the wait lasts (gate.css), so a quick start
  // shows no flash.
  if (kind !== 'connect' && kind !== 'down' && kind !== 'login' && kind !== 'setup' && !(offline && onSignOut)) {
    return <main className="gate-quiet"><p role="status">{tx('Chargement…', 'Loading…')}</p></main>;
  }
  let body;
  if (kind === 'connect') body = <Connect base={base} tx={tx} onConnect={onConnect} />;
  else if (kind === 'down') body = <Down base={base} tx={tx} onRetry={onRetry} onChangeServer={onChangeServer} />;
  else if (kind === 'login') body = <Login base={base} site={site} note={note} tx={tx} desktop={desktop} onSession={onSession} onChangeServer={onChangeServer} />;
  else if (kind === 'setup') body = <Setup base={base} tx={tx} onSession={onSession} onRetry={onRetry} />;
  else body = <Unreachable base={base} tx={tx} onSignOut={onSignOut} />;
  return (
    <main className="gate">
      <DockedShip className="gate-ship" />
      <div className="gate-sheet">
        <div className="gate-head">
          <BrandMark size={18} /><span className="gate-brand">DryDock Safety</span>
          <Segmented value={lang} onChange={setLang} label={tx('Langue', 'Language')} options={langs} className="gate-lang" />
        </div>
        {body}
      </div>
    </main>);
}
