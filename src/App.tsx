import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Activity, BarChart3, BookOpen, ChevronDown, Contact as ContactIcon, Database, ExternalLink, FileBarChart, Mail, Map as MapIcon, SlidersHorizontal, KeyRound, LayoutDashboard, LogOut, Menu, Plus, Receipt, Sparkles, Target, X, type LucideIcon } from 'lucide-react';
import { isConfigured, supabase } from './lib/supabase';
import { ToastProvider, Spinner } from './components/ui';
import Login, { SetPassword } from './views/Login';
import Overview from './views/Overview';
import Feed from './views/Feed';
import Pipeline from './views/Pipeline';
import Assistant from './views/Assistant';
import Sources from './views/Sources';
import Contacts from './views/Contacts';
import ServiceLines from './views/ServiceLines';
import WeeklyReport from './views/WeeklyReport';
import Campaign from './views/Campaign';
import ScoringParameters from './views/ScoringParameters';
import UsageCost from './views/UsageCost';

export type View = 'home' | 'feed' | 'pipeline' | 'contacts' | 'services' | 'assistant' | 'sources' | 'report' | 'campaign' | 'scoring' | 'usage' | 'blueprint';

// The sidebar follows the sales motion: catch the signal → build the pipeline → reach out and win → report.
export type NavGroup = 'start' | 'signal' | 'pipeline' | 'win' | 'report' | 'admin';
export const GROUPS: { id: NavGroup; num?: string; title: string; dot: string; hint?: string }[] = [
  { id: 'start', title: 'Start here', dot: 'bg-sky-400' },
  { id: 'signal', num: '01', title: 'Catch the signal', dot: 'bg-amber-400' },
  { id: 'pipeline', num: '02', title: 'Build the pipeline', dot: 'bg-rose-400' },
  { id: 'win', num: '03', title: 'Reach out and win', dot: 'bg-violet-400' },
  { id: 'report', num: '04', title: 'Report and review', dot: 'bg-teal-400' },
  { id: 'admin', title: 'Admin', dot: 'bg-slate-400' },
];

const NAV: { id: View; label: string; icon: LucideIcon; group: NavGroup; href?: string }[] = [
  { id: 'home', label: 'Overview', icon: LayoutDashboard, group: 'start' },
  { id: 'feed', label: 'Intelligence Radar', icon: Activity, group: 'signal' },
  { id: 'assistant', label: 'AI Research Assistant', icon: Sparkles, group: 'signal' },
  { id: 'pipeline', label: 'Opportunity Pipeline', icon: Target, group: 'pipeline' },
  { id: 'contacts', label: 'Contacts', icon: ContactIcon, group: 'pipeline' },
  { id: 'services', label: 'Our product that can help your growth', icon: BookOpen, group: 'win' },
  { id: 'blueprint', label: 'algoQA Retail Blueprint', icon: MapIcon, group: 'win', href: 'https://veenakvm.github.io/algoqa-retail-blueprint/' },
  { id: 'campaign', label: 'Email campaign', icon: Mail, group: 'win' },
  { id: 'report', label: 'Weekly Report', icon: FileBarChart, group: 'report' },
  { id: 'sources', label: 'Data Sources & Health', icon: Database, group: 'admin' },
  { id: 'scoring', label: 'Scoring parameters', icon: SlidersHorizontal, group: 'admin' },
  { id: 'usage', label: 'Usage & cost', icon: Receipt, group: 'admin' },
];

