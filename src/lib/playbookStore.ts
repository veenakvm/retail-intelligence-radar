// The team's saved ICP playbook (Scoring tab), loaded once and shared by every page.
import { useSyncExternalStore } from 'react';
import { supabase } from './supabase';
import { DEFAULT_PLAYBOOK, mergePlaybook, type Playbook } from './icpPlaybook';

let current: Playbook = DEFAULT_PLAYBOOK;
let meta: { updated_at?: string; updated_by?: string | null; missing?: boolean } = {};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());

export async function loadPlaybook() {
  const { data, error } = await supabase.from('playbook_settings').select('data, updated_at, updated_by').eq('id', 1).maybeSingle();
  meta = error ? { missing: /playbook_settings|does not exist|schema cache/i.test(error.message) } : { updated_at: data?.updated_at, updated_by: data?.updated_by };
  current = mergePlaybook(data?.data as Partial<Playbook> | undefined);
  emit();
}
export function setPlaybook(p: Playbook, m: typeof meta) { current = p; meta = m; emit(); }
export const getPlaybook = () => current;
export const playbookMeta = () => meta;
const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };
export const usePlaybook = () => useSyncExternalStore(subscribe, getPlaybook);
