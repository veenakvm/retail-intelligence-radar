import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Activity, BarChart3, Gauge, IndianRupee, ChevronDown, Contact as ContactIcon, FileBarChart, KeyRound, LogOut, Menu, Plus, Settings, Target, X, type LucideIcon } from 'lucide-react';
import { isConfigured, supabase } from './lib/supabase';
import { ToastProvider, Spinner } from './components/ui';
import Login, { SetPassword } from './views/Login';
import Feed from './views/Feed';
import Pipeline from './views/Pipeline';
import Assistant from './views/Assistant';
import Sources from './views/Sources';
import Contacts from './views/Contacts';
import ServiceLines from './views/ServiceLines';
import WeeklyReport from './views/WeeklyReport';
import Campaign from './views/Campaign';
import ScoringParameters from './views/ScoringParameters';
import ScoringPlaybook from './views/ScoringPlaybook';
import AnthropicSpend from './views/AnthropicSpend';
import { loadPlaybook } from './lib/playbookStore';
import UsageCost from './views/UsageCost';

export type View = 'feed' | 'pipeline' | 'contacts' | 'services' | 'assistant' | 'sources' | 'report' | 'campaign' | 'scoring' | 'playbook' | 'spend' | 'usage';

// Six tabs, kept simple: Intelligence Radar, Pipeline (accounts and their contacts), Scoring (the ICP ready reckoner), Report, AI spend, Admin (admins only).
export type TabId = 'radar' | 'pipeline' | 'scoring' | 'report' | 'spend' | 'admin';
export const TABS: { id: TabId; label: string; icon: LucideIcon; adminOnly?: boolean; views: { id: View; label: string }[] }[] = [
  { id: 'radar', label: 'Intelligence Radar', icon: Activity, views: [{ id: 'feed', label: 'QA signals' }, { id: 'assistant', label: 'Research a company' }] },
  { id: 'pipeline', label: 'Pipeline', icon: Target, views: [{ id: 'pipeline', label: 'Accounts' }, { id: 'contacts', label: 'Contacts' }, { id: 'campaign', label: 'Email campaign' }] },
  { id: 'scoring', label: 'Scoring', icon: Gauge, views: [{ id: 'playbook', label: 'ICP, personas and scoring' }] },
  { id: 'report', label: 'Report', icon: FileBarChart, views: [{ id: 'report', label: 'Weekly report' }] },
  { id: 'spend', label: 'AI spend', icon: IndianRupee, views: [{ id: 'spend', label: 'Anthropic spend' }] },
  { id: 'admin', label: 'Admin', icon: Settings, adminOnly: true, views: [{ id: 'sources', label: 'Data sources' }, { id: 'scoring', label: 'News scoring' }, { id: 'usage', label: 'Usage & cost' }, { id: 'services', label: 'Our product' }] },
];
const tabOf = (v: View) => TABS.find(t => t.views.some(x => x.id === v)) ?? TABS[0];

