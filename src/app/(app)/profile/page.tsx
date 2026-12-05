'use client';
import { useEffect, useState } from 'react';
import { api, errorText, useApi } from '@/components/api';
import { Alert, Button, Card, Field, Input, PageHeader, Select, Spinner, Textarea } from '@/components/ui';
import { LANGUAGES } from '@/lib/validation';

interface Adv { displayName: string; email: string | null; enrolmentNumber: string | null; barCouncil: string | null; phone: string | null; city: string | null; state: string | null; bio: string | null; practiceAreas: string[]; courts: string[]; languages: string[]; preferredLanguage: string }
const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

interface AiTest { ok: boolean; provider: string; model: string; latencyMs: number; reply: string; real: boolean }

const ACTIONS: Record<string, string> = { sign_in: 'Signed in', sign_up: 'Account created', password_changed: 'Password changed', data_export: 'Data downloaded' };
function RecentActivity() {
  const { data } = useApi<{ activity: { at: string; action: string; ip: string | null }[] }>('/api/account/activity');
  return (
    <Card className="mt-6 max-w-3xl space-y-3">
      <h2 className="text-lg font-bold">Recent activity</h2>
      <p className="text-sm text-muted">Your latest sign-ins and downloads. If you see one you do not recognise, change your password at once and tell the administrator.</p>
      {!data ? <Spinner /> : !data.activity.length ? <p className="text-sm text-muted">Nothing recorded yet.</p> : (
        <ul className="divide-y divide-line text-sm">
          {data.activity.map((a, i) => <li key={i} className="flex flex-wrap justify-between gap-x-4 py-2"><span>{ACTIONS[a.action] ?? a.action}</span><span className="text-muted">{new Date(a.at).toLocaleString('en-IN')}{a.ip ? ` · ${a.ip}` : ''}</span></li>)}
        </ul>
      )}
    </Card>
  );
}

function DeleteAccount() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (!window.confirm('This permanently erases your account, clients, cases, documents and everything else. It cannot be undone. Continue?')) return;
    setBusy(true); setErr(null);
    try { await api('/api/account/delete', { body: { password: String(f.get('password') ?? ''), confirm: String(f.get('confirm') ?? '') } }); window.location.assign('/login'); } catch (x) { setErr(errorText(x)); setBusy(false); }
  };
  return (
    <Card className="mt-6 max-w-3xl space-y-3 border-danger/40">
      <h2 className="text-lg font-bold text-danger">Delete my account</h2>
      <p className="text-sm text-muted">Erases your account and all your data, including uploaded files. It cannot be undone, and a lost password cannot be recovered afterwards. Download your data first. A record that an account was deleted is kept, without any of your data.</p>
      <form onSubmit={submit} className="space-y-3" noValidate>
        <Field label="Your password"><Input name="password" type="password" autoComplete="current-password" /></Field>
        <Field label="Type DELETE to confirm"><Input name="confirm" autoComplete="off" autoCapitalize="characters" spellCheck={false} /></Field>
        {err && <Alert tone="danger">{err}</Alert>}
        <Button type="submit" variant="secondary" disabled={busy}>{busy ? 'Deleting…' : 'Delete my account and data'}</Button>
      </form>
    </Card>
  );
}

function AiConnection() {
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<AiTest | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => {
    setBusy(true); setErr(null); setRes(null);
    try { setRes(await api<AiTest>('/api/ai/test', { method: 'POST', body: {} })); } catch (x) { setErr(errorText(x)); } finally { setBusy(false); }
  };
  return (
    <Card className="mt-6 max-w-3xl space-y-3">
      <h2 className="text-lg font-bold">AI connection</h2>
      <p className="text-sm text-muted">Sends one tiny real request to the configured AI provider and shows which provider and model answered. It uses one request from the shared plan limit.</p>
      <Button type="button" variant="secondary" onClick={run} disabled={busy}>{busy ? 'Testing…' : 'Test AI connection'}</Button>
      {err && <Alert>{err}</Alert>}
      {res && (res.real
        ? <Alert tone="ok">Real AI answered. Provider: <b>{res.provider}</b>, model: <b>{res.model}</b>, {res.latencyMs} ms, reply: “{res.reply}”.</Alert>
        : <Alert tone="warn">This is the <b>mock</b>, not a real AI. Set AI_PROVIDER (sambanova, ollama or anthropic) and that provider&apos;s API key.</Alert>)}
    </Card>
  );
}

