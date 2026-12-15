// Site server screens: the accounts (who can sign in, with which role), the journal of every change,
// and one's own password.
import React, { useEffect, useState } from 'react';
import { ChevronRight, LoaderCircle } from 'lucide-react';
import { useApp } from '../lib/ctx.js';
import { ACTION_LABELS, ROLES } from '../lib/actions.js';
import { fmtDate, fmtTime, pick } from '../lib/i18n.js';
import { Chip, Sheet } from './ui.jsx';
import { capFirst } from '../views/text.js';

// How an account's role reads in a list: a company account shows its company.
export function roleName(u, tx) {
  if (!u) return '';
  if (u.role === 'admin') return tx('Administration', 'Administration');
  if (u.role === 'coordinator') return tx('Coordination', 'Coordination');
  if (u.role === 'company') return u.company || tx('Entreprise', 'Company');
  return tx('Lecture seule', 'View only');
}
const ROLE_INFO = {
  admin: ['Administration', 'Administration', 'Gère le chantier et les comptes, et modifie tout.', 'Manages the site and the accounts, and edits everything.'],
  coordinator: ['Coordination', 'Coordination', 'Modifie tout : navires, zones, permis, fire watch, coûts.', 'Edits everything: vessels, zones, permits, fire watch, costs.'],
  company: ['Entreprise', 'Company', 'Gère les zones de son entreprise, pointe les entrées et enregistre les tests de gaz.', 'Manages its own company’s zones, records entries and gas tests.'],
  viewer: ['Lecture seule', 'View only', 'Consulte le chantier sans rien modifier.', 'Views the site without changing anything.'],
};

const ERRORS = {
  'bad-credentials': ['Email ou mot de passe incorrect.', 'Wrong email or password.'],
  'too-many-attempts': ['Trop d’essais : réessayez dans 15 minutes.', 'Too many attempts: try again in 15 minutes.'],
  'bad-code': ['Code d’installation incorrect. Il s’affiche dans la fenêtre du serveur.', 'Wrong set-up code. It is shown in the server window.'],
  'already-set-up': ['Ce serveur est déjà installé : connectez-vous.', 'This server is already set up: sign in.'],
  'invalid-email': ['Adresse email non valide.', 'Invalid email address.'],
  'invalid-name': ['Indiquez un nom.', 'Enter a name.'],
  'weak-password': ['Le mot de passe doit faire au moins 8 caractères.', 'The password needs at least 8 characters.'],
  'email-taken': ['Cette adresse email a déjà un compte.', 'This email address already has an account.'],
  'company-required': ['Indiquez l’entreprise de ce compte.', 'Enter this account’s company.'],
  'last-admin': ['Le chantier doit garder au moins un administrateur actif.', 'The site must keep at least one active administrator.'],
  forbidden: ['Votre compte ne permet pas cette action.', 'Your account cannot do this.'],
  network: ['Serveur injoignable. Vérifiez le réseau, puis réessayez.', 'Server unreachable. Check the network, then try again.'],
};
// What went wrong with a request to the site server, for the person who made it.
export function serverError(e, tx) {
  const m = ERRORS[e && e.code] || (e && e.status === 0 ? ERRORS.network : null);
  return m ? tx(m[0], m[1]) : tx('Le serveur a refusé la demande.', 'The server refused the request.');
}

