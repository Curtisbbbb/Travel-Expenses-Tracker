// Travel tracker with multiple countries
const STORAGE_KEY = 'travel-tracker-v2';
const SYNC_KEY = 'travel-sync-id';
const $t = (id) => document.getElementById(id);

// Initialize Supabase client
const supabaseUrl = 'https://xyzcompletely.random.supabase.co';  // You'll need to replace this with your Supabase URL
const supabaseKey = 'public-anon-key';  // You'll need to replace this with your public anon key
const supabase = window.supabase.createClient(supabaseUrl, supabaseKey);

// DOM Elements - initialize after document is ready
let countryNameEl, dailyTargetEl, remainingBudgetEl, categorySelectEl, dateEl, amountEl, descEl,
    addBtn, clearBtn, expensesListEl, categoryFiltersEl, dailyAverageEl,
    maxSpendDayEl, topCategoryEl, expenseChart = null;

// Initialize all DOM elements and event handlers when document is ready
document.addEventListener('DOMContentLoaded', () => {
    // Initialize main app elements
    countryNameEl = $t('countryName');
    dailyTargetEl = $t('dailyTarget');
    remainingBudgetEl = $t('remainingBudget');
    categorySelectEl = $t('expenseCategory');
    dateEl = $t('tDate');
    amountEl = $t('tAmount');
    descEl = $t('tDesc');
    addBtn = $t('tAdd');
    
    // Initialize mobile menu elements
    const menuToggle = document.querySelector('.menu-toggle');
    const closeMenu = document.querySelector('.close-menu');
    const sidebar = document.querySelector('.sidebar');
    const overlay = document.createElement('div');
    overlay.className = 'mobile-overlay';
    document.body.appendChild(overlay);
    
    // Set up mobile menu functionality
    function toggleMenu(e) {
        e.preventDefault();
        sidebar.classList.toggle('active');
        overlay.classList.toggle('active');
        document.body.style.overflow = sidebar.classList.contains('active') ? 'hidden' : '';
    }
    
    menuToggle.addEventListener('click', toggleMenu);
    closeMenu.addEventListener('click', toggleMenu);
    overlay.addEventListener('click', toggleMenu);
    
    // Fetch initial exchange rates if needed
    fetchExchangeRates();
    
    // Check for updates once per day when the app is opened
    if (needsRateUpdate()) {
      fetchExchangeRates();
    }
    
    // Set up expense form handler
    if (addBtn) {
        addBtn.addEventListener('click', addExpense);
    }
    
    // Set up date field with today's date
    if (dateEl && !dateEl.value) {
        dateEl.value = isoDate(new Date());
    }
    
    // Initialize UI and navigation
    if (!dateEl.value) dateEl.value = isoDate(new Date());
    initNavigation();
    initBudgetEditing();
    initPlannedDaysEditing();
    
    // Initialize sync system
    initSync();
});

// Exchange rates cache with localStorage persistence
const RATES_STORAGE_KEY = 'exchange-rates-cache';

let exchangeRatesCache = (() => {
  try {
    const saved = localStorage.getItem(RATES_STORAGE_KEY);
    if (saved) {
      return JSON.parse(saved);
    }
  } catch (e) {
    console.error('Error loading cached rates:', e);
  }
  return {
    timestamp: 0,
    rates: {}
  };
})();

// Function to check if rates need updating
function needsRateUpdate() {
  const now = new Date();
  const lastUpdate = new Date(exchangeRatesCache.timestamp);
  
  // Check if it's a different day
  return now.toDateString() !== lastUpdate.toDateString();
}

// Function to fetch live exchange rates
async function fetchExchangeRates() {
  try {
    // Check if cache is still valid (from same day)
    if (!needsRateUpdate() && Object.keys(exchangeRatesCache.rates).length > 0) {
      return exchangeRatesCache.rates;
    }

    const response = await fetch('https://api.exchangerate-api.com/v4/latest/GBP');
    const data = await response.json();
    
    // Update cache and persist to localStorage
    exchangeRatesCache = {
      timestamp: Date.now(),
      rates: data.rates
    };
    localStorage.setItem(RATES_STORAGE_KEY, JSON.stringify(exchangeRatesCache));

    // Update rates in UI
    updateExchangeRates();
    
    return data.rates;
  } catch (error) {
    console.error('Error fetching exchange rates:', error);
    return null;
  }
}

// Function to update exchange rates in the UI
function updateExchangeRates() {
  const rates = exchangeRatesCache.rates;
  if (!rates || !currentCountry) return;

  const currencyCode = countries[currentCountry].currency;
  if (rates[currencyCode]) {
    countries[currentCountry].rate = rates[currencyCode];
    
    // Update exchange rate display
    const exchangeRateDiv = document.querySelector('.exchange-rate');
    if (exchangeRateDiv) {
      const symbol = countries[currentCountry].symbol;
      const formattedRate = new Intl.NumberFormat('en-GB', {
        minimumFractionDigits: rates[currencyCode] > 100 ? 0 : 2,
        maximumFractionDigits: rates[currencyCode] > 100 ? 0 : 2
      }).format(rates[currencyCode]);
      
      const updateDate = new Date(exchangeRatesCache.timestamp).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
      });
      
      exchangeRateDiv.innerHTML = `
        £1 = ${symbol}${symbol === 'Rp' || symbol === 'RM' ? ' ' : ''}${formattedRate}
        <span class="rate-timestamp">Rate from ${updateDate}</span>
      `;
    }
    
    // Update any existing amounts in the UI
    updateUI();
  }
}

