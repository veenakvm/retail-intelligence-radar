import { useRef, useState } from 'react';
import { ExternalLink, Globe, Newspaper, Send, Sparkles } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { formatDate } from '../lib/format';
import { PageHeader } from '../components/ui';

interface Source { n: number; title: string; url: string; publisher: string; published_at: string | null; company: string | null }
interface Message { role: 'user' | 'assistant'; content: string; sources?: Source[]; error?: boolean }

const WEB_SUGGESTIONS = [
  'Give me a sales research brief on Croma',
  'What has Lenskart announced about its app and e-commerce platform in the last year?',
  'Who leads technology and digital at Tata CLiQ? Give sources.',
  'Is Nykaa hiring for QA or test automation right now?',
];

const SUGGESTIONS = [
  'Which jewellery retailers in India announced expansion recently?',
  'Which US retailers raised funding or were acquired this month?',
  'Which accounts look like the best AlgoShack prospects right now, and why?',
  'What should I ask a retail CIO at a company that is modernising store systems?',
];

export default function Assistant() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'web' | 'radar'>('web');
  const web = mode === 'web';
  const endRef = useRef<HTMLDivElement>(null);

  const ask = async (question: string) => {
    const q = question.trim();
    if (!q || busy) return;
    const history = messages.filter(m => !m.error).map(m => ({ role: m.role, content: m.content }));
    setMessages(m => [...m, { role: 'user', content: q }]);
    setInput('');
    setBusy(true);
    const { data, error } = await supabase.functions.invoke('ask', { body: { question: q, history, mode } });
    let reply: Message;
    if (error) {
      let detail = error.message;
      try { detail = (await (error as { context?: Response }).context?.json())?.error ?? detail; } catch { /* keep default */ }
      reply = { role: 'assistant', content: `Could not get an answer: ${detail}`, error: true };
    } else {
      reply = { role: 'assistant', content: data.answer, sources: data.sources };
    }
    setMessages(m => [...m, reply]);
    setBusy(false);
    setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
  };

  return (
    <>
      <PageHeader eyebrow="01 · Catch the signal" title="Ask the Retail Radar"
        sub="Research any company on the web, or ask about the articles the radar has collected. Every answer has numbered links to its sources." />
      <div className="grid gap-3 lg:grid-cols-[1.5fr_1fr]">
        <div className="card flex h-[560px] flex-col p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold"><Sparkles className="h-4 w-4 text-brand-500" /> Retail Intelligence Assistant</h3>
            <div className="flex rounded-lg border border-line p-0.5 text-[11px] font-semibold">
              <button type="button" className={`flex items-center gap-1 rounded-md px-2.5 py-1 ${web ? 'bg-brand-500 text-white' : 'text-gray-600'}`} onClick={() => setMode('web')} disabled={busy}><Globe className="h-3 w-3" /> Any company (web)</button>
              <button type="button" className={`flex items-center gap-1 rounded-md px-2.5 py-1 ${!web ? 'bg-brand-500 text-white' : 'text-gray-600'}`} onClick={() => setMode('radar')} disabled={busy}><Newspaper className="h-3 w-3" /> Radar articles</button>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto py-3">
            {messages.length === 0 && (
              <div className="max-w-[85%] rounded-xl bg-[#f1f4f8] p-3 text-xs leading-relaxed">
                {web
                  ? 'Name any company, even one that is not in the radar or the pipeline, and I will research it on the web: what they do, recent news, technology and QA signals, people to approach and the AlgoShack angle. Nothing is added to the pipeline or saved.'
                  : 'Ask which companies show expansion or funding signals, which accounts may fit AlgoShack, or what to ask a retail CIO. I answer from the collected articles and cite each one.'}
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} className={`my-2 max-w-[85%] rounded-xl p-3 text-xs leading-relaxed whitespace-pre-wrap ${
                m.role === 'user' ? 'ml-auto bg-brand-50' : m.error ? 'bg-red-50 text-red-700' : 'bg-[#f1f4f8]'}`}>
                {m.role === 'assistant' && !m.error ? <Formatted text={m.content} /> : m.content}
                {m.sources && m.sources.length > 0 && (
                  <ol className="mt-3 space-y-1 border-t border-line pt-2">
                    {m.sources.map(s => (
                      <li key={s.n} className="text-[11px]">
                        <a href={s.url} target="_blank" rel="noreferrer" className="text-brand-600 hover:underline">
                          [{s.n}] {s.title} <ExternalLink className="inline h-3 w-3" />
                        </a>
                        <span className="text-gray-500">{s.publisher ? ` · ${s.publisher}` : ''}{s.published_at ? ` · ${formatDate(s.published_at)}` : ''}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            ))}
            {busy && <div className="my-2 inline-block rounded-xl bg-[#f1f4f8] p-3 text-xs text-gray-500">{web ? 'Searching the web… this can take up to a minute.' : 'Researching the collected articles…'}</div>}
            <div ref={endRef} />
          </div>
          <form className="flex gap-2 border-t border-line pt-3" onSubmit={e => { e.preventDefault(); ask(input); }}>
            <input className="field flex-1" value={input} onChange={e => setInput(e.target.value)} placeholder={web ? 'Name a company or ask a question, e.g. "Research brief on Croma"' : 'Ask about retail investments, expansion or opportunities…'} />
            <button className="btn-primary" disabled={busy || !input.trim()}><Send className="h-3.5 w-3.5" /> Send</button>
          </form>
        </div>
        <div className="card p-4">
          <h3 className="mb-3 text-sm font-bold">Try asking</h3>
          <div className="space-y-2">
            {(web ? WEB_SUGGESTIONS : SUGGESTIONS).map(s => (
              <button key={s} className="btn w-full justify-start text-left font-medium" disabled={busy} onClick={() => ask(s)}>{s}</button>
            ))}
          </div>
          <p className="mt-4 text-[11px] text-[#6c788a]">
            {web
              ? 'Web answers use public pages only and say "not found" rather than guess. Nothing is saved or added to the pipeline; only the cost is counted on Usage & cost. Each question costs roughly ₹5–25 and pauses when the monthly web-search budget is reached.'
              : 'The assistant separates what sources report from its own inferences. In this mode it uses only the collected articles; if something is not there, it says so.'}
          </p>
        </div>
      </div>
    </>
  );
}

/** Light formatting for answers: headings (#), bullets and **bold**, without rendering any HTML. */
function Formatted({ text }: { text: string }) {
  const inline = (line: string) => line.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <b key={i}>{part.slice(2, -2)}</b> : part);
  return (
    <div className="whitespace-normal">
      {text.split('\n').map((raw, i) => {
        const line = raw.trimEnd();
        if (!line.trim()) return <div key={i} className="h-2" />;
        const h = line.match(/^#{1,4}\s+(.*)$/);
        if (h) return <div key={i} className="mt-2 font-bold text-[13px]">{inline(h[1])}</div>;
        const li = line.match(/^(\s*)[-*•]\s+(.*)$/);
        if (li) return <div key={i} className="flex gap-1.5" style={{ paddingLeft: li[1].length * 6 }}><span>•</span><span>{inline(li[2])}</span></div>;
        return <div key={i}>{inline(line)}</div>;
      })}
    </div>
  );
}