function AccountForm({ account, formId, onSaved }) {
  const { tx, call, user } = useApp();
  const isNew = !account.id, self = account.id === user.id;
  const [name, setName] = useState(account.name || '');
  const [email, setEmail] = useState(account.email || '');
  const [role, setRole] = useState(account.role || 'company');
  const [company, setCompany] = useState(account.company || '');
  const [active, setActive] = useState(isNew ? true : !!account.active);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    if ((isNew || password) && password.length < 8) { setErr(serverError({ code: 'weak-password' }, tx)); return; }
    if (role === 'company' && !company.trim()) { setErr(serverError({ code: 'company-required' }, tx)); return; }
    const body = { name: name.trim(), email: email.trim(), role, company: role === 'company' ? company.trim() : '', ...(password ? { password } : null), ...(isNew ? null : { active }) };
    setBusy(true); setErr(null);
    try {
      const r = isNew ? await call('POST', '/api/users', body) : await call('PATCH', '/api/users/' + encodeURIComponent(account.id), body);
      onSaved(r.user, isNew);
    } catch (x) { setErr(serverError(x, tx)); setBusy(false); }
  }

  return (
    <form id={formId} className="form" onSubmit={submit}>
      <label className="field"><span className="lbl">{tx('Nom', 'Name')}</span><input className="input" value={name} onChange={(e) => { setName(e.target.value); setErr(null); }} autoComplete="off" data-autofocus /></label>
      <label className="field"><span className="lbl">{tx('Email', 'Email')}</span><input className="input" type="email" inputMode="email" autoCapitalize="off" spellCheck={false} autoComplete="off" value={email} onChange={(e) => { setEmail(e.target.value); setErr(null); }} /></label>
      <div className="field">
        <span className="lbl" id={formId + '-role'}>{tx('Rôle', 'Role')}</span>
        <div className="group role-pick" role="radiogroup" aria-labelledby={formId + '-role'}>
          {ROLES.map((r) => (
            <label key={r} className="row">
              <input type="radio" name={formId + '-role'} value={r} checked={role === r} onChange={() => { setRole(r); setErr(null); }} />
              <span className="row-main"><span className="row-title adm-role-name">{tx(ROLE_INFO[r][0], ROLE_INFO[r][1])}</span><span className="row-sub">{tx(ROLE_INFO[r][2], ROLE_INFO[r][3])}</span></span>
            </label>))}
        </div>
      </div>
      {role === 'company' && (
        <label className="field"><span className="lbl">{tx('Entreprise', 'Company')}</span>
          <input className="input" value={company} onChange={(e) => { setCompany(e.target.value); setErr(null); }} placeholder="Nordweld Marine" autoComplete="off" />
          <span className="hint">{tx('Écrit comme sur les zones de cette entreprise : le compte gère les zones qui portent ce nom.', 'Spelled as on this company’s zones: the account manages the zones that carry this name.')}</span>
        </label>)}
      <label className="field"><span className="lbl">{isNew ? tx('Mot de passe', 'Password') : tx('Nouveau mot de passe', 'New password')}</span>
        <input className="input" type="password" autoComplete="new-password" value={password} onChange={(e) => { setPassword(e.target.value); setErr(null); }} placeholder={isNew ? tx('8 caractères minimum', 'At least 8 characters') : tx('Laisser vide pour le garder', 'Leave empty to keep it')} />
        {isNew && <span className="hint">{tx('Transmettez-le à la personne, qui pourra le changer depuis son compte.', 'Pass it on to the person, who can change it from their account.')}</span>}
      </label>
      {!isNew && !self && (
        <div className="adm-switch">
          <span className="tx">{tx('Compte actif', 'Account active')}<small>{tx('Un compte désactivé ne peut plus se connecter.', 'A closed account can no longer sign in.')}</small></span>
          <button type="button" role="switch" aria-checked={active} aria-label={tx('Compte actif', 'Account active')} className={'switch' + (active ? ' on' : '')} onClick={() => setActive((v) => !v)} />
        </div>)}
      {!isNew && <p className="hint adm-note">{tx('Un changement de rôle, d’entreprise, d’email ou de mot de passe déconnecte ce compte sur tous ses appareils.', 'A new role, company, email or password signs this account out on all its devices.')}</p>}
      {err && <p className="err-text" role="alert">{err}</p>}
    </form>
  );
}