// Country Configurations
const countries = {
  thailand: { name: 'Thailand', duration: 60, currency: 'THB', symbol: '฿', rate: 43.5 }, // 2 months
  laos: { name: 'Laos', duration: 14, currency: 'LAK', symbol: '₭', rate: 25000 }, // 2 weeks
  vietnam: { name: 'Vietnam', duration: 30, currency: 'VND', symbol: '₫', rate: 30000 }, // 1 month
  cambodia: { name: 'Cambodia', duration: 14, currency: 'KHR', symbol: '៛', rate: 5100 }, // 2 weeks
  malaysia: { name: 'Malaysia', duration: 14, currency: 'MYR', symbol: 'RM', rate: 5.8 }, // 2 weeks
  philippines: { name: 'Philippines', duration: 45, currency: 'PHP', symbol: '₱', rate: 70 }, // 1.5 months
  indonesia: { name: 'Indonesia', duration: 45, currency: 'IDR', symbol: 'Rp', rate: 19500 }, // 1.5 months
};

let currentCountry = null;
let state = loadState();

// State Management
function loadState() {
  try {
    // try current key
    let saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) {
      // attempt to migrate older keys
      const legacy = localStorage.getItem('travel-tracker') || localStorage.getItem('travel-tracker-v1');
      if (legacy) {
        saved = legacy;
        // write to new key later after parsing
      }
    }
    if (saved) {
      const parsed = JSON.parse(saved);
      // if saved came from a legacy key, persist under the current STORAGE_KEY
      try {
        const existing = localStorage.getItem(STORAGE_KEY);
        if (!existing) {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
        }
      } catch (e) {
        // ignore storage errors
      }
      // migrate/ensure structure for each country
      Object.keys(countries).forEach(country => {
        if (!parsed[country]) parsed[country] = { budget: 0, expenses: [], durationDays: countries[country].duration };
        // ensure keys
        if (parsed[country].budget == null) parsed[country].budget = 0;
        if (!Array.isArray(parsed[country].expenses)) parsed[country].expenses = [];
        if (parsed[country].durationDays == null) parsed[country].durationDays = countries[country].duration;
      });
      return parsed;
    }
  } catch (e) {
    console.error('Error loading state:', e);
  }
  // initialize default state with durationDays per country
  return Object.keys(countries).reduce((acc, country) => {
    acc[country] = { budget: 0, expenses: [], durationDays: countries[country].duration };
    return acc;
  }, {});
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function formatCurrency(amount, currencyCode = 'GBP') {
  if (currencyCode === 'GBP') {
    return '£' + amount.toFixed(2);
  }
  
  if (!currentCountry || !countries[currentCountry]) {
    return amount.toFixed(2);
  }
  
  // For local currency, round to whole numbers if rate > 100
  const rate = countries[currentCountry].rate;
  const localAmount = currencyCode === 'GBP' ? amount : amount * rate;
  const decimals = rate > 100 ? 0 : 2;
  const symbol = countries[currentCountry].symbol;
  
  // Format with thousands separator for better readability
  const formattedAmount = new Intl.NumberFormat('en-GB', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }).format(localAmount);
  
  // Special handling for currencies that conventionally have space after symbol
  switch(symbol) {
    case 'Rp':
    case 'RM':
      return symbol + ' ' + formattedAmount;
    default:
      return formattedAmount + symbol;
  }
}

function convertToGBP(amount, fromCurrency) {
  const rate = countries[currentCountry].rate;
  return amount / rate;
}

function getLocalCurrencyLabel() {
  if (!currentCountry || !countries[currentCountry]) return '';
  const rate = countries[currentCountry].rate;
  return `(${formatCurrency(1 / rate, countries[currentCountry].currency)} = £1)`;
}

function isoDate(date) {
  return new Date(date).toISOString().split('T')[0];
}

// Expense Management
function addExpense() {
  if (!currentCountry) {
    alert('Please select a country first');
    return;
  }

  const amount = parseFloat(amountEl.value);
  const description = descEl.value.trim();
  const date = dateEl.value || isoDate(new Date());
  const category = categorySelectEl.value;

  if (!description || isNaN(amount) || amount <= 0) {
    alert('Please enter a valid description and amount');
    return;
  }

  const expense = {
    id: Date.now(),
    amount,
    description,
    date,
    category
  };

  if (!state[currentCountry]) {
    state[currentCountry] = { budget: 0, expenses: [], durationDays: countries[currentCountry].duration };
  }

  state[currentCountry].expenses.push(expense);
  saveState();
  resetForm();
  updateUI();
}

