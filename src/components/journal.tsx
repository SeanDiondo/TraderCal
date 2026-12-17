import React, { useState, useEffect } from "react";
import styles from "./styles/Journal.module.css";
import { journalPnlInCurrency } from '../utils/journalAnalytics';
import type { JournalCurrency } from '../utils/journalAnalytics';
import JournalAnalytics from './journalAnalytics';

import { Link } from 'react-router-dom';
import { downloadJournal, type JournalEntry as Trade } from '../utils/journalCsv';

import { priceFields, useJournalRate } from './useJournalRate';
const emptyPrices = { entryPrice: '', takeProfit: '', stopLoss: '' };

interface JournalResponse {
  next?: number;
  success: boolean;
  message?: string;
  data: Array<{
    id: number;
    signalId?: string | null;
    entryPrice: string | null;
    takeProfit: string | null;
    stopLoss: string | null;
    date: string;
    pair: string;
    pnlUsd: string;
    usdToPhp: string;
  }>;
}

const Journal: React.FC = () => {
  const [view, setView] = useState<'Dashboard' | 'Trade log' | 'Monthly'>(
    new URLSearchParams(location.search).has('month') ? 'Trade log' : 'Dashboard');
  const navigation = [
    ['Dashboard', 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z'],
    ['Trade log', 'M3 5h18v14H3z M3 10h18 M3 15h18 M9 5v14'],
    ['Monthly', 'M3 5h18v16H3z M3 10h18 M8 3v4 M16 3v4 M8 15h2 M14 15h2'],
  ] as const;
  const [trades, setTrades] = useState<Trade[]>([]);
  const dateField = React.useRef<HTMLInputElement>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const { rate: usdToPhpRate, failed, retry } = useJournalRate();
  const [displayCurrency, setDisplayCurrency] = useState<JournalCurrency>('USD');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const requested = new URLSearchParams(location.search).get('month');
    if (requested && /^\d{4}-(0[1-9]|1[0-2])$/.test(requested)) return requested;
    const currentDate = new Date();
    return `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}`;
  });
  const [loadingTrades, setLoadingTrades] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    ...emptyPrices,
    date: '',
    pair: '',
    pnlUsd: '',
    usdToPhp: ''
  });

  useEffect(() => {
    if (showForm) dateField.current?.focus();
  }, [editingId, showForm]);

  const parseTradeDate = (dateString: string) => {
    const match = dateString.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return match
      ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
      : new Date(dateString);
  };

  const formatDateInput = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // Load trades from API on mount
  useEffect(() => {
    const controller = new AbortController();
    const fetchTrades = async () => {
      try {
        const trades: Trade[] = [];
        let after = 0;
        do {
          const response = await fetch('/api/journal' + (after ? '?after=' + after : ''), {
            cache: 'no-store', signal: controller.signal,
          });
          if (response.status === 401) {
            window.location.href = '/login';
            return;
          }
          const data: JournalResponse = await response.json();
          if (!response.ok || !data.success || (data.next && data.next <= after)) throw Error();
          for (const trade of data.data) {
            const pnlUsd = parseFloat(trade.pnlUsd);
            const usdToPhp = parseFloat(trade.usdToPhp);
            if (Number.isFinite(pnlUsd) && Number.isFinite(usdToPhp))
              trades.push({ ...trade, id: String(trade.id), pnlUsd, usdToPhp });
          }
          after = data.next ?? 0;
        } while (after);
        setTrades(trades);
      } catch {
        if (!controller.signal.aborted) setLoadError('Could not load journal entries. Check your connection and retry.');
      } finally {
        if (!controller.signal.aborted) setLoadingTrades(false);
      }
    };
    void fetchTrades();
    return () => controller.abort();
  }, []);

  const conversionRate = (editingId && Number(formData.usdToPhp)) || usdToPhpRate;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    
    try {
      if (!conversionRate) return;
      const entry = {
        date: formData.date,
        pair: formData.pair.trim().toUpperCase(),
        pnlUsd: Number(formData.pnlUsd),
        usdToPhp: conversionRate,
        entryPrice: formData.entryPrice || null,
        takeProfit: formData.takeProfit || null,
        stopLoss: formData.stopLoss || null,
      };
      const response = await fetch(editingId ? `/api/journal?id=${editingId}` : '/api/journal', {
        method: editingId ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(entry),
      });
      if (response.status === 401) {
        window.location.assign('/login');
        return;
      }
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success || !data.data?.id) {
        setSaveError(response.status === 400 && data?.message ? data.message :
          response.status === 404 && data?.message === 'Journal entry not found'
            ? 'Trade not found. Refresh the journal to see the latest entries.'
            : 'The server could not confirm your save. Refresh the journal before retrying.');
        return;
      }
      const saved = {
        ...entry,
        id: String(data.data.id),
        pnlUsd: Number(data.data.pnlUsd),
        usdToPhp: Number(data.data.usdToPhp),
      };
      setTrades(previous => editingId
        ? previous.map(trade => trade.id === editingId ? saved : trade)
        : [saved, ...previous]);
      if (selectedMonth !== 'all') selectMonth(entry.date.slice(0, 7));
      else setCurrentPage(1);
      setView("Trade log");
      setEditingId(null);
      setShowForm(false);
    } catch {
      setSaveError('Could not confirm the save. Refresh the journal before retrying.');
    }
  };

  const addTrade = () => {
    setSaveError(null);
    if (showForm) {
      setEditingId(null);
      setShowForm(false);
      return;
    }
    setEditingId(null);
    setFormData({
      ...emptyPrices,
      date: formatDateInput(new Date()),
      pair: '',
      pnlUsd: '',
      usdToPhp: ''
    });
    setShowForm(true);
  };

  const deleteTrade = async (id: string) => {
    const confirmed = window.confirm('Are you sure you want to delete this trade?');
    if (!confirmed) return;

    try {
      const response = await fetch(`/api/journal?id=${id}`, {
        method: 'DELETE',
        cache: 'no-store',
      });
      const data = await response.json();
      if (data.success) {
        setTrades(trades.filter(trade => trade.id !== id));
      } else if (data.message === 'Unauthorized') {
        window.location.href = '/login';
      } else {
        alert('Failed to delete trade. Please try again.');
      }
    } catch {
      alert('Error deleting trade. Please try again.');
    }
  };

  const editTrade = (trade: Trade) => {
    setSaveError(null);
    setFormData({
      entryPrice: trade.entryPrice ?? '',
      takeProfit: trade.takeProfit ?? '',
      stopLoss: trade.stopLoss ?? '',
      date: trade.date,
      pair: trade.pair,
      pnlUsd: trade.pnlUsd.toString(),
      usdToPhp: trade.usdToPhp.toString()
    });
    setEditingId(trade.id);
    setShowForm(true);
  };

  const formatDate = (dateString: string) => {
    return parseTradeDate(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  const months = React.useMemo(() => {
    const groups = new Map<string, Trade[]>();
    groups.set(formatDateInput(new Date()).slice(0, 7), []);
    for (const trade of trades) {
      const month = trade.date.slice(0, 7);
      if (!groups.has(month)) groups.set(month, []);
      groups.get(month)!.push(trade);
    }
    return groups;
  }, [trades]);

  const ITEMS_PER_PAGE = 10;
  const filteredTrades = [...(selectedMonth === 'all' ? trades : months.get(selectedMonth) ?? [])]
    .sort((a,b) => b.date.localeCompare(a.date) || Number(b.id) - Number(a.id));
  const totalPages = Math.ceil(filteredTrades.length / ITEMS_PER_PAGE);
  const displayedPage = Math.min(currentPage, Math.max(totalPages, 1));
  const paginatedTrades = filteredTrades.slice(
    (displayedPage - 1) * ITEMS_PER_PAGE,
    displayedPage * ITEMS_PER_PAGE
  );

  const selectMonth = (month: string) => {
    setCurrentPage(1);
    setSelectedMonth(month);
  };

  const formatDisplayPnl = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: displayCurrency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
  const pnlInDisplayCurrency = (trade: Trade) => journalPnlInCurrency(trade, displayCurrency);
  const sumPnl = (list: Trade[]) => {
    let total = 0;
    for (const trade of list) {
      const value = pnlInDisplayCurrency(trade);
      if (value === null) return null;
      total += value;
    }
    return total;
  };

  const monthKeys = ['all', ...Array.from(new Set([...months.keys(), selectedMonth]))
    .filter(m => m !== 'all').sort().reverse()];
  const monthName = (m: string) => m === 'all' ? 'All time' :
    parseTradeDate(m + '-01').toLocaleDateString('en-US', {month:'long', year:'numeric'});
  const openLog = (month: string) => {
    selectMonth(month);
    setView('Trade log');
    window.scrollTo(0, 0);
  };
  const result = (amount: number | null) => amount === null ? '—' :
    <strong className={amount > 0 ? styles.positive : amount < 0 ? styles.negative : undefined}>
      {amount > 0 && '+'}{formatDisplayPnl(amount)}
    </strong>;
  return (
    <div className={styles.journal}>
      <aside className={styles.side}>
        <h1>Trading journal</h1>
        <button className={styles.addButton} disabled={loadingTrades} onClick={addTrade}>
          {showForm ? 'Cancel' : '+ Add trade'}
        </button>
        <nav aria-label="Journal views">
          {navigation.map(([name,path]) => <button key={name} aria-pressed={view === name}
            onClick={() => { setView(name); window.scrollTo(0,0); }}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d={path}/></svg>
            {name}
          </button>)}
        </nav>
        <Link to="/cryogenesis">Cryogenesis ↗</Link>
      </aside>
      <div className={styles.content}>
        {showForm && (
          <form className={styles.form} onSubmit={handleSubmit}>
            {saveError && <p className={styles.formError} role="alert">{saveError}</p>}
            <div className={styles.formRow}>
              <input
                ref={dateField} aria-label="Trade date" type="date"
                value={formData.date}
                onChange={(e) => setFormData({...formData, date: e.target.value})}
                required
                className={styles.formInput}
              />
              <input
                type="text"
                aria-label="Pair" placeholder="Pair (e.g., EURUSD)"
                value={formData.pair}
                onChange={(e) => setFormData({...formData, pair: e.target.value})}
                required
                className={styles.formInput}
              />
              <input
                type="number"
                step="0.01"
                aria-label="PnL in USD" placeholder="PnL USD"
                value={formData.pnlUsd}
                onChange={(e) => setFormData({...formData, pnlUsd: e.target.value})}
                required
                className={styles.formInput}
              />
              {priceFields.map(([field, label]) => (
                <label key={field} className={styles.priceField}>
                  <span>{label} <small>(optional)</small></span>
                  <input type="number" step="any" min="0" inputMode="decimal"
                    name={field} value={formData[field]} className={styles.formInput}
                    onChange={e => setFormData({ ...formData, [field]: e.target.value })}
                  />
                </label>
              ))}
              <span>USD to PHP · {conversionRate?.toFixed(4) ?? (failed
                ? <button type="button" onClick={retry}>Retry rate</button> : 'Loading…')}</span>
              <button type="submit" disabled={!conversionRate} className={styles.submitButton}>
                {editingId ? 'Update' : 'Add'}
              </button>
            </div>
          </form>
        )}


          {view === 'Dashboard' && <JournalAnalytics trades={trades} loading={loadingTrades} error={loadError}
            currency={displayCurrency} onCurrencyChange={setDisplayCurrency} openLog={openLog} />}
        {view !== 'Dashboard' && <>
          <header className={styles.analyticsHeader}>
            <h2>{view}</h2>
            <div className={styles.filters}>
              {view === 'Trade log' && <select aria-label="Journal month" value={selectedMonth} onChange={e => selectMonth(e.target.value)}>
                {monthKeys.map(m => <option key={m} value={m}>{monthName(m)}</option>)}
              </select>}
              <div className={styles.currencyToggle}>{(['USD','PHP'] as const).map(c =>
                <button key={c} aria-pressed={displayCurrency === c} className={displayCurrency === c ? styles.currencyActive : ''}
                  onClick={() => setDisplayCurrency(c)}>{c}</button>)}</div>
              {view === 'Trade log' && <button className={styles.exportButton} disabled={!filteredTrades.length || loadingTrades || !!loadError}
                onClick={() => downloadJournal(filteredTrades, selectedMonth)}>Export CSV</button>}
            </div>
          </header>
          {loadingTrades ? <p role="status">Loading trades…</p> : loadError ? <p role="alert">{loadError} <button onClick={() => location.reload()}>Retry</button></p> :
          view === 'Monthly' ? <section className={styles.panel}>
            <div className={styles.scroll}><table>
              <thead><tr><th>Month</th><th>Trades</th><th>Win rate</th><th>Net P&amp;L</th><th>Export</th></tr></thead>
              <tbody>{monthKeys.map(m => {
                const rows = m === 'all' ? trades : months.get(m) ?? [];
                const wins = rows.filter(t => t.pnlUsd > 0).length;
                return <tr key={m}><td><button onClick={() => openLog(m)}>{monthName(m)} ↗</button></td>
                  <td>{rows.length}</td><td>{rows.length ? (wins / rows.length * 100).toFixed(1) + '%' : '—'}</td>
                  <td>{result(rows.length ? sumPnl(rows) : null)}</td>
                  <td><button disabled={!rows.length} aria-label={'Export ' + monthName(m)} onClick={() => downloadJournal(rows,m)}>CSV ↓</button></td>
                </tr>;
              })}</tbody>
            </table></div>
          </section> : <>
          <section className={styles.panel}>
            <div className={styles.panelHead}><h3>{filteredTrades.length} trades</h3>
              <span>Net P&amp;L {result(filteredTrades.length ? sumPnl(filteredTrades) : null)}</span></div>
            {filteredTrades.length ? <div className={styles.scroll} tabIndex={0} role="region" aria-label="Trade details">
              <table className={styles.log}>
                <thead><tr><th>Pair</th><th>Date</th><th>Net P&amp;L</th><th>Entry</th><th>Stop loss</th><th>Take profit</th><th>USD/PHP</th><th>Actions</th></tr></thead>
                <tbody>{paginatedTrades.map(t => <tr key={t.id}>
                  <td><strong>{t.pair}</strong></td><td>{formatDate(t.date)}</td><td>{result(pnlInDisplayCurrency(t))}</td>
                  <td>{t.entryPrice ?? '—'}</td><td>{t.stopLoss ?? '—'}</td><td>{t.takeProfit ?? '—'}</td><td>{t.usdToPhp.toFixed(4)}</td>
                  <td>{t.signalId ? <Link to={'/cryogenesis#'+t.signalId}>View signal ↗</Link> : <>
                    <button onClick={() => editTrade(t)}>Edit</button>
                    <button className={styles.negative} onClick={() => deleteTrade(t.id)}>Delete</button>
                  </>}</td></tr>)}</tbody>
              </table>
            </div> : <p className={styles.chartEmpty}>No trades for this period.</p>}
          </section>
        {totalPages > 1 && (
          <nav className={styles.pagination} aria-label="Trade pages">
            <button
              type="button"
              className={styles.pageButton}
              onClick={() => setCurrentPage(Math.max(displayedPage - 1, 1))}
              disabled={displayedPage === 1}
            >
              Previous
            </button>
            <span className={styles.pageStatus}>
              Page {displayedPage} of {totalPages}
            </span>
            <button
              type="button"
              className={styles.pageButton}
              onClick={() => setCurrentPage(Math.min(displayedPage + 1, totalPages))}
              disabled={displayedPage === totalPages}
            >
              Next
            </button>
          </nav>
        )}

          </>}
        </>}
      </div>
    </div>
  );
};

export default Journal;