export function AccountsSheet({ onClose }) {
  const { tx, call, user, notify, refreshMe } = useApp();
  const [users, setUsers] = useState(null);
  const [err, setErr] = useState(null);
  // null: the list; {}: a new account; an account: its form.
  const [edit, setEdit] = useState(null);
  const reload = () => call('GET', '/api/users').then((r) => { setUsers(r.users); setErr(null); }, (e) => setErr(serverError(e, tx)));
  useEffect(() => { reload(); }, []);

  function saved(u, isNew) {
    notify(isNew ? tx('Compte créé', 'Account created') : tx('Compte enregistré', 'Account saved'));
    setEdit(null);
    reload();
    if (u && u.id === user.id) refreshMe();
  }
  const list = users ? users.slice().sort((x, y) => (x.active === y.active ? x.name.localeCompare(y.name) : x.active ? -1 : 1)) : null;

  return (
    <Sheet title={edit ? (edit.id ? edit.name : tx('Nouveau compte', 'New account')) : tx('Comptes', 'Accounts')} sub={edit ? null : tx('Qui peut se connecter au serveur du chantier', 'Who can sign in to the site server')}
      closeLabel={tx('Fermer', 'Close')} width={520} onClose={onClose}
      // The keys keep React from turning the clicked « Nouveau compte » button into the form's submit
      // button while the click is still running, which sent the empty form at once.
      footer={(close) => (edit
        ? <><button type="button" className="btn" onClick={() => setEdit(null)}>{tx('Retour', 'Back')}</button><button key="save" type="submit" form="account-form" className="btn primary">{edit.id ? tx('Enregistrer', 'Save') : tx('Créer le compte', 'Create account')}</button></>
        : <><button type="button" className="btn" onClick={close}>{tx('Fermer', 'Close')}</button><button key="new" type="button" className="btn primary" onClick={() => setEdit({})}>{tx('Nouveau compte', 'New account')}</button></>)}>
      {edit ? <AccountForm key={edit.id || 'new'} account={edit} formId="account-form" onSaved={saved} />
        : err ? <p className="err-text" role="alert">{err}</p>
          : !list ? <p className="hint adm-wait" role="status"><LoaderCircle size={15} className="spin" aria-hidden="true" />{tx('Chargement…', 'Loading…')}</p>
            : (
              // A register of the accounts: name and email, then the role in a column of its own (a company
              // account names its company under it), then whether it is closed.
              <div className="group adm-list">
                <div className="adm-th" aria-hidden="true"><span>{tx('Nom', 'Name')}</span><span>{tx('Rôle', 'Role')}</span></div>
                {list.map((u) => (
                  <button key={u.id} type="button" className={'row adm-acct' + (u.active ? '' : ' off')} onClick={() => setEdit(u)}>
                    <span className="row-main"><span className="row-title">{u.name}{u.id === user.id ? tx(' (vous)', ' (you)') : ''}</span><span className="row-sub">{u.email}</span></span>
                    <span className="adm-role"><span className="adm-role-name">{u.role === 'company' ? tx('Entreprise', 'Company') : roleName(u, tx)}</span>{u.role === 'company' && <span className="row-sub">{roleName(u, tx)}</span>}{!u.active && <Chip>{tx('Désactivé', 'Closed')}</Chip>}</span>
                    <ChevronRight size={16} className="row-chev" aria-hidden="true" />
                  </button>))}
              </div>)}
    </Sheet>);
}