function resetForm() {
  amountEl.value = '';
  descEl.value = '';
  dateEl.value = isoDate(new Date());
}

function clearCountryData() {
  if (!confirm(`Clear all data for ${countries[currentCountry].name}?`)) return;
  state[currentCountry] = { budget: 0, expenses: [], durationDays: countries[currentCountry].duration };
  saveState();
  updateUI();
}

// Calculations
function calculateStats() {
  const countryData = state[currentCountry];
  const expenses = countryData.expenses;
  
  // Total spent
  const totalSpent = expenses.reduce((sum, exp) => sum + exp.amount, 0);
  
  // Remaining budget
  const remaining = Math.max(0, countryData.budget - totalSpent);
  
  // Daily target uses per-country durationDays (planned days)
  const duration = countryData.durationDays || countries[currentCountry].duration;
  const dailyTarget = duration > 0 ? (countryData.budget / duration) : 0;

  // Actual daily average uses unique days actually spent
  const uniqueDays = new Set(expenses.map(e => e.date)).size || 0;
  const dailyAverage = uniqueDays > 0 ? (totalSpent / uniqueDays) : 0;
  
  // Calculate days under budget
  const dailyTotals = expenses.reduce((acc, exp) => {
    acc[exp.date] = (acc[exp.date] || 0) + exp.amount;
    return acc;
  }, {});
  
  const daysUnderBudget = Object.values(dailyTotals).filter(total => total < dailyTarget).length;
  
  // Calculate savings from being under budget
  const budgetSavings = Object.values(dailyTotals).reduce((savings, total) => {
    return savings + (total < dailyTarget ? dailyTarget - total : 0);
  }, 0);
  
  // Calculate remaining days
  const daysSpent = uniqueDays;
  const daysRemaining = duration - daysSpent;
  
  // Project end balance based on current daily average
  const projectedSpending = dailyAverage * daysRemaining;
  const projectedBalance = remaining - projectedSpending;
  
  // Determine if on track
  const shouldHaveSpent = (daysSpent / duration) * countryData.budget;
  const onTrackStatus = totalSpent <= shouldHaveSpent ? 'on-track' : 
                       totalSpent <= shouldHaveSpent * 1.1 ? 'warning' : 'off-track';
  
  // Category totals
  const categoryTotals = expenses.reduce((acc, exp) => {
    acc[exp.category] = (acc[exp.category] || 0) + exp.amount;
    return acc;
  }, {});
  
  // Top category
  const topCategory = Object.entries(categoryTotals)
    .sort(([,a], [,b]) => b - a)[0]?.[0] || '-';
  
  const maxSpendDay = Object.entries(dailyTotals)
    .sort(([,a], [,b]) => b - a)[0] || ['-', 0];

  return {
    remaining,
    dailyTarget,
    dailyAverage,
    topCategory,
    maxSpendDay: maxSpendDay[0] === '-' ? '-' : 
      `${maxSpendDay[0]} (${formatCurrency(maxSpendDay[1])})`,
    daysUnderBudget,
    budgetSavings,
    daysSpent,
    daysRemaining,
    projectedBalance,
    onTrackStatus,
    tripProgress: Math.round((daysSpent / duration) * 100)
  };
}