// Invite and password-reset links land here with type=invite / type=recovery in the URL hash.
const arrivedToSetPassword = /type=(invite|recovery)/.test(window.location.hash);

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [isMember, setIsMember] = useState<boolean | null>(null);
  // Counters shown next to Pipeline and Contacts in the menu (refreshed when the page changes).
  const [counts, setCounts] = useState<Partial<Record<View, number>>>({});
  const [needsPassword, setNeedsPassword] = useState(arrivedToSetPassword);
  const [view, setView] = useState<View>('feed');
  const [isAdmin, setIsAdmin] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [newMenu, setNewMenu] = useState(false);
  const [pendingNew, setPendingNew] = useState<'pipeline' | 'contacts' | null>(null);
  const [feedServiceLine, setFeedServiceLine] = useState<string | undefined>();

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setLoading(false); });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'PASSWORD_RECOVERY') setNeedsPassword(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id;
  useEffect(() => {
    if (!userId) { setIsMember(null); return; }
    supabase.from('team_members').select('user_id, role').eq('user_id', userId).maybeSingle()
      .then(({ data }) => { setIsMember(!!data); setIsAdmin(data?.role === 'admin'); if (data) loadPlaybook(); });
  }, [userId]);

  useEffect(() => {
    if (!isMember) return;
    Promise.all([
      supabase.from('opportunities').select('id', { count: 'exact', head: true }).neq('stage', 'Closed'),
      supabase.from('contacts').select('id', { count: 'exact', head: true }),
    ]).then(([o, c]) => setCounts({ pipeline: o.count ?? undefined, contacts: c.count ?? undefined }));
  }, [isMember, view]);

  if (!isConfigured) {
    return <div className="p-8 text-sm">Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.</div>;
  }
  if (loading) return <Spinner />;
  if (!session) return <Login />;
  if (needsPassword) {
    return <SetPassword onDone={() => { setNeedsPassword(false); history.replaceState(null, '', window.location.pathname); }}
      onCancel={arrivedToSetPassword ? undefined : () => setNeedsPassword(false)} />;
  }
  if (isMember === null) return <Spinner />;
  if (!isMember) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-center">
        <div className="card max-w-sm p-6">
          <h1 className="text-lg font-bold">No team access</h1>
          <p className="mt-2 text-sm text-gray-600">{session.user.email} is not on the team list. Ask an admin to invite you.</p>
          <button className="btn mt-4" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </div>
      </div>
    );
  }

  const clearPending = () => setPendingNew(null);
  const clearFeedFilter = () => setFeedServiceLine(undefined);
  const go = (v: View) => { setView(v); setMenuOpen(false); window.scrollTo({ top: 0 }); };
  const activeTab = tabOf(view);
  const tabs = TABS.filter(t => !t.adminOnly || isAdmin);
  const activeLabel = activeTab.views.find(x => x.id === view)?.label ?? activeTab.label;

  const sidebar = (
    <div className="flex h-full flex-col bg-navy p-4 text-white">
      <div className="mb-5 flex items-center gap-2.5 px-1">
        <img src={`${import.meta.env.BASE_URL}radar.svg`} alt="" className="h-8 w-8" />
        <div>
          <div className="text-[15px] font-bold leading-tight">Retail Intelligence</div>
          <div className="text-[10px] uppercase tracking-widest text-navy-300">Radar · India + USA</div>
        </div>
        <button className="ml-auto rounded p-1 text-navy-200 hover:bg-navy-600 lg:hidden" onClick={() => setMenuOpen(false)} aria-label="Close menu"><X className="h-5 w-5" /></button>
      </div>
      <nav className="-mx-1 flex-1 overflow-y-auto px-1" aria-label="Main">
        {tabs.map(t => {
          const Icon = t.icon;
          const on = t.id === activeTab.id;
          const count = t.id === 'pipeline' ? counts.pipeline : undefined;
          return (
            <button key={t.id} onClick={() => go(t.views[0].id)} aria-current={on ? 'page' : undefined}
              className={`mb-1 flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-semibold ${on ? 'bg-navy-600 text-white' : 'text-navy-200 hover:bg-navy-600 hover:text-white'} ${t.id === 'admin' ? 'mt-3 border-t border-white/10 pt-3' : ''}`}>
              <Icon className="h-4 w-4 shrink-0" /> <span className="flex-1">{t.label}</span>
              {count != null && <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-navy-100">{count}</span>}
            </button>
          );
        })}
      </nav>
      <div className="border-t border-white/10 pt-3 text-xs">
        <div className="truncate text-navy-200">{session.user.email}</div>
        <button className="mt-2 flex items-center gap-1.5 text-navy-300 hover:text-white" onClick={() => { setMenuOpen(false); setNeedsPassword(true); }}>
          <KeyRound className="h-3.5 w-3.5" /> Change password
        </button>
        <button className="mt-2 flex items-center gap-1.5 text-navy-300 hover:text-white" onClick={() => supabase.auth.signOut()}>
          <LogOut className="h-3.5 w-3.5" /> Sign out
        </button>
        <p className="mt-3 flex items-center gap-1.5 text-[10px] text-navy-300"><BarChart3 className="h-3 w-3" /> Live public-source data, updated daily</p>
      </div>
    </div>
  );

  return (
    <ToastProvider>
      <div className="min-h-screen lg:grid lg:grid-cols-[252px_1fr] print:block">
        <aside className="hidden lg:block lg:sticky lg:top-0 lg:h-screen print:hidden">{sidebar}</aside>
        {menuOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div className="absolute inset-0 bg-navy/50" onClick={() => setMenuOpen(false)} />
            <aside className="absolute inset-y-0 left-0 w-64">{sidebar}</aside>
          </div>
        )}
        <main className="min-w-0">
          <header className="sticky top-0 z-20 flex print:hidden items-center gap-2 border-b border-line bg-white px-4 py-3.5 text-sm sm:px-6">
            <button className="-ml-1 rounded p-1.5 text-gray-600 hover:bg-gray-100 lg:hidden" onClick={() => setMenuOpen(true)} aria-label="Open menu"><Menu className="h-5 w-5" /></button>
            <span className="hidden text-gray-500 sm:inline">{activeTab.label} /</span> <b className="truncate">{activeLabel}</b>
            <div className="relative ml-auto">
              <button className="btn-primary" onClick={() => setNewMenu(m => !m)} aria-expanded={newMenu} aria-haspopup="menu">
                <Plus className="h-3.5 w-3.5" /> New <ChevronDown className="h-3 w-3" />
              </button>
              {newMenu && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setNewMenu(false)} />
                  <div role="menu" className="absolute right-0 z-20 mt-1 w-48 overflow-hidden rounded-lg border border-line bg-white py-1 shadow-lg">
                    <button role="menuitem" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-gray-50"
                      onClick={() => { setNewMenu(false); setPendingNew('pipeline'); go('pipeline'); }}>
                      <Target className="h-4 w-4 text-gray-500" /> Opportunity
                    </button>
                    <button role="menuitem" className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-gray-50"
                      onClick={() => { setNewMenu(false); setPendingNew('contacts'); go('contacts'); }}>
                      <ContactIcon className="h-4 w-4 text-gray-500" /> Contact
                    </button>
                  </div>
                </>
              )}
            </div>
          </header>
          {activeTab.views.length > 1 && (
            <div className="sticky top-[57px] z-10 flex gap-1 overflow-x-auto border-b border-line bg-white px-4 sm:px-6 print:hidden" role="tablist">
              {activeTab.views.map(x => (
                <button key={x.id} role="tab" aria-selected={x.id === view} onClick={() => go(x.id)}
                  className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold ${x.id === view ? 'border-brand-500 text-brand-600' : 'border-transparent text-gray-500 hover:text-gray-800'}`}>
                  {x.label}{x.id === 'contacts' && counts.contacts != null ? <span className="ml-1.5 text-[11px] font-normal text-gray-400">{counts.contacts}</span> : null}
                </button>
              ))}
            </div>
          )}
          <div className="mx-auto max-w-[1400px] p-4 sm:p-6">
            {view === 'feed' && <Feed initialServiceLine={feedServiceLine} onFilterApplied={clearFeedFilter} />}
            {view === 'services' && <ServiceLines openFeed={l => { setFeedServiceLine(l); go('feed'); }} />}
            {view === 'pipeline' && <Pipeline openNew={pendingNew === 'pipeline'} onNewHandled={clearPending} />}
            {view === 'contacts' && <Contacts openNew={pendingNew === 'contacts'} onNewHandled={clearPending} />}
            {view === 'assistant' && <Assistant />}
            {view === 'sources' && <Sources />}
            {view === 'report' && <WeeklyReport />}
            {view === 'campaign' && <Campaign />}
            {view === 'scoring' && <ScoringParameters />}
            {view === 'playbook' && <ScoringPlaybook />}
            {view === 'spend' && <AnthropicSpend />}
            {view === 'usage' && <UsageCost />}
          </div>
        </main>
      </div>
    </ToastProvider>
  );
}
