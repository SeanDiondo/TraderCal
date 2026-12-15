import React, { useState, useEffect } from "react";
import styles from "./styles/Journal.module.css";
import { journalPnlInCurrency } from '../utils/journalAnalytics';
import type { JournalCurrency } from '../utils/journalAnalytics';
import JournalAnalytics from './journalAnalytics';

import { Link } from 'react-router-dom';
import { downloadJournal, type JournalEntry as Trade } from '../utils/journalCsv';

const priceFields = [
  ['entryPrice', 'Entry Price'],
  ['takeProfit', 'Take Profit'],
  ['stopLoss', 'Stop Loss'],
] as const;
const emptyPrices = { entryPrice: '', takeProfit: '', stopLoss: '' };

interface JournalResponse {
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
  const [trades, setTrades] = useState<Trade[]>([]);
  const dateField = React.useRef<HTMLInputElement>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [usdToPhpRate, setUsdToPhpRate] = useState<number>(56.50);
  const [displayCurrency, setDisplayCurrency] = useState<JournalCurrency>('USD');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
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
    const fetchTrades = async () => {
      try {
        const token = localStorage.getItem('token');
        const response = await fetch('/api/journal', {
          headers: {
            'Authorization': `Bearer ${token}`,
          },
        });
        const data: JournalResponse = await response.json();
        if (data.success) {
          const formattedTrades = data.data.map((trade) => ({
            id: trade.id.toString(), signalId:trade.signalId,
            entryPrice: trade.entryPrice,
            takeProfit: trade.takeProfit,
            stopLoss: trade.stopLoss,
            date: trade.date,
            pair: trade.pair,
            pnlUsd: parseFloat(trade.pnlUsd),
            usdToPhp: parseFloat(trade.usdToPhp),
          }));
          setTrades(formattedTrades.filter((trade) => Number.isFinite(trade.pnlUsd) && Number.isFinite(trade.usdToPhp)));
        } else if (data.message === 'Unauthorized') {
          window.location.href = '/login';
        } else {
          setLoadError(data.message || 'Could not load journal entries.');
        }
      } catch (error) {
        console.error('Error fetching trades:', error);
        setLoadError('Could not load journal entries. Check your connection and retry.');
      } finally {
        setLoadingTrades(false);
      }
    };