// UI Updates
function updateUI() {
  // Update form state based on country selection
  const formElements = [categorySelectEl, dateEl, amountEl, descEl, addBtn];
  if (!currentCountry) {
    formElements.forEach(el => {
      if (el) {
        el.disabled = true;
        el.classList.add('disabled');
      }
    });
    return;
  } else {
    formElements.forEach(el => {
      if (el) {
        el.disabled = false;
        el.classList.remove('disabled');
      }
    });
  }

  const countryData = state[currentCountry];
  const stats = calculateStats();
  
  // Update currency elements
  const localCurrency = countries[currentCountry].currency;
  const exchangeRate = countries[currentCountry].rate;
  
  // Update local currency input
  const localSymbolSpan = document.querySelector('.local-symbol');
  const exchangeRateDiv = document.querySelector('.exchange-rate');
  if (localSymbolSpan && exchangeRateDiv) {
    const symbol = countries[currentCountry].symbol;
    localSymbolSpan.textContent = symbol;
    
    // Add special class for RM which needs more padding
    const localInputContainer = document.querySelector('.amount-input.local');
    if (localInputContainer) {
      localInputContainer.classList.toggle('rm', symbol === 'RM');
    }
    
    // Format the local amount with proper thousands separators
    const formattedRate = formatCurrency(1, localCurrency).replace(symbol, '').trim();
    exchangeRateDiv.textContent = `£1 = ${symbol}${symbol === 'Rp' || symbol === 'RM' ? ' ' : ''}${formattedRate}`;
  }
  
  // Set up currency conversion handlers if not already set
  const gbpInput = document.getElementById('tAmount');
  const localInput = document.getElementById('tAmountLocal');
  
  if (gbpInput && localInput && !gbpInput.dataset.hasHandler) {
    gbpInput.dataset.hasHandler = true;
    localInput.dataset.hasHandler = true;
    
    gbpInput.addEventListener('input', () => {
      const gbpAmount = parseFloat(gbpInput.value) || 0;
      localInput.value = (gbpAmount * exchangeRate).toFixed(exchangeRate > 100 ? 0 : 2);
    });
    
    localInput.addEventListener('input', () => {
      const localAmount = parseFloat(localInput.value) || 0;
      gbpInput.value = (localAmount / exchangeRate).toFixed(2);
    });
  }

  // Update header and title
  document.title = `Travel Budget - ${countries[currentCountry].name}`;
  if (countryNameEl) {
    countryNameEl.textContent = countries[currentCountry].name || 'Select a Country';
  }
  
  // Backwards compat: ensure durationDays exists
  if (countryData.durationDays == null) countryData.durationDays = countries[currentCountry].duration;

  // Update budget display
  const overallBudgetEl = document.getElementById('overallBudget');
  if (overallBudgetEl && !overallBudgetEl.querySelector('input')) {
    overallBudgetEl.textContent = formatCurrency(countryData.budget || 0);
  }

  // Update daily target
    if (dailyTargetEl) {
    const localCurrency = countries[currentCountry].currency;
    dailyTargetEl.innerHTML = `
      ${formatCurrency(stats.dailyTarget)}
      <div style="font-size: 0.75em; color: var(--text-secondary);">
        ${formatCurrency(stats.dailyTarget, localCurrency)}
      </div>
    `;
    }

    // Update remaining budget and analytics
    if (remainingBudgetEl) {
      const localCurrency = countries[currentCountry].currency;
      remainingBudgetEl.innerHTML = `
        ${formatCurrency(stats.remaining)}
        <div style="font-size: 0.75em; color: var(--text-secondary);">
          ${formatCurrency(stats.remaining, localCurrency)}
        </div>
      `;
      
      // Update budget status indicator
      const indicator = document.getElementById('budgetStatusIndicator');
      if (indicator) {
        indicator.className = `status-indicator ${stats.onTrackStatus}`;
        indicator.innerHTML = stats.onTrackStatus === 'on-track' ? '✓' : 
                            stats.onTrackStatus === 'warning' ? '!' : '✕';
      }
    }
    
    // Update analytics
    const tripProgressEl = document.getElementById('tripProgress');
    const daysUnderBudgetEl = document.getElementById('daysUnderBudget');
    const budgetSavingsEl = document.getElementById('budgetSavings');
    const projectedBalanceEl = document.getElementById('projectedBalance');
    const budgetAdviceEl = document.getElementById('budgetAdvice');
    
    if (tripProgressEl) {
      tripProgressEl.textContent = `${stats.tripProgress}% (${stats.daysSpent}/${countryData.durationDays} days)`;
    }
    
    if (daysUnderBudgetEl) {
      daysUnderBudgetEl.textContent = `${stats.daysUnderBudget} days`;
    }
    
    if (budgetSavingsEl) {
      budgetSavingsEl.innerHTML = `
        ${formatCurrency(stats.budgetSavings)}
        <div style="font-size: 0.75em; color: var(--text-secondary);">
          ${formatCurrency(stats.budgetSavings, localCurrency)}
        </div>
      `;
    }
    
    if (projectedBalanceEl) {
      projectedBalanceEl.innerHTML = `
        ${formatCurrency(stats.projectedBalance)}
        <div style="font-size: 0.75em; color: var(--text-secondary);">
          ${formatCurrency(stats.projectedBalance, localCurrency)}
        </div>
      `;
    }
    
    if (budgetAdviceEl) {
      let advice = '';
      if (stats.onTrackStatus === 'on-track') {
        advice = `Great job! You're under budget with ${stats.daysUnderBudget} days of savings. At this rate, you'll have ${formatCurrency(stats.projectedBalance)} left at the end.`;
      } else if (stats.onTrackStatus === 'warning') {
        advice = `Watch out! You're slightly over your daily target. Try to stay under ${formatCurrency(stats.dailyTarget)} per day to stay on track.`;
      } else {
        advice = `Alert! You're spending more than planned. To get back on track, try to keep daily expenses under ${formatCurrency(stats.dailyTarget)} for the remaining ${stats.daysRemaining} days.`;
      }
      budgetAdviceEl.textContent = advice;
    }

    // Update planned days display
  const plannedDaysEl = document.getElementById('plannedDays');
  if (plannedDaysEl && !plannedDaysEl.querySelector('input')) {
    plannedDaysEl.textContent = countryData.durationDays || countries[currentCountry].duration;
  }

  // ensure nav highlighting is in sync
  setActiveNav();

  // Render daily summaries
  renderDailySummaries();
}