// Invite and password-reset links land here with type=invite / type=recovery in the URL hash.
const arrivedToSetPassword = /type=(invite|recovery)/.test(window.location.hash);

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [isMember, setIsMember] = useState<boolean | null>(null);
  // Counters shown next to Pipeline and Contacts in the menu (refreshed when the page changes).
  const [counts, setCounts] = useState<Partial<Record<View, number>>>({});
  const [needsPassword, setNeedsPassword] = useState(arrivedToSetPassword);
  const [view, setView] = useState<View>('home');
  const [menuOpen, setMenuOpen] = useState(false);
  const [newMenu, setNewMenu] = useState(false);
  const [open, setOpen] = useState<Set<NavGroup>>(() => {
    try { const saved = JSON.parse(localStorage.getItem('navOpen') || 'null'); if (Array.isArray(saved)) return new Set(saved as NavGroup[]); } catch { /* ignore */ }
    return new Set<NavGroup>();
  });
  const toggleGroup = (g: NavGroup) => setOpen(prev => {
    const next = new Set(prev);
    if (next.has(g)) next.delete(g); else next.add(g);
    try { localStorage.setItem('navOpen', JSON.stringify([...next])); } catch { /* private mode */ }
    return next;
  });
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
    supabase.from('team_members').select('user_id').eq('user_id', userId).maybeSingle()
      .then(({ data }) => setIsMember(!!data));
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
  const go = (v: View) => {
    setView(v); setMenuOpen(false); window.scrollTo({ top: 0 });
    const g = NAV.find(n => n.id === v)?.group;
    if (g) setOpen(prev => (prev.has(g) ? prev : new Set(prev).add(g)));
  };
  const active = NAV.find(n => n.id === view)!;
  const activeGroup = GROUPS.find(g => g.id === active.group)!;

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
        {GROUPS.map(g => {
          const items = NAV.filter(n => n.group === g.id);
          const item = (n: typeof NAV[number]) => {
            const Icon = n.icon;
            const on = n.id === view;
            if (n.href) return (
              <a key={n.id} href={n.href} target="_blank" rel="noreferrer"
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-navy-200 hover:bg-navy-600 hover:text-white">
                <Icon className="h-4 w-4 shrink-0" /> <span className="flex-1">{n.label}</span> <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
              </a>
            );
            return (
              <button key={n.id} onClick={() => go(n.id)} aria-current={on ? 'page' : undefined}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm ${on ? 'bg-navy-600 text-white' : 'text-navy-200 hover:bg-navy-600 hover:text-white'}`}>
                <Icon className="h-4 w-4 shrink-0" /> <span className="flex-1">{n.label}</span>
                {counts[n.id] != null && <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-navy-100">{counts[n.id]}</span>}
              </button>
            );
          };
          if (!g.num) {
            // Overview and Admin are single links, not dropdowns.
            return (
              <div key={g.id} className={g.id === 'admin' ? 'mt-3 border-t border-white/10 pt-3' : 'mb-2'}>
                {items.map(item)}
              </div>
            );
          }
          const isOpen = open.has(g.id);
          return (
            <div key={g.id} className="mb-1">
              <button onClick={() => toggleGroup(g.id)} aria-expanded={isOpen}
                className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] font-semibold hover:bg-navy-600 ${active.group === g.id ? 'text-white' : 'text-navy-200'}`}>
                <span className={`h-2 w-2 shrink-0 rounded-full ${g.dot}`} />
                <span className="text-navy-300">{g.num}</span>
                <span className="flex-1 truncate whitespace-nowrap">{g.title}</span>
                <ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform ${isOpen ? '' : '-rotate-90'}`} />
              </button>
              {isOpen && (
                <div className="ml-3.5 border-l border-white/10 pl-1.5">
                  {items.map(item)}
                  {g.hint && <p className="px-3 pb-1 pt-1 text-[10px] leading-snug text-navy-300">{g.hint}</p>}
                </div>
              )}
            </div>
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
            <span className="hidden text-gray-500 sm:inline">{activeGroup.num ? `${activeGroup.num} ${activeGroup.title}` : activeGroup.title} /</span> <b className="truncate">{active.label}</b>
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
          <div className="mx-auto max-w-[1400px] p-4 sm:p-6">
            {view === 'home' && <Overview go={go} />}
            {view === 'feed' && <Feed initialServiceLine={feedServiceLine} onFilterApplied={clearFeedFilter} />}
            {view === 'services' && <ServiceLines openFeed={l => { setFeedServiceLine(l); go('feed'); }} />}
            {view === 'pipeline' && <Pipeline openNew={pendingNew === 'pipeline'} onNewHandled={clearPending} />}
            {view === 'contacts' && <Contacts openNew={pendingNew === 'contacts'} onNewHandled={clearPending} />}
            {view === 'assistant' && <Assistant />}
            {view === 'sources' && <Sources />}
            {view === 'report' && <WeeklyReport />}
            {view === 'campaign' && <Campaign />}
            {view === 'scoring' && <ScoringParameters />}
            {view === 'usage' && <UsageCost />}
          </div>
        </main>
      </div>
    </ToastProvider>
  );
}
