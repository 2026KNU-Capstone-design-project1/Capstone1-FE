import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { assignRiskManager, getManagers } from '../../api/risks';

export default function ManagerAssignmentModal({ riskId, onClose, onAssigned }) {
  const [managers, setManagers] = useState([]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const searchRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    const previousFocus = document.activeElement;
    searchRef.current?.focus();
    getManagers({ signal: controller.signal })
      .then(setManagers)
      .catch(err => { if (err.name !== 'AbortError') setError(err.message || '담당자 목록을 불러오지 못했습니다.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => { controller.abort(); previousFocus?.focus?.(); };
  }, []);

  useEffect(() => {
    function handleKey(event) {
      if (event.key !== 'Escape') return;
      event.stopImmediatePropagation();
      if (saving) return;
      if (selected) setSelected(null);
      else onClose();
    }
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [onClose, saving, selected]);

  async function handleConfirm() {
    if (saving || !selected) return;
    setSaving(true);
    setError('');
    try {
      await assignRiskManager(riskId, selected.id);
      onAssigned(selected);
    } catch (err) {
      setError(err.message || '담당자를 지정하지 못했습니다.');
      setSaving(false);
    }
  }

  const filtered = managers.filter(manager => String(manager.name ?? '').toLocaleLowerCase('ko-KR').includes(query.trim().toLocaleLowerCase('ko-KR')));

  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/70 p-4" onMouseDown={event => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <section className="flex max-h-[calc(100dvh-32px)] w-full max-w-md flex-col overflow-hidden rounded-xl border border-app-border bg-app-surface p-6 text-app-text shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="manager-assignment-title">
        <div className="flex items-center justify-between gap-4">
          <h2 id="manager-assignment-title" className="text-xl font-bold">{selected ? '담당자 지정 확인' : '담당자 지정'}</h2>
          <button type="button" className="rounded-lg px-3 py-2 text-app-muted hover:bg-app-hover" onClick={onClose} disabled={saving} aria-label="담당자 지정 닫기">✕</button>
        </div>
        {selected ? (
          <div className="mt-6">
            <p className="break-words"><strong>{selected.name}</strong> ({selected.email || '이메일 없음'})님을 담당자로 지정하겠습니까?</p>
            {error && <p className="mt-4 text-sm text-app-danger" role="alert">{error}</p>}
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" className="rounded-lg border border-app-border px-5 py-2 hover:bg-app-hover disabled:opacity-50" onClick={() => { setSelected(null); setError(''); }} disabled={saving}>취소</button>
              <button type="button" className="rounded-lg bg-app-accent px-5 py-2 font-bold text-app-accent-text disabled:opacity-50" onClick={handleConfirm} disabled={saving}>{saving ? '지정 중...' : '확인'}</button>
            </div>
          </div>
        ) : (
          <>
            <label className="mt-5 block">
              <span className="sr-only">담당자 이름 검색</span>
              <input ref={searchRef} type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="이름 검색" className="h-11 w-full rounded-lg border border-app-border bg-app-control px-4 outline-none focus:border-app-accent" />
            </label>
            <div className="mt-4 min-h-24 overflow-y-auto" aria-live="polite">
              {loading ? <p className="py-6 text-center text-sm text-app-muted">담당자 목록을 불러오는 중입니다.</p>
                : error ? <p className="py-6 text-center text-sm text-app-danger" role="alert">{error}</p>
                  : filtered.length === 0 ? <p className="py-6 text-center text-sm text-app-muted">{query.trim() ? '검색 결과가 없습니다.' : '지정할 담당자가 없습니다.'}</p>
                    : filtered.map(manager => (
                      <button key={manager.id} type="button" onClick={() => { setError(''); setSelected(manager); }} className="flex w-full flex-col gap-1 rounded-lg px-4 py-3 text-left hover:bg-app-hover focus-visible:outline-2 focus-visible:outline-app-accent">
                        <span className="font-bold">{manager.name}</span>
                        <span className="break-all text-sm text-app-muted">{manager.email || '이메일 없음'}</span>
                      </button>
                    ))}
            </div>
          </>
        )}
      </section>
    </div>, document.body,
  );
}