function renderExpensesList() {
  expensesListEl.innerHTML = '';
  const expenses = state[currentCountry].expenses;
  const activeFilter = categoryFiltersEl.querySelector('.active').dataset.category;

  expenses
    .filter(exp => activeFilter === 'all' || exp.category === activeFilter)
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .forEach(expense => {
      const li = document.createElement('li');
      li.innerHTML = `
        <div>
          <div class="expense-title">
            <span class="category-tag ${expense.category}">${expense.category}</span>
            ${escapeHtml(expense.description)}
          </div>
          <div class="meta">${expense.date}</div>
        </div>
        <div>
          <strong class="negative">-${formatCurrency(expense.amount).slice(1)}</strong>
          <button data-id="${expense.id}" class="tiny">Del</button>
        </div>
      `;
      expensesListEl.appendChild(li);
    });

  // Add delete handlers
  expensesListEl.querySelectorAll('button[data-id]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.id);
      if (!confirm('Delete this expense?')) return;
      state[currentCountry].expenses = state[currentCountry].expenses
        .filter(x => x.id !== id);
      saveState();
      updateUI();
    });
  });
}

function updateChart() {
  const canvas = document.getElementById('expenseChart');
  if (!canvas || !currentCountry) return;

  const expenses = (state[currentCountry].expenses || []).slice();
  // group totals by date (ascending)
  const totals = expenses.reduce((acc, e) => {
    acc[e.date] = (acc[e.date] || 0) + e.amount;
    return acc;
  }, {});

  const labels = Object.keys(totals).sort((a,b)=> new Date(a)-new Date(b));
  const data = labels.map(l => totals[l]);

  const cfg = {
    type: 'bar',
    data: {
      labels,
      datasets: [{ label: 'Daily spend', data, backgroundColor: 'rgba(59,130,246,0.8)' }]
    },
    options: {
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true } }
    }
  };

  try {
    if (!expenseChart) {
      expenseChart = new Chart(canvas.getContext('2d'), cfg);
    } else {
      expenseChart.data.labels = labels;
      expenseChart.data.datasets[0].data = data;
      expenseChart.update();
    }
  } catch (e) {
    // Chart.js not loaded or error — silently ignore
    console.warn('Chart update failed', e);
  }
}

