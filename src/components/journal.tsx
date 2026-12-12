import React, { useState, useEffect } from "react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar } from 'recharts';
import styles from "./styles/Journal.module.css";

interface Trade {
  id: string;
  date: string;
  pair: string;
  pnlUsd: number;
  usdToPhp: number;
}

interface JournalResponse {
  success: boolean;
  message?: string;
  data: Array<{
    id: number;
    date: string;
    pair: string;
    pnlUsd: string;
    usdToPhp: string;
  }>;
}

const Journal: React.FC = () => {
  const [trades, setTrades] = useState<Trade[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [usdToPhpRate, setUsdToPhpRate] = useState<number>(56.50);
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const currentDate = new Date();
    return `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}`;
  });
  const [chartView, setChartView] = useState<'weekly' | 'monthly'>('weekly');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    date: '',
    pair: '',
    pnlUsd: '',
    usdToPhp: ''
  });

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
            id: trade.id.toString(),
            date: trade.date,
            pair: trade.pair,
            pnlUsd: parseFloat(trade.pnlUsd),
            usdToPhp: parseFloat(trade.usdToPhp),
          }));
          setTrades(formattedTrades);
        } else if (data.message === 'Unauthorized') {
          window.location.href = '/login';
        }
      } catch (error) {
        console.error('Error fetching trades:', error);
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
          setFormData(prev => ({ ...prev, usdToPhp: data.rates.PHP.toString() }));
        }
      } catch (error) {
        console.error('Failed to fetch exchange rate, using default:', error);
      }
    };

    fetchExchangeRate();
  }, []);

  // Save trades to localStorage whenever they change (for backup)
  useEffect(() => {
    localStorage.setItem('tradingJournal', JSON.stringify(trades));
  }, [trades]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    
    try {
      const token = localStorage.getItem('token');
      
      if (editingId) {
        // Update existing trade via API
        const response = await fetch(`/api/journal/${editingId}`, {
          method: 'PUT',
          headers: { 
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
          },
          body: JSON.stringify({
            date: formData.date,
            pair: formData.pair,
            pnlUsd: parseFloat(formData.pnlUsd),
            usdToPhp: usdToPhpRate,
          }),
        });
        if (response.status === 401) {
          window.location.href = '/login';
          return;
        }
        const data = await response.json();
        if (!response.ok || !data.success) {
          setSaveError(data.message || 'Could not update the trade. Please try again.');
          return;
        }
        setTrades(trades.map(trade =>
          trade.id === editingId
            ? {
                ...trade,
                date: formData.date,
                pair: formData.pair.toUpperCase(),
                pnlUsd: parseFloat(formData.pnlUsd),
                usdToPhp: usdToPhpRate
              }
            : trade
        ));
        setEditingId(null);
      } else {
        // Add new trade via API
        const response = await fetch('/api/journal', {
          method: 'POST',
          headers: { 
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
          },
          body: JSON.stringify({
            date: formData.date,
            pair: formData.pair,
            pnlUsd: parseFloat(formData.pnlUsd),
            usdToPhp: usdToPhpRate,
          }),
        });
        if (response.status === 401) {
          window.location.href = '/login';
          return;
        }
        const data = await response.json();
        if (!response.ok || !data.success) {
          setSaveError(data.message || 'Could not add the trade. Please try again.');
          return;
        }
        const newTrade: Trade = {
          id: data.data.id.toString(),
          date: formData.date,
          pair: formData.pair.toUpperCase(),
          pnlUsd: parseFloat(formData.pnlUsd),
          usdToPhp: usdToPhpRate
        };
        setTrades([newTrade, ...trades]);
        setCurrentPage(1);
      }

      setFormData({
        date: '',
        pair: '',
        pnlUsd: '',
        usdToPhp: usdToPhpRate.toString()
      });
      setShowForm(false);
    } catch (error) {
      console.error('Error saving trade:', error);
      setSaveError('Could not save the trade. Please check your connection and try again.');
    }
  };

  const addTrade = () => {
    setEditingId(null);
    setFormData({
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
    setFormData({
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

  // Calculate stats for filtered trades
  const calculateStats = (tradeList: Trade[]) => {
    if (tradeList.length === 0) {
      return { totalTrades: 0, totalPnlUsd: 0, totalUsd: 0, totalPhp: 0, winRate: 0 };
    }

    const totalPnlUsd = tradeList.reduce((sum, t) => sum + t.pnlUsd, 0);
    const totalUsd = totalPnlUsd;
    const totalPhp = tradeList.reduce((sum, trade) => sum + trade.pnlUsd * trade.usdToPhp, 0);
    const wins = tradeList.filter(t => t.pnlUsd > 0).length;
    const winRate = (wins / tradeList.length) * 100;

    return {
      totalTrades: tradeList.length,
      totalPnlUsd,
      totalUsd,
      totalPhp,
      winRate
    };
  };

  const stats = calculateStats(filteredTrades);

  // Prepare weekly chart data
  const getWeeklyChartData = () => {
    const weeklyData: { [key: string]: { pnl: number } } = {};
    
    filteredTrades.forEach(trade => {
      const date = parseTradeDate(trade.date);
      const weekStart = new Date(date);
      weekStart.setDate(date.getDate() - date.getDay());
      const weekKey = formatDateInput(weekStart);
      
      if (!weeklyData[weekKey]) {
        weeklyData[weekKey] = { pnl: 0 };
      }
      weeklyData[weekKey].pnl += trade.pnlUsd;
    });

    return Object.entries(weeklyData)
      .map(([date, data]) => ({
        date: formatDate(date),
        pnl: data.pnl
      }))
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  };

  // Prepare monthly chart data
  const getMonthlyChartData = () => {
    const monthlyData: { [key: string]: { pnl: number } } = {};
    
    trades.forEach(trade => {
      const date = parseTradeDate(trade.date);
      const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      
      if (!monthlyData[monthKey]) {
        monthlyData[monthKey] = { pnl: 0 };
      }
      monthlyData[monthKey].pnl += trade.pnlUsd;
    });

    return Object.entries(monthlyData)
      .map(([date, data]) => ({
        date: date,
        pnl: data.pnl
      }))
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  };

  const weeklyChartData = getWeeklyChartData();
  const monthlyChartData = getMonthlyChartData();

  return (
    <div className={styles.journal}>
      <div className="container">
        <h1 className={styles.title}>Trading Journal</h1>
        <p className={styles.subtitle}>Track your trades and performance</p>

        {/* Stats Bar */}
        <div className={styles.statsBar}>
          <div className={styles.statItem}>
            <span className={styles.statLabel}>Total Trades:</span>
            <span className={styles.statValue}>{stats.totalTrades}</span>
          </div>
          <div className={styles.statItem}>
            <span className={styles.statLabel}>Total P/L USD:</span>
            <span className={`${styles.statValue} ${stats.totalPnlUsd >= 0 ? styles.profit : styles.loss}`}>
              ${stats.totalPnlUsd.toFixed(2)}
            </span>
          </div>
          <div className={styles.statItem}>
            <span className={styles.statLabel}>Total USD:</span>
            <span className={styles.statValue}>${stats.totalUsd.toFixed(2)}</span>
          </div>
          <div className={styles.statItem}>
            <span className={styles.statLabel}>Total PHP:</span>
            <span className={styles.statValue}>₱{stats.totalPhp.toFixed(2)}</span>
          </div>
          <div className={styles.statItem}>
            <span className={styles.statLabel}>USD/PHP Rate:</span>
            <span className={styles.statValue}>{usdToPhpRate.toFixed(4)}</span>
          </div>
          <div className={styles.statItem}>
            <span className={styles.statLabel}>Win Rate:</span>
            <span className={styles.statValue}>{stats.winRate.toFixed(1)}%</span>
          </div>
        </div>

        {/* Month Cards Section */}
        <div className={styles.monthsSection}>
          <div className={styles.monthsHeader}>
            <h2 className={styles.monthsTitle}>Month Journals</h2>
            <div className={styles.monthsHeaderActions}>
              <button 
                className={`${styles.chartButton} ${chartView === 'weekly' ? styles.active : ''}`}
                onClick={() => setChartView('weekly')}
              >
                Weekly
              </button>
              <button 
                className={`${styles.chartButton} ${chartView === 'monthly' ? styles.active : ''}`}
                onClick={() => setChartView('monthly')}
              >
                Monthly
              </button>
            </div>
          </div>
          
          <div className={styles.monthCardsGrid}>
            {/* All Time Card */}
            <div 
              className={`${styles.monthCard} ${selectedMonth === 'all' ? styles.active : ''}`}
            onClick={() => selectMonth('all')}
            >
              <div className={styles.monthCardHeader}>
                <h3 className={styles.monthCardTitle}>All Time</h3>
                <span className={styles.monthCardBadge}>{trades.length} trades</span>
              </div>
              <div className={styles.monthCardStats}>
                <div className={styles.monthCardStat}>
                  <span className={styles.monthCardStatLabel}>Total PnL</span>
                  <span className={`${styles.monthCardStatValue} ${stats.totalPnlUsd >= 0 ? styles.profit : styles.loss}`}>
                    ${stats.totalPnlUsd.toFixed(2)}
                  </span>
                </div>
                <div className={styles.monthCardStat}>
                  <span className={styles.monthCardStatLabel}>Win Rate</span>
                  <span className={styles.monthCardStatValue}>{stats.winRate.toFixed(1)}%</span>
                </div>
              </div>
            </div>

            {/* Month Cards */}
            {getAvailableMonths().map(({ month, count }) => (
              <div 
                key={month}
                className={`${styles.monthCard} ${selectedMonth === month ? styles.active : ''} ${count === 0 ? styles.emptyMonth : ''}`}
                onClick={() => selectMonth(month)}
              >
                <div className={styles.monthCardHeader}>
                  <h3 className={styles.monthCardTitle}>
                    {new Date(month + '-01').toLocaleDateString('en-US', { year: 'numeric', month: 'long' })}
                  </h3>
                  <span className={`${styles.monthCardBadge} ${count === 0 ? styles.emptyBadge : ''}`}>
                    {count > 0 ? `${count} trades` : 'Empty'}
                  </span>
                </div>
                {count > 0 ? (
                  <div className={styles.monthCardStats}>
                    <div className={styles.monthCardStat}>
                      <span className={styles.monthCardStatLabel}>PnL</span>
                      <span className={`${styles.monthCardStatValue} ${trades.filter(t => {
                        const date = new Date(t.date);
                        const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
                        return monthKey === month;
                      }).reduce((sum, t) => sum + t.pnlUsd, 0) >= 0 ? styles.profit : styles.loss}`}>
                        ${trades.filter(t => {
                          const date = new Date(t.date);
                          const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
                          return monthKey === month;
                        }).reduce((sum, t) => sum + t.pnlUsd, 0).toFixed(2)}
                      </span>
                    </div>
                    <div className={styles.monthCardStat}>
                      <span className={styles.monthCardStatLabel}>Win Rate</span>
                      <span className={styles.monthCardStatValue}>
                        {((trades.filter(t => {
                          const date = new Date(t.date);
                          const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
                          return monthKey === month;
                        }).filter(t => t.pnlUsd > 0).length / count) * 100).toFixed(1)}%
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className={styles.monthCardEmpty}>
                    <span className={styles.monthCardEmptyText}>No trades yet</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Chart Section */}
        <div className={styles.chartSection}>
          <h3 className={styles.chartTitle}>
            {chartView === 'weekly' ? 'Weekly PnL' : 'Monthly PnL'}
          </h3>
          <div className={styles.chartContainer}>
            <ResponsiveContainer width="100%" height={300}>
              {chartView === 'weekly' ? (
                <LineChart data={weeklyChartData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="date" />
                  <YAxis />
                  <Tooltip />
                  <Line 
                    type="monotone" 
                    dataKey="pnl" 
                    stroke="#667eea" 
                    strokeWidth={2}
                    dot={{ fill: '#667eea' }}
                  />
                </LineChart>
              ) : (
                <BarChart data={monthlyChartData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="date" />
                  <YAxis />
                  <Tooltip />
                  <Bar dataKey="pnl" fill="#667eea" />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>

        {/* Add Trade Button */}
        <button 
          className={styles.addButton}
          onClick={addTrade}
        >
          {showForm ? 'Cancel' : '+ Add Trade'}
        </button>

        {/* Trade Form */}
        {showForm && (
          <form className={styles.form} onSubmit={handleSubmit}>
            {saveError && <p className={styles.formError} role="alert">{saveError}</p>}
            <div className={styles.formRow}>
              <input
                type="date"
                value={formData.date}
                onChange={(e) => setFormData({...formData, date: e.target.value})}
                required
                className={styles.formInput}
              />
              <input
                type="text"
                placeholder="Pair (e.g., EURUSD)"
                value={formData.pair}
                onChange={(e) => setFormData({...formData, pair: e.target.value})}
                required
                className={styles.formInput}
              />
              <input
                type="number"
                step="0.01"
                placeholder="PnL USD"
                value={formData.pnlUsd}
                onChange={(e) => setFormData({...formData, pnlUsd: e.target.value})}
                required
                className={styles.formInput}
              />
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
              <div key={trade.id} className={`${styles.tradeCard} ${trade.pnlUsd >= 0 ? styles.profitCard : styles.lossCard}`}>
                <div className={styles.tradeCardHeader}>
                  <div className={styles.tradePair}>{trade.pair}</div>
                  <div className={`${styles.tradePnl} ${trade.pnlUsd >= 0 ? styles.profit : styles.loss}`}>
                    ${trade.pnlUsd.toFixed(2)}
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
                  <div className={styles.tradeDetail}>
                    <span className={styles.tradeDetailLabel}>PHP PnL:</span>
                    <span className={`${styles.tradeDetailValue} ${(trade.pnlUsd * trade.usdToPhp) >= 0 ? styles.profit : styles.loss}`}>
                      ₱{(trade.pnlUsd * trade.usdToPhp).toFixed(2)}
                    </span>
                  </div>
                </div>
                <div className={styles.tradeCardActions}>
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
                </div>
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