export default function Profile() {
  const { data, mutate } = useApi<{ advocate: Adv }>('/api/profile');
  const [f, setF] = useState<Record<string, string | string[]> | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (data && !f) { const a = data.advocate; setF({ displayName: a.displayName, enrolmentNumber: a.enrolmentNumber ?? '', barCouncil: a.barCouncil ?? '', phone: a.phone ?? '', city: a.city ?? '', state: a.state ?? '', bio: a.bio ?? '', practiceAreas: a.practiceAreas.join(', '), courts: a.courts.join(', '), languages: a.languages, preferredLanguage: a.preferredLanguage }); }
  }, [data, f]);
  if (!f || !data) return <Spinner label="Loading profile…" />;
  const s = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(null);
    try {
      await api('/api/profile', { method: 'PATCH', body: { ...f, practiceAreas: list(String(f.practiceAreas)), courts: list(String(f.courts)) } });
      setMsg({ ok: true, text: 'Profile saved.' }); mutate();
    } catch (x) { setMsg({ ok: false, text: errorText(x) }); }
  };
  const toggleLang = (l: string) => { const cur = f.languages as string[]; setF({ ...f, languages: cur.includes(l) ? cur.filter((x) => x !== l) : [...cur, l] }); };
  return (
    <>
      <PageHeader title="Advocate profile" subtitle="Your sign-in is your username and password. The rest is stored only for you." />
      <form onSubmit={save} className="max-w-3xl space-y-5">
        <Card className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" hint={data.advocate.email ?? undefined}><Input value={String(f.displayName)} onChange={s('displayName')} required /></Field>
            <Field label="Phone"><Input type="tel" value={String(f.phone)} onChange={s('phone')} /></Field>
            <Field label="Bar Council enrolment no."><Input value={String(f.enrolmentNumber)} onChange={s('enrolmentNumber')} placeholder="D/1234/2015" /></Field>
            <Field label="State Bar Council"><Input value={String(f.barCouncil)} onChange={s('barCouncil')} /></Field>
            <Field label="City"><Input value={String(f.city)} onChange={s('city')} /></Field>
            <Field label="State"><Input value={String(f.state)} onChange={s('state')} /></Field>
          </div>
          <Field label="About"><Textarea rows={3} value={String(f.bio)} onChange={s('bio')} maxLength={2000} /></Field>
        </Card>
        <Card className="space-y-3">
          <Field label="Practice areas" hint="Comma-separated, e.g. Criminal, Civil, Family"><Input value={String(f.practiceAreas)} onChange={s('practiceAreas')} /></Field>
          <Field label="Courts" hint="Comma-separated, e.g. Delhi High Court, Saket District Court"><Input value={String(f.courts)} onChange={s('courts')} /></Field>
          <fieldset><legend className="mb-1 text-sm font-medium">Languages you work in</legend>
            <div className="flex flex-wrap gap-2">{LANGUAGES.map((l) => (
              <label key={l} className="flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 text-sm capitalize"><input type="checkbox" checked={(f.languages as string[]).includes(l)} onChange={() => toggleLang(l)} />{l}</label>))}</div></fieldset>
          <Field label="Preferred language for translation" className="max-w-xs"><Select value={String(f.preferredLanguage)} onChange={s('preferredLanguage')}>{LANGUAGES.map((l) => <option key={l} value={l} className="capitalize">{l}</option>)}</Select></Field>
        </Card>
        {msg && <Alert tone={msg.ok ? 'ok' : 'danger'}>{msg.text}</Alert>}
        <Button>Save profile</Button>
      </form>
      <AiConnection />
      <Card className="mt-6 max-w-3xl space-y-3">
        <h2 className="text-lg font-bold">Backup</h2>
        <p className="text-sm text-muted">Download all your clients, cases, notes, hearings, drafts and fees as one file. Uploaded files are not inside it, only their names and text. Keep it somewhere private.</p>
        <a href="/api/export" download className="inline-block"><Button type="button" variant="secondary">Download my data</Button></a>
      </Card>
      <RecentActivity />
      <DeleteAccount />
    </>
  );
}