// Render per-day summaries (collapsible list of expenses per day)
function renderDailySummaries() {
  const container = document.getElementById('dailySummaries');
  if (!container || !currentCountry) return;

  container.innerHTML = '';
  const expenses = (state[currentCountry].expenses || []).slice().sort((a,b)=> new Date(b.date)-new Date(a.date));
  if (!expenses.length) {
    container.innerHTML = '<div class="meta">No expenses yet</div>';
    return;
  }

  // Add overall budget progress bar
  const totalBudget = state[currentCountry].budget;
  const totalSpent = expenses.reduce((sum, exp) => sum + exp.amount, 0);
  const overallPercentage = Math.min((totalSpent / totalBudget) * 100, 100);
  
  const overallProgress = document.createElement('div');
  overallProgress.className = 'overall-progress';
  overallProgress.innerHTML = `
    <div class="progress-bar">
      <div class="progress-fill ${totalSpent > totalBudget ? 'over-budget' : ''}" 
           style="width: ${overallPercentage}%;" 
           data-percentage="${Math.round(overallPercentage)}%">
      </div>
    </div>
    <div class="budget-context">
      <span>Total Spent: ${formatCurrency(totalSpent)}</span>
      <span>Budget: ${formatCurrency(totalBudget)}</span>
    </div>
  `;
  container.appendChild(overallProgress);

  // Group by date
  const byDate = expenses.reduce((acc, exp) => {
    acc[exp.date] = acc[exp.date] || [];
    acc[exp.date].push(exp);
    return acc;
  }, {});

  // Create the summary list
  Object.keys(byDate).sort((a,b)=> new Date(b)-new Date(a)).forEach(date => {
    const dayExpenses = byDate[date];
    const total = dayExpenses.reduce((s,e)=>s+e.amount,0);
    
    const dateObj = new Date(date);
    const formattedDate = dateObj.toLocaleDateString('en-GB', { 
      weekday: 'long', 
      day: 'numeric', 
      month: 'long'
    });

    const wrapper = document.createElement('div');
    wrapper.className = 'day-summary';

    // Create the header (date and total)
    const header = document.createElement('div');
    header.className = 'day-header';
    header.innerHTML = `
      <div class="day-title">
        <span class="arrow">▾</span>
        <strong>${formattedDate}</strong>
        <span class="amount">${formatCurrency(total)}</span>
      </div>
    `;
    wrapper.appendChild(header);

    // Create the collapsible details section
    const details = document.createElement('div');
    details.className = 'day-details';

    // Add progress bar for daily budget
    const dailyBudget = state[currentCountry].budget / (state[currentCountry].durationDays || countries[currentCountry].duration);
    const percentage = Math.min((total / dailyBudget) * 100, 100);
    const overBudget = total > dailyBudget;
    
    const progressBar = document.createElement('div');
    progressBar.className = 'day-progress';
    progressBar.innerHTML = `
      <div class="progress-bar">
        <div class="progress-fill" 
             style="width: ${percentage}%; 
                    background: ${overBudget ? 'var(--danger)' : 'var(--primary-light)'};" 
             data-percentage="${Math.round(percentage)}%">
        </div>
      </div>
      <div class="budget-context">
        <span>Daily Budget: ${formatCurrency(dailyBudget)}</span>
        <span>${overBudget ? 'Over' : 'Under'} by ${formatCurrency(Math.abs(dailyBudget - total))}</span>
      </div>
    `;
    details.appendChild(progressBar);

    // Render expenses
    dayExpenses.forEach(exp => {
      const item = document.createElement('div');
      item.className = 'expense-item';
      const localAmount = formatCurrency(exp.amount, countries[currentCountry].currency);
      item.innerHTML = `
        <div class="expense-info">
          <span class="category-tag ${exp.category}">${exp.category}</span>
          <span class="expense-desc">${escapeHtml(exp.description)}</span>
          <span class="expense-local">${localAmount}</span>
        </div>
        <div class="expense-actions">
          <span class="amount">${formatCurrency(exp.amount)}</span>
          <button class="icon-btn edit-expense" title="Edit expense">
            <span class="icon">✎</span>
          </button>
          <button class="icon-btn delete-expense" title="Delete expense">
            <span class="icon">×</span>
          </button>
        </div>
      `;

      // Add edit handler
      item.querySelector('.edit-expense').addEventListener('click', (e) => {
        e.stopPropagation();
        
        const infoDiv = item.querySelector('.expense-info');
        const currentDesc = exp.description;
        const currentAmount = exp.amount;
        
        item.classList.add('editing');
        infoDiv.innerHTML = `
          <select class="edit-category">
            ${Object.entries(categorySelectEl.options).map(([_, opt]) => 
              `<option value="${opt.value}" ${opt.value === exp.category ? 'selected' : ''}>${opt.value}</option>`
            ).join('')}
          </select>
          <input type="text" class="edit-desc" value="${escapeHtml(currentDesc)}" placeholder="Description">
          <input type="number" class="edit-amount" value="${currentAmount}" step="0.01" min="0">
        `;
        
        const saveChanges = () => {
          const newDesc = infoDiv.querySelector('.edit-desc').value.trim();
          const newAmount = parseFloat(infoDiv.querySelector('.edit-amount').value);
          const newCategory = infoDiv.querySelector('.edit-category').value;
          
          if (newDesc && !isNaN(newAmount) && newAmount > 0) {
            exp.description = newDesc;
            exp.amount = newAmount;
            exp.category = newCategory;
            saveState();
            updateUI();
          }
        };

        const inputs = infoDiv.querySelectorAll('input, select');
        inputs.forEach(input => {
          input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              saveChanges();
            } else if (e.key === 'Escape') {
              updateUI();
            }
          });
          input.addEventListener('blur', () => {
            // Small delay to allow clicking other inputs
            setTimeout(() => {
              if (!infoDiv.querySelector('input:focus, select:focus')) {
                saveChanges();
              }
            }, 100);
          });
        });
      });

      // Add delete handler
      item.querySelector('.delete-expense').addEventListener('click', (e) => {
        e.stopPropagation();
        if (confirm('Delete this expense?')) {
          state[currentCountry].expenses = state[currentCountry].expenses.filter(e => e.id !== exp.id);
          saveState();
          updateUI();
        }
      });

      details.appendChild(item);
    });
    wrapper.appendChild(details);

    // Add click handler for toggling
    header.addEventListener('click', () => {
      const expanded = wrapper.classList.toggle('expanded');
      header.querySelector('.arrow').style.transform = expanded ? 'rotate(-180deg)' : 'rotate(0)';
    });

    container.appendChild(wrapper);
  });
}

function switchCountry(country) {
  if (!countries[country]) return;
  
  currentCountry = country;
  window.location.hash = country;
  
  // Update nav highlighting
  document.querySelectorAll('.nav-item').forEach(item => {
    item.classList.toggle('active', item.dataset.country === country);
  });
  
  // Fetch latest exchange rates
  fetchExchangeRates().then(() => {
    updateUI();
  });
}

function setActiveNav() {
  if (!currentCountry) return;
  document.querySelectorAll('.nav-item').forEach(item => {
    item.classList.toggle('active', item.dataset.country === currentCountry);
  });
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// Planned days editing initialization
function initPlannedDaysEditing() {
  const plannedDays = document.getElementById('plannedDays');
  if (plannedDays) {
    plannedDays.style.cursor = 'pointer';
    plannedDays.addEventListener('click', () => {
      if (!currentCountry) return;
      
      const input = document.createElement('input');
      input.type = 'number';
      input.min = '1';
      input.step = '1';
      input.value = state[currentCountry].durationDays || countries[currentCountry].duration;
      input.style.width = '80px';
      input.style.padding = '6px';
      input.style.borderRadius = '6px';
      input.style.border = '1px solid #cbd5e1';

      plannedDays.style.display = 'none';
      plannedDays.parentNode.insertBefore(input, plannedDays);
      input.focus();

      function save() {
        const val = parseInt(input.value);
        if (!isNaN(val) && val > 0) {
          state[currentCountry].durationDays = val;
          saveState();
        }
        input.remove();
        plannedDays.style.display = '';
        updateUI();
      }

      input.addEventListener('blur', save);
      input.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          save();
        } else if (e.key === 'Escape') {
          input.remove();
          plannedDays.style.display = '';
        }
      });
    });
  }
}