const PAGE = 50;
// Every change the server accepted, newest first, with its author. Kept for good on the server.
export function JournalSheet({ onClose }) {
  const { tx, lang, call, ship } = useApp();
  const [items, setItems] = useState(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const shipId = ship ? ship.id : null;
  async function load(before) {
    setBusy(true);
    try {
      const r = await call('GET', '/api/journal?limit=' + PAGE + (shipId ? '&ship=' + encodeURIComponent(shipId) : '') + (before ? '&before=' + before : ''));
      setItems((x) => (before && x ? x.concat(r.items) : r.items));
      setMore(r.items.length === PAGE);
      setErr(null);
    } catch (e) { setErr(serverError(e, tx)); }
    setBusy(false);
  }
  useEffect(() => { load(0); }, []);
  const text = (it) => (it.fr ? pick(lang, it.fr, it.en || it.fr) : ACTION_LABELS[it.type] ? pick(lang, ACTION_LABELS[it.type].fr, ACTION_LABELS[it.type].en) : it.type);
  // A log book: one heading per day, then the time of each change in a column of its own.
  const days = [];
  (items || []).forEach((it) => {
    const key = new Date(it.at).toDateString(), last = days[days.length - 1];
    if (last && last.key === key) last.items.push(it); else days.push({ key, at: it.at, items: [it] });
  });

  return (
    <Sheet title={tx('Journal du serveur', 'Server journal')} sub={ship ? ship.name : null} closeLabel={tx('Fermer', 'Close')} width={640} onClose={onClose}
      footer={(close) => <button type="button" className="btn" onClick={close}>{tx('Fermer', 'Close')}</button>}>
      <p className="sheet-text">{tx('Chaque modification acceptée par le serveur, avec son auteur et son heure. Ce journal ne s’efface pas.', 'Every change the server accepted, with its author and time. This journal is never erased.')}</p>
      {items === null && !err && <p className="hint adm-wait" role="status"><LoaderCircle size={15} className="spin" aria-hidden="true" />{tx('Chargement…', 'Loading…')}</p>}
      {items && (
        <div className="group adm-journal">
          {items.length === 0 && <p className="row-empty">{tx('Aucune modification enregistrée pour ce navire.', 'No change recorded for this vessel.')}</p>}
          {days.map((d) => (
            <React.Fragment key={d.key}>
              <h3 className="jr-day">{capFirst(fmtDate(d.at, lang, { weekday: 'long', day: 'numeric', month: 'long', ...(new Date(d.at).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : null) }))}</h3>
              {d.items.map((it) => (
                <div key={it.seq} className="row jr-row">
                  <time className="jr-time" dateTime={new Date(it.at).toISOString()}>{fmtTime(it.at, lang)}</time>
                  <span className="row-main"><span className="row-title">{text(it)}</span><span className="row-sub">{it.user}</span></span>
                </div>))}
            </React.Fragment>))}
        </div>)}
      {err && <p className="err-text adm-err" role="alert">{err}</p>}
      {items && more && <button type="button" className="btn block adm-more" disabled={busy} onClick={() => load(items[items.length - 1].seq)}>{busy ? <LoaderCircle size={16} className="spin" aria-hidden="true" /> : null}{tx('Afficher les plus anciennes', 'Show older changes')}</button>}
    </Sheet>);
}

export function PasswordSheet({ onClose }) {
  const { tx, call, notify, user } = useApp();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  async function save(close) {
    if (busy) return;
    if (next.length < 8) { setErr(serverError({ code: 'weak-password' }, tx)); return; }
    if (next !== again) { setErr(tx('Les deux nouveaux mots de passe ne sont pas identiques.', 'The two new passwords do not match.')); return; }
    setBusy(true); setErr(null);
    try {
      await call('POST', '/api/me/password', { current, password: next });
      notify(tx('Mot de passe changé', 'Password changed'));
      close();
    } catch (e) {
      setErr(e.code === 'bad-credentials' ? tx('Mot de passe actuel incorrect.', 'The current password is wrong.') : serverError(e, tx));
      setBusy(false);
    }
  }
  const edit = (set) => (e) => { set(e.target.value); setErr(null); };
  return (
    <Sheet title={tx('Changer le mot de passe', 'Change password')} sub={user.email} closeLabel={tx('Fermer', 'Close')} width={420} onClose={onClose}
      footer={(close) => <><button type="button" className="btn" onClick={close}>{tx('Annuler', 'Cancel')}</button><button type="submit" form="password-form" className="btn primary" disabled={busy}>{tx('Enregistrer', 'Save')}</button></>}>
      {(close) => (
        <form id="password-form" className="form" onSubmit={(e) => { e.preventDefault(); save(close); }}>
          <input type="email" name="username" autoComplete="username" value={user.email || ''} readOnly hidden />
          <label className="field"><span className="lbl">{tx('Mot de passe actuel', 'Current password')}</span><input className="input" type="password" autoComplete="current-password" value={current} onChange={edit(setCurrent)} data-autofocus /></label>
          <label className="field"><span className="lbl">{tx('Nouveau mot de passe', 'New password')}</span><input className="input" type="password" autoComplete="new-password" value={next} onChange={edit(setNext)} placeholder={tx('8 caractères minimum', 'At least 8 characters')} /></label>
          <label className="field"><span className="lbl">{tx('Nouveau mot de passe, encore', 'New password, again')}</span><input className="input" type="password" autoComplete="new-password" value={again} onChange={edit(setAgain)} /></label>
          <p className="hint">{tx('Vos autres appareils seront déconnectés.', 'Your other devices will be signed out.')}</p>
          {err && <p className="err-text" role="alert">{err}</p>}
        </form>)}
    </Sheet>);
}