    fetchTrades();
  }, []);

  // Fetch real-time USD/PHP exchange rate
  useEffect(() => {
    const fetchExchangeRate = async () => {
      try {
        const response = await fetch('https://api.exchangerate-api.com/v4/latest/USD');
        const data = await response.json();
        if (data.rates && data.rates.PHP) {
          setUsdToPhpRate(data.rates.PHP);
        }
      } catch (error) {
        console.error('Failed to fetch exchange rate, using default:', error);
      }
    };

    fetchExchangeRate();
  }, []);



  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    
    try {
      const token = localStorage.getItem('token');
      const conversionRate = editingId
        ? Number(formData.usdToPhp) || usdToPhpRate
        : usdToPhpRate;
      
      const entry = {
        date: formData.date,
        pair: formData.pair.trim().toUpperCase(),
        pnlUsd: Number(formData.pnlUsd),
        usdToPhp: conversionRate,
        entryPrice: formData.entryPrice || null,
        takeProfit: formData.takeProfit || null,
        stopLoss: formData.stopLoss || null,
      };
      const response = await fetch(editingId ? `/api/journal/${editingId}` : '/api/journal', {
        method: editingId ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify(entry),
      });
      if (response.status === 401) {
        window.location.assign('/login');
        return;
      }
      const data = await response.json();
      if (!response.ok || !data.success) {
        setSaveError(data.message || 'Could not save the trade. Please try again.');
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
      setEditingId(null);
      setShowForm(false);
    } catch (error) {
      console.error('Error saving trade:', error);
      setSaveError('Could not save the trade. Please check your connection and try again.');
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
      usdToPhp: usdToPhpRate.toString()
    });
    setShowForm(true);
  };

  const deleteTrade = async (id: string) => {
    const confirmed = window.confirm('Are you sure you want to delete this trade?');
    if (!confirmed) return;

    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`/api/journal/${id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });
      const data = await response.json();
      if (data.success) {
        setTrades(trades.filter(trade => trade.id !== id));
      } else if (data.message === 'Unauthorized') {
        window.location.href = '/login';
      } else {
        alert('Failed to delete trade. Please try again.');
      }
    } catch (error) {
      console.error('Error deleting trade:', error);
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

  // Get unique months from trades with trade counts
  const getAvailableMonths = () => {
    const monthCounts: { [key: string]: number } = {};
    
    trades.forEach(trade => {
      const date = parseTradeDate(trade.date);
      const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      monthCounts[monthKey] = (monthCounts[monthKey] || 0) + 1;
    });
    
    // Add current month even if empty to allow adding trades for current month
    const currentDate = new Date();
    const currentMonth = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}`;
    if (!monthCounts[currentMonth]) {
      monthCounts[currentMonth] = 0;
    }
    
    return Array.from(Object.entries(monthCounts))
      .map(([month, count]) => ({ month, count }))
      .sort((a, b) => b.month.localeCompare(a.month));
  };

  // Filter trades by selected month
  const getFilteredTrades = () => {
    if (selectedMonth === 'all') return trades;
    return trades.filter(trade => {
      const date = parseTradeDate(trade.date);
      const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      return monthKey === selectedMonth;
    });
  };

  // Pagination logic
  const ITEMS_PER_PAGE = 10;
  const filteredTrades = getFilteredTrades();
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

  const monthTrades = (month: string) => trades.filter((trade) => {
    const date = parseTradeDate(trade.date);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}` === month;
  });
  return (
    <div className={styles.journal}>
      <div className="container">
        <h1 className={styles.title}>Trading Journal</h1>
        <p className={styles.subtitle}>Realized performance · <Link to="/cryogenesis">Open Cryogenesis trades</Link></p>

        <JournalAnalytics trades={trades} loading={loadingTrades} error={loadError} currency={displayCurrency} onCurrencyChange={setDisplayCurrency} />

        <section className={styles.monthsSection} aria-label="Month journals">
          <h2 className={styles.monthsTitle}>Month journals</h2>
          <div className={styles.monthCardsGrid}>
            {['all', ...getAvailableMonths().map(item => item.month)].map(month => {
              const entries = month === 'all' ? trades : monthTrades(month);
              const count = entries.length;
              const pnl = count ? sumPnl(entries) : null;
              const wins = entries.filter(t => t.pnlUsd > 0).length;
              const label = month === 'all' ? 'All time' :
                parseTradeDate(month + '-01').toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
              return (
                <button key={month} type="button" className={styles.monthCard}
                  aria-pressed={selectedMonth === month} onClick={() => selectMonth(month)}>
                  <span className={styles.monthCardHeader}>
                    <strong>{label}</strong>
                    <span>{count} {count === 1 ? 'trade' : 'trades'}</span>
                  </span>
                  <span className={styles.monthCardStats}>
                    <span>Net P&amp;L<strong className={pnl ? (pnl > 0 ? styles.profit : styles.loss) : undefined}>
                      {pnl === null ? '—' : formatDisplayPnl(pnl)}
                    </strong></span>
                    <span>Win rate<strong>{count ? (wins / count * 100).toFixed(1) + '%' : '—'}</strong></span>
                  </span>
                  <span className={styles.winTrack} aria-hidden="true">
                    <span style={{ width: count ? (wins / count * 100) + '%' : '0%' }} />
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <div className={styles.journalActions}>
          <button type="button" className={styles.addButton} onClick={addTrade}>
            {showForm ? 'Cancel' : '+ Add Trade'}
          </button>
          <button type="button" className={styles.exportButton}
            disabled={!filteredTrades.length || loadingTrades || !!loadError}
            onClick={() => downloadJournal(filteredTrades, selectedMonth)}>
            Export CSV · {selectedMonth === 'all' ? 'All Time' :
              parseTradeDate(selectedMonth + '-01').toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}
          </button>
        </div>

        {/* Trade Form */}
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
              <button type="submit" className={styles.submitButton}>
                {editingId ? 'Update' : 'Add'}
              </button>
            </div>
          </form>
        )}

        {/* Trade Cards */}
        <div className={styles.tradesGrid}>
          {filteredTrades.length === 0 ? (
            <div className={styles.noTrades}>
              {selectedMonth === 'all' 
                ? 'No trades recorded yet. Click "Add Trade" to start tracking.'
                : 'No trades for this month. Select a different month or add a new trade.'}
            </div>
          ) : (
            paginatedTrades.map((trade) => (
              <div key={trade.id} className={styles.tradeCard}>
                <div className={styles.tradeCardHeader}>
                  <div className={styles.tradePair}>{trade.pair}</div>
                  <div className={`${styles.tradePnl} ${trade.pnlUsd > 0 ? styles.profit : trade.pnlUsd < 0 ? styles.loss : ''}`}>
                    {pnlInDisplayCurrency(trade) === null ? '—' : formatDisplayPnl(pnlInDisplayCurrency(trade)!)}
                  </div>
                </div>
                <div className={styles.tradeCardBody}>
                  <div className={styles.tradeDetail}>
                    <span className={styles.tradeDetailLabel}>Date:</span>
                    <span className={styles.tradeDetailValue}>{formatDate(trade.date)}</span>
                  </div>
                  <div className={styles.tradeDetail}>
                    <span className={styles.tradeDetailLabel}>USD/PHP:</span>
                    <span className={styles.tradeDetailValue}>{trade.usdToPhp.toFixed(4)}</span>
                  </div>
                  {priceFields.map(([field, label]) => trade[field] && (
                    <div key={field} className={styles.tradeDetail}>
                      <span className={styles.tradeDetailLabel}>{label}</span>
                      <span className={styles.tradeDetailValue}>{trade[field]}</span>
                    </div>
                  ))}
                </div>
                {trade.signalId ? <Link to={'/cryogenesis#'+trade.signalId}>View Cryogenesis trade</Link> : <div className={styles.tradeCardActions}>
                  <button 
                    className={styles.editButton}
                    onClick={() => editTrade(trade)}
                  >
                    Edit
                  </button>
                  <button 
                    className={styles.deleteButton}
                    onClick={() => deleteTrade(trade.id)}
                  >
                    Delete
                  </button>
                </div>}
              </div>
            ))
          )}
        </div>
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
      </div>
    </div>
  );
};

export default Journal;