// Budget editing initialization
function initBudgetEditing() {
  // Initialize overall budget editing
  const overallBudget = document.getElementById('overallBudget');
  if (overallBudget) {
    overallBudget.style.cursor = 'pointer';
    overallBudget.addEventListener('click', () => {
      if (!currentCountry) return;
      
      const input = document.createElement('input');
      input.type = 'number';
      input.min = '0';
      input.step = '0.01';
      input.value = (state[currentCountry].budget || 0).toFixed(2);
      input.style.width = '140px';
      input.style.padding = '6px';
      input.style.borderRadius = '6px';
      input.style.border = '1px solid #cbd5e1';

      overallBudget.style.display = 'none';
      overallBudget.parentNode.insertBefore(input, overallBudget);
      input.focus();

      function save() {
        const val = parseFloat(input.value);
        if (!isNaN(val) && val >= 0) {
          state[currentCountry].budget = val;
          saveState();
        }
        input.remove();
        overallBudget.style.display = '';
        updateUI();
      }

      input.addEventListener('blur', save);
      input.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          save();
        } else if (e.key === 'Escape') {
          input.remove();
          overallBudget.style.display = '';
        }
      });
    });
  }
}

// Event Listeners
saveBudgetBtn.addEventListener('click', () => {
  const budget = parseFloat(totalBudgetEl.value);
  if (isNaN(budget) || budget < 0) {
    alert('Please enter a valid budget amount');
    return;
  }
  state[currentCountry].budget = budget;
  saveState();
  updateUI();
});

// (Inline edit handlers for remaining and planned days are defined earlier)

addBtn.addEventListener('click', addExpense);
clearBtn.addEventListener('click', clearCountryData);

// Budget editing through save button
const totalBudgetInput = document.getElementById('totalBudget');
// Add budget editing handler directly to the element
document.addEventListener('DOMContentLoaded', () => {
  const overallBudget = document.getElementById('overallBudget');
  if (overallBudget) {
    overallBudget.style.cursor = 'pointer';
    overallBudget.addEventListener('click', () => {
      if (!currentCountry || overallBudget.dataset.editing === '1') return;
      overallBudget.dataset.editing = '1';

      const input = document.createElement('input');
      input.type = 'number';
      input.min = '0';
      input.step = '0.01';
      input.value = (state[currentCountry].budget || 0).toFixed(2);
      input.style.width = '140px';
      input.style.padding = '6px';
      input.style.borderRadius = '6px';
      input.style.border = '1px solid #cbd5e1';

      overallBudget.style.display = 'none';
      overallBudget.parentNode.insertBefore(input, overallBudget);
      input.focus();

      function save() {
        const val = parseFloat(input.value);
        if (!isNaN(val) && val >= 0) {
          state[currentCountry].budget = val;
          saveState();
        }
        input.remove();
        overallBudget.style.display = '';
        overallBudget.dataset.editing = '0';
        updateUI();
      }

      input.addEventListener('blur', save);
      input.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          save();
        } else if (e.key === 'Escape') {
          input.remove();
          overallBudget.style.display = '';
          overallBudget.dataset.editing = '0';
        }
      });
    });
  }
});

categoryFiltersEl.addEventListener('click', e => {
  if (e.target.classList.contains('filter')) {
    categoryFiltersEl.querySelectorAll('.filter').forEach(btn => 
      btn.classList.remove('active'));
    e.target.classList.add('active');
    renderExpensesList();
  }
});

document.querySelectorAll('.nav-item').forEach(item => {
  item.addEventListener('click', (e) => {
    e.preventDefault();
    switchCountry(item.dataset.country);
  });
});

// Sync functionality
async function initSync() {
  console.log('Initializing sync...');
  // Check for existing sync ID
  let syncId = localStorage.getItem(SYNC_KEY);
  
  if (!syncId) {
    console.log('No sync ID found, showing dialog...');
    // Show sync dialog
    const dialog = document.createElement('div');
    dialog.className = 'sync-dialog';
    
    // Create modal content
    const modal = document.createElement('div');
    modal.className = 'sync-modal';
    
    // Add content to modal
    modal.innerHTML = `
      <h3>Sync Across Devices</h3>
      <p>To access your data on other devices, you need a sync ID.</p>
      <div class="sync-options">
        <div class="enter-id">
          <input type="text" id="newId" placeholder="Enter 4-digit ID (e.g., 2801)" maxlength="4" pattern="[0-9]{4}">
          <button id="createNew">Create with ID</button>
        </div>
        <div class="or">- or -</div>
        <div class="enter-id">
          <input type="text" id="existingId" placeholder="Enter existing Sync ID" maxlength="4" pattern="[0-9]{4}">
          <button id="useExisting">Use Existing ID</button>
        </div>
      </div>
    `;
    
    // Add modal to dialog
    dialog.appendChild(modal);
    
    // Add dialog to page
    document.body.appendChild(dialog);
    
    // Update event listeners
    const newIdInput = dialog.querySelector('#newId');
    newIdInput.value = '2801'; // Pre-fill with your preferred ID
    
    dialog.querySelector('#createNew').addEventListener('click', async () => {
      const customId = newIdInput.value;
      if (!isValidSyncId(customId)) {
        alert('Please enter exactly 4 digits');
        return;
      }
      syncId = customId; // Set the syncId directly
      await setupSync(customId);
      dialog.remove();
    });

    dialog.querySelector('#useExisting').addEventListener('click', async () => {
      const input = dialog.querySelector('#existingId');
      const existingId = input.value.trim();
      if (!isValidSyncId(existingId)) {
        alert('Please enter exactly 4 digits');
        return;
      }
      await setupSync(existingId);
      dialog.remove();
    });

    // Add event listeners
    dialog.querySelector('#createNew').addEventListener('click', async () => {
      syncId = generateSyncId();
      await setupSync(syncId);
      dialog.remove();
    });

    dialog.querySelector('#useExisting').addEventListener('click', async () => {
      const input = dialog.querySelector('#existingId');
      if (input.value.trim()) {
        syncId = input.value.trim();
        await setupSync(syncId);
        dialog.remove();
      }
    });
  } else {
    await setupSync(syncId);
  }
}

function generateSyncId() {
  // Generate a random 4-digit number
  return Math.floor(1000 + Math.random() * 9000).toString();
}

function isValidSyncId(id) {
  // Check if it's exactly 4 digits
  return /^\d{4}$/.test(id);
}

async function setupSync(syncId) {
  if (!isValidSyncId(syncId)) {
    alert('Sync ID must be exactly 4 digits');
    return;
  }
  console.log('Setting up sync with ID:', syncId);
  // Save the ID first
  localStorage.setItem(SYNC_KEY, syncId);
  
  // Update footer immediately
  document.querySelector('.footer').textContent = `Travel data synced (ID: ${syncId})`;
  
  // Initial sync
  const { data, error } = await supabase
    .from('travel_data')
    .select('data')
    .eq('sync_id', syncId)
    .single();

  if (data) {
    // If remote data exists, use it
    state = JSON.parse(data.data);
    saveState();
  } else {
    // If no remote data, save current state
    await supabase
      .from('travel_data')
      .upsert({ sync_id: syncId, data: JSON.stringify(state) });
  }

  // Set up real-time sync
  const channel = supabase
    .channel('travel_changes')
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'travel_data',
        filter: `sync_id=eq.${syncId}`
      },
      (payload) => {
        if (payload.new.data) {
          state = JSON.parse(payload.new.data);
          updateUI();
        }
      }
    )
    .subscribe();

  // Update the saveState function to sync with Supabase
  const originalSaveState = saveState;
  window.saveState = async function() {
    originalSaveState();
    await supabase
      .from('travel_data')
      .upsert({ 
        sync_id: syncId, 
        data: JSON.stringify(state),
        updated_at: new Date().toISOString()
      });
  };

  // Add sync status to footer
  const footer = document.querySelector('.footer');
  footer.textContent = `Travel data synced (ID: ${syncId})`;
}

// Add styles for sync dialog
const style = document.createElement('style');
style.textContent = `
.sync-dialog {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0,0,0,0.8);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.sync-modal {
  background: white;
  padding: 2rem;
  border-radius: 8px;
  max-width: 400px;
  width: 90%;
}

.sync-options {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.or {
  text-align: center;
  color: #666;
  margin: 0.5rem 0;
}

.enter-id {
  display: flex;
  gap: 0.5rem;
}

.enter-id input {
  flex: 1;
  padding: 0.5rem;
  border: 1px solid #ccc;
  border-radius: 4px;
}

button {
  padding: 0.5rem 1rem;
  border: none;
  border-radius: 4px;
  background: #007bff;
  color: white;
  cursor: pointer;
}

button:hover {
  background: #0056b3;
}
`;
document.head.appendChild(style);

// Initialize navigation handling
function initNavigation() {
    // Initialize based on URL hash or default to Thailand
    const hash = window.location.hash.slice(1);
    const initialCountry = hash && countries[hash] ? hash : 'thailand';

    // Set up nav click handlers
    document.querySelectorAll('.nav-item').forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            const country = item.dataset.country;
            if (country) {
                switchCountry(country);
            }
        });
    });

    // Set up hash change listener
    window.addEventListener('hashchange', () => {
        const country = window.location.hash.slice(1);
        if (country && countries[country]) {
            switchCountry(country);
        }
    });

    // Initialize with the first country
    switchCountry(initialCountry);
}