'use strict';

const state = {
  products: [],
  orders: [],
  customers: [],
  settlements: [],
  recon: null,
  dashboard: null,
  cart: {},
  activeCategory: 'all',
  activeTab: 'overview'
};

const TAB_TITLES = {
  overview: 'Overview',
  new: 'POS & New Bill',
  orders: 'Billing & Orders',
  khata: 'Customer Khata',
  audit: 'Inventory & GST Audit'
};

const $ = sel => document.querySelector(sel);

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
}

function fmtMoney(n) {
  const val = Number(n || 0);
  return '₹' + val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function initials(name) {
  return String(name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0])
    .join('')
    .toUpperCase();
}

function avatarClass(name) {
  const code = [...String(name || '')].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  return 'avatar-tone-' + (code % 6);
}

let toastTimer;
function showToast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 4000);
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    method: options.method || 'GET',
    headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  if (!res.ok) {
    throw new Error(data.error || ('Request failed (' + res.status + ')'));
  }
  return data;
}

function downloadCsv(filename, headers, rows) {
  const cell = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const lines = [headers.map(cell).join(',')].concat(
    rows.map(row => row.map(cell).join(','))
  );
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

function resolveItemTaxRate(item, productMap) {
  const prod = productMap.get(Number(item.id));
  if (prod && prod.gstPercent != null) return Number(prod.gstPercent);
  const hsnRates = {
    '1006': 5, '0713': 5, '1104': 5, '1512': 5, '1508': 5, '1701': 5,
    '0405': 12, '0904': 12, '0902': 18, '0901': 18, '2106': 18
  };
  return hsnRates[item.hsn] != null ? hsnRates[item.hsn] : 18;
}

function openDialog(title, bodyHtml, footerHtml = '') {
  const dlg = $('#dialog');
  dlg.innerHTML =
    '<header class="dialog-head">' +
    '<h2 id="dialog-title">' + esc(title) + '</h2>' +
    '<button type="button" class="icon-btn" data-dialog-close aria-label="Close dialog">' +
    '<svg viewBox="0 0 24 24"><path d="M6 6l12 12 M18 6 6 18"/></svg>' +
    '</button></header>' +
    '<div class="dialog-body">' + bodyHtml + '</div>' +
    (footerHtml ? '<footer class="dialog-footer">' + footerHtml + '</footer>' : '');
  if (!dlg.open) dlg.showModal();
}

function closeDialog() {
  const dlg = $('#dialog');
  if (dlg.open) dlg.close();
}

function setGreeting() {
  const hr = new Date().getHours();
  const part = hr < 12 ? 'morning' : hr < 17 ? 'afternoon' : 'evening';
  $('#hero-greeting').textContent = 'Good ' + part + ', Counter Desk.';
  $('#today-label').textContent = new Date().toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

function showTab(tab, updateHash = true) {
  const next = TAB_TITLES[tab] ? tab : 'overview';
  state.activeTab = next;
  if (updateHash && location.hash !== '#' + next) {
    history.replaceState(null, '', '#' + next);
  }

  Object.keys(TAB_TITLES).forEach(key => {
    $('#view-' + key).hidden = key !== next;
    const link = $('#tab-' + key);
    link.classList.toggle('active', key === next);
    if (key === next) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });

  $('#breadcrumb').textContent = TAB_TITLES[next];
  document.title = TAB_TITLES[next] + ' · ShopLedger';
  $('#sidebar').classList.remove('open');
  $('#mobile-menu-btn').setAttribute('aria-expanded', 'false');

  if (next === 'orders') loadOrders();
  if (next === 'khata') loadCustomers();
  if (next === 'audit') {
    loadReconciliation();
    renderInventoryAuditTable();
  }
}

async function loadDashboard() {
  try {
    const data = await api('/api/reports/dashboard');
    state.dashboard = data;
    const s = data.summary || {};
    const inv = s.inventory || {};

    if (data.shop) {
      $('#shop-name-side').textContent = data.shop.name;
      $('#shop-sub-side').textContent = data.shop.address;
      $('#shop-gstin').textContent = 'GSTIN: ' + data.shop.gstin;
    }

    $('#kpi-revenue').textContent = fmtMoney(s.grossRevenue);
    $('#kpi-tax').textContent = 'GST: ' + fmtMoney(s.totalTaxCollected) + ' · Discounts: ' + fmtMoney(s.totalDiscountGiven);
    $('#kpi-orders').textContent = (s.totalOrders || 0) + ' Orders';
    $('#kpi-orders-sub').textContent = (s.activeOrdersCount || 0) + ' active · ' + (s.pendingCount || 0) + ' pending · ' + (s.cancelledCount || 0) + ' cancelled';
    $('#kpi-khata').textContent = fmtMoney(s.totalKhataReceivable);
    $('#kpi-stock').textContent = (inv.totalSkus || 0) + ' SKUs';
    $('#kpi-stock-sub').textContent = (inv.outOfStockCount || 0) + ' out of stock · ' + (inv.lowStockCount || 0) + ' low stock';
    $('#badge-orders').textContent = s.totalOrders || 0;

    const alertBtn = $('#recon-alert-btn');
    const alertText = $('#recon-alert-text');
    const badgeAudit = $('#badge-audit');

    if (s.reconciliationMismatchCount > 0) {
      alertBtn.className = 'alert-chip';
      alertText.textContent = s.reconciliationMismatchCount + ' GST Mismatches (Δ ' + fmtMoney(s.reconciliationTotalDelta) + ')';
      badgeAudit.className = 'nav-badge warn';
      badgeAudit.textContent = s.reconciliationMismatchCount;
    } else {
      alertBtn.className = 'alert-chip ok';
      alertText.textContent = 'Invoices & Ledger Balanced';
      badgeAudit.className = 'nav-badge ok';
      badgeAudit.textContent = 'OK';
    }

    renderOverviewAuditFeed(data.recentAudit || []);
  } catch (err) {
    showToast(err.message);
  }
}

function renderOverviewAuditFeed(entries) {
  const el = $('#overview-audit-feed');
  if (!entries.length) {
    el.innerHTML = '<div class="queue-empty">No recent audit events recorded.</div>';
    return;
  }
  el.innerHTML = '<div class="settlements-feed">' + entries.slice(0, 6).map(item =>
    '<div class="settlement-card">' +
    '<div class="settlement-card-top"><span>' + esc(item.action) + '</span><span>' + esc(String(item.ts || '').slice(0, 10)) + '</span></div>' +
    '<div class="settlement-card-sub">' + esc(item.details) + '</div>' +
    '</div>'
  ).join('') + '</div>';
}

function renderOverviewQueuesAndAnalytics() {
  const pending = state.orders.filter(o => o.status === 'pending');
  $('#queue-pending').innerHTML = pending.length
    ? pending.slice(0, 4).map(o =>
      '<div class="queue-row">' +
      '<div><button type="button" class="link-btn" data-inspect-order="' + o.id + '">Order #' + o.id + ' · ' + esc(o.customer) + '</button>' +
      '<small class="queue-sub">' + esc(o.date) + ' · ' + esc((o.paymentMode || '').toUpperCase()) + '</small></div>' +
      '<div class="r"><strong>' + fmtMoney(o.total) + '</strong><small class="queue-sub"><span class="status-pill pending">pending</span></small></div>' +
      '</div>'
    ).join('')
    : '<div class="queue-empty">No pending dispatch orders.</div>';

  const owing = state.customers.filter(c => c.balance > 0).sort((a, b) => b.balance - a.balance);
  $('#queue-khata').innerHTML = owing.length
    ? owing.slice(0, 4).map(c =>
      '<div class="queue-row">' +
      '<div><button type="button" class="link-btn" data-open-customer="' + c.id + '">' + esc(c.name) + '</button>' +
      '<small class="queue-sub">' + esc(c.type) + ' · Limit ' + fmtMoney(c.creditLimit) + '</small></div>' +
      '<strong style="color:#a03245">' + fmtMoney(c.balance) + '</strong>' +
      '</div>'
    ).join('')
    : '<div class="queue-empty">All customer Khata accounts settled.</div>';

  const alertItems = state.products.filter(p => (p.sellable ?? p.stock) <= (p.reorderLevel || 10));
  $('#queue-stock').innerHTML = alertItems.length
    ? alertItems.slice(0, 4).map(p => {
      const s = p.sellable ?? p.stock;
      const cls = s === 0 ? 'out' : 'low';
      return '<div class="queue-row">' +
        '<div><span class="queue-title">' + esc(p.name) + '</span>' +
        '<small class="queue-sub">' + esc(p.sku) + ' · Physical ' + p.stock + ' · Reserved ' + (p.reserved || 0) + '</small></div>' +
        '<span class="stock-pill ' + cls + '">' + (s === 0 ? 'Out (0)' : s + ' left') + '</span>' +
        '</div>';
    }).join('')
    : '<div class="queue-empty">All SKUs above reorder threshold.</div>';

  // Payment mode + GST slab analytics
  const activeOrders = state.orders.filter(o => o.status !== 'cancelled');
  const modes = { cash: 0, upi: 0, khata: 0 };
  activeOrders.forEach(o => {
    const m = (o.paymentMode || 'cash').toLowerCase();
    modes[m] = (modes[m] || 0) + Number(o.total || 0);
  });
  const totalSales = Math.max(1, Object.values(modes).reduce((a, b) => a + b, 0));

  const productMap = new Map(state.products.map(p => [Number(p.id), p]));
  const slabTotals = { 5: 0, 12: 0, 18: 0 };
  activeOrders.forEach(o => {
    const ratio = o.subtotal > 0 ? Number(o.discount || 0) / Number(o.subtotal) : 0;
    (o.items || []).forEach(it => {
      const rate = resolveItemTaxRate(it, productMap);
      const taxable = Number(it.price) * Number(it.qty) * (1 - ratio);
      slabTotals[rate] = (slabTotals[rate] || 0) + taxable * (rate / 100);
    });
  });
  const maxGst = Math.max(1, ...Object.values(slabTotals));

  $('#overview-analytics').innerHTML =
    '<div class="analytics-section">' +
    '<div class="analytics-title">Collections by Payment Channel</div>' +
    [['Cash Counter', modes.cash, ''], ['UPI / QR', modes.upi, 'alt'], ['Khata Credit', modes.khata, 'warn']].map(([label, val, cls]) => {
      const pct = Math.round((val / totalSales) * 100);
      return '<div class="bar-row"><span>' + label + '</span>' +
        '<div class="bar-track"><div class="bar-fill ' + cls + '" style="width:' + pct + '%"></div></div>' +
        '<strong class="r">' + fmtMoney(val) + '</strong></div>';
    }).join('') +
    '</div>' +
    '<div class="analytics-section">' +
    '<div class="analytics-title">GST Collected by HSN Tax Slab</div>' +
    [5, 12, 18].map(slab => {
      const val = slabTotals[slab] || 0;
      const pct = Math.round((val / maxGst) * 100);
      return '<div class="bar-row"><span>' + slab + '% GST</span>' +
        '<div class="bar-track"><div class="bar-fill" style="width:' + pct + '%"></div></div>' +
        '<strong class="r">' + fmtMoney(val) + '</strong></div>';
    }).join('') +
    '</div>';
}

function renderCatalogTable() {
  const search = ($('#pos-search').value || '').toLowerCase().trim();
  const rows = [];

  for (const p of state.products) {
    if (state.activeCategory !== 'all' && p.category !== state.activeCategory) continue;
    if (search) {
      const hit = p.name.toLowerCase().includes(search) ||
        p.sku.toLowerCase().includes(search) ||
        String(p.hsn).includes(search);
      if (!hit) continue;
    }

    const sellable = p.sellable != null ? p.sellable : p.stock;
    const stockBadge = sellable <= 0
      ? '<span class="stock-pill out">Out of Stock (0)</span>'
      : sellable <= 2
        ? '<span class="stock-pill low">' + sellable + ' Left (Low)</span>'
        : '<span class="stock-pill in">' + sellable + ' Available</span>';
    const reservedNote = p.reserved
      ? '<div class="prod-cat">Physical: ' + p.stock + ' · Reserved: ' + p.reserved + '</div>'
      : '';
    const curQty = state.cart[p.id] || 0;

    rows.push(
      '<tr>' +
      '<td><div><span class="sku-code">' + esc(p.sku) + '</span><span class="prod-name">' + esc(p.name) + '</span></div>' +
      '<div class="prod-cat">' + esc(p.category) + ' · per ' + esc(p.unit || 'unit') + '</div></td>' +
      '<td><span class="hsn-badge">HSN ' + esc(p.hsn) + '</span><span class="gst-badge">' + esc(p.gstPercent) + '% GST</span></td>' +
      '<td class="r"><strong>' + fmtMoney(p.price) + '</strong></td>' +
      '<td class="r">' + stockBadge + reservedNote + '</td>' +
      '<td class="c"><div class="qty-stepper">' +
      '<button type="button" class="qty-btn" data-step-id="' + p.id + '" data-delta="-1" ' + (curQty <= 0 ? 'disabled' : '') + '>-</button>' +
      '<input type="number" min="0" max="' + sellable + '" value="' + curQty + '" data-qty-id="' + p.id + '" aria-label="Quantity for ' + esc(p.name) + '">' +
      '<button type="button" class="qty-btn" data-step-id="' + p.id + '" data-delta="1" ' + (curQty >= sellable ? 'disabled' : '') + '>+</button>' +
      '</div></td>' +
      '</tr>'
    );
  }

  $('#products tbody').innerHTML = rows.length
    ? rows.join('')
    : '<tr><td colspan="5" class="c" style="padding:26px;color:#5e7280">No products match the current filter.</td></tr>';
}

function setCartQty(productId, rawNext) {
  const prod = state.products.find(p => p.id === productId);
  const sellable = prod ? (prod.sellable != null ? prod.sellable : prod.stock) : 0;
  let next = parseInt(rawNext, 10);
  if (isNaN(next) || next < 0) next = 0;
  if (next > sellable) {
    next = sellable;
    showToast('Max ' + sellable + ' sellable available for ' + (prod ? prod.name : 'item'));
  }
  state.cart[productId] = next;
  renderCatalogTable();
  updateCartPreview();
}

function getSelectedCartItems() {
  return state.products
    .filter(p => (state.cart[p.id] || 0) > 0)
    .map(p => ({ id: p.id, name: p.name, price: p.price, qty: state.cart[p.id] }));
}

async function updateCartPreview() {
  const items = getSelectedCartItems();
  const totalUnits = items.reduce((sum, it) => sum + it.qty, 0);
  $('#cart-count').textContent = items.length + ' SKUs, ' + totalUnits + ' units';

  const code = ($('#coupon').value || '').trim().toUpperCase();
  document.querySelectorAll('#promo-chips .promo-chip').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.code === code);
  });

  if (!items.length) {
    $('#cart-items-list').className = 'cart-items-empty';
    $('#cart-items-list').textContent = 'No items selected yet. Adjust quantities in the catalog table.';
    $('#preview-subtotal').textContent = '₹0.00';
    $('#preview-discount').textContent = '-₹0.00';
    $('#preview-taxable').textContent = '₹0.00';
    $('#preview-tax').textContent = '₹0.00';
    $('#preview-total').textContent = '₹0.00';
    $('#coupon-feedback').textContent = '';
    return;
  }

  $('#cart-items-list').className = '';
  $('#cart-items-list').innerHTML = items.map(it =>
    '<div class="cart-mini-item"><span>' + esc(it.name) + ' &times; ' + it.qty + '</span><strong>' + fmtMoney(it.price * it.qty) + '</strong></div>'
  ).join('');

  try {
    const res = await api('/api/pricing/preview', { method: 'POST', body: { items, coupon: code } });
    const t = res.totals || {};
    $('#preview-subtotal').textContent = fmtMoney(t.subtotal);
    $('#preview-discount').textContent = '-' + fmtMoney(t.discount);
    $('#preview-taxable').textContent = fmtMoney(t.taxable);
    $('#preview-tax').textContent = fmtMoney(t.tax) + ' (CGST ' + fmtMoney(t.cgst) + ' + SGST ' + fmtMoney(t.sgst) + ')';
    $('#preview-total').textContent = fmtMoney(t.total);

    const fb = $('#coupon-feedback');
    if (code && res.couponStatus) {
      if (res.couponStatus.valid) {
        fb.className = 'field-hint ok';
        fb.textContent = 'Promo ' + res.couponStatus.code + ' applied: saved ' + fmtMoney(t.discount);
      } else {
        fb.className = 'field-hint err';
        fb.textContent = res.couponStatus.error;
      }
    } else {
      fb.textContent = '';
    }
  } catch {
    // Ignore transient preview errors
  }
}

function updateCustomerCreditHint() {
  const id = Number($('#customer-select').value);
  const hint = $('#customer-credit-hint');
  if (!id) {
    $('#walkin-name-group').style.display = '';
    hint.textContent = '';
    return;
  }
  $('#walkin-name-group').style.display = 'none';
  const c = state.customers.find(x => x.id === id);
  if (c) {
    const avail = Math.max(0, Number(c.creditLimit) - Number(c.balance));
    hint.className = avail < 500 ? 'field-hint err' : 'field-hint';
    hint.textContent = 'Current Due: ' + fmtMoney(c.balance) + ' · Available Khata Credit: ' + fmtMoney(avail);
  }
}

async function loadProducts() {
  try {
    state.products = await api('/api/products');
    renderCatalogTable();
    renderInventoryAuditTable();
    renderOverviewQueuesAndAnalytics();
  } catch (err) {
    showToast(err.message);
  }
}

async function loadCustomers() {
  try {
    const data = await api('/api/customers');
    state.customers = data.customers || [];
    state.settlements = data.settlements || [];

    const prevPos = $('#customer-select').value;
    const prevSettle = $('#settle-customer').value;

    $('#customer-select').innerHTML = '<option value="">-- Walk-in / Custom Name --</option>' +
      state.customers.map(c =>
        '<option value="' + c.id + '">' + esc(c.name) + ' (' + esc(c.type) + ' · Due: ' + fmtMoney(c.balance) + ')</option>'
      ).join('');
    $('#settle-customer').innerHTML = state.customers.map(c =>
      '<option value="' + c.id + '">' + esc(c.name) + ' (Due: ' + fmtMoney(c.balance) + ')</option>'
    ).join('');

    if (prevPos) $('#customer-select').value = prevPos;
    if (prevSettle) $('#settle-customer').value = prevSettle;

    updateCustomerCreditHint();
    renderKhataTable();
    renderOverviewQueuesAndAnalytics();
  } catch (err) {
    showToast(err.message);
  }
}

async function loadOrders(syncOverviewOnly = false) {
  const search = syncOverviewOnly ? '' : ($('#orders-search').value || '');
  const status = syncOverviewOnly ? 'all' : ($('#orders-status').value || 'all');
  const from = syncOverviewOnly ? '' : ($('#orders-from').value || '');
  const to = syncOverviewOnly ? '' : ($('#orders-to').value || '');

  const qs = new URLSearchParams({ status, search, from, to }).toString();
  try {
    const rows = await api('/api/orders?' + qs);
    if (syncOverviewOnly || (!search && status === 'all' && !from && !to)) {
      state.orders = rows;
      renderOverviewQueuesAndAnalytics();
    }
    renderOrdersTable(rows);
  } catch (err) {
    showToast(err.message);
  }
}

function renderOrdersTable(rows) {
  if (!rows.length) {
    $('#orders tbody').innerHTML = '<tr><td colspan="12" class="c" style="padding:26px;color:#5e7280">No orders match the selected criteria.</td></tr>';
    return;
  }

  $('#orders tbody').innerHTML = rows.map(o => {
    const itemsText = (o.items || []).map(it => it.name + ' (' + it.qty + ')').join(', ');
    const st = o.status || 'completed';
    const cancelBtn = st !== 'cancelled'
      ? ' <button type="button" class="btn btn-danger-outline" data-cancel-order="' + o.id + '">Cancel</button>'
      : '';
    return '<tr>' +
      '<td><button type="button" class="link-btn" data-inspect-order="' + o.id + '">#' + o.id + '</button></td>' +
      '<td>' + esc(o.date) + '</td>' +
      '<td><strong>' + esc(o.customer || 'Walk-in') + '</strong></td>' +
      '<td style="max-width:250px;font-size:12px;color:#5e7280">' + esc(itemsText) + '</td>' +
      '<td><span class="sku-code">' + esc((o.paymentMode || 'cash').toUpperCase()) + '</span></td>' +
      '<td>' + (o.coupon ? '<span class="gst-badge">' + esc(o.coupon) + '</span>' : '<span style="color:#94a3b8">-</span>') + '</td>' +
      '<td class="r">' + fmtMoney(o.subtotal) + '</td>' +
      '<td class="r" style="color:#236442">' + (o.discount ? '-' + fmtMoney(o.discount) : '₹0.00') + '</td>' +
      '<td class="r">' + fmtMoney(o.tax) + '</td>' +
      '<td class="r"><strong>' + fmtMoney(o.total) + '</strong></td>' +
      '<td><span class="status-pill ' + esc(st) + '">' + esc(st) + '</span></td>' +
      '<td class="r" style="white-space:nowrap">' +
      '<button type="button" class="btn-link" data-inspect-order="' + o.id + '">Details</button> ' +
      '<a class="btn-link" href="/orders/' + o.id + '/invoice" target="_blank">Invoice &nearr;</a>' +
      cancelBtn +
      '</td></tr>';
  }).join('');
}

async function openOrderDetailModal(orderId) {
  try {
    const o = await api('/api/orders/' + orderId);
    const productMap = new Map(state.products.map(p => [Number(p.id), p]));
    const rowsHtml = (o.items || []).map(it => {
      const rate = resolveItemTaxRate(it, productMap);
      return '<tr>' +
        '<td><strong>' + esc(it.name) + '</strong><div class="prod-cat">' + esc(it.sku || '') + '</div></td>' +
        '<td><span class="hsn-badge">' + esc(it.hsn || '-') + '</span></td>' +
        '<td class="r">' + it.qty + '</td>' +
        '<td class="r">' + fmtMoney(it.price) + '</td>' +
        '<td class="r">' + rate + '%</td>' +
        '<td class="r"><strong>' + fmtMoney(Number(it.price) * Number(it.qty)) + '</strong></td>' +
        '</tr>';
    }).join('');

    const body =
      '<div class="chart-grid" style="margin-bottom:16px">' +
      '<div class="chart-card">' +
      '<div class="info-pair"><span>Customer</span><strong>' + esc(o.customer || 'Walk-in') + '</strong></div>' +
      '<div class="info-pair"><span>Order Date</span><strong>' + esc(o.date) + '</strong></div>' +
      '<div class="info-pair"><span>Payment Mode</span><strong>' + esc((o.paymentMode || 'cash').toUpperCase()) + '</strong></div>' +
      '</div>' +
      '<div class="chart-card">' +
      '<div class="info-pair"><span>Status</span><span class="status-pill ' + esc(o.status) + '">' + esc(o.status) + '</span></div>' +
      '<div class="info-pair"><span>Coupon</span><strong>' + esc(o.coupon || 'None') + '</strong></div>' +
      '<div class="info-pair"><span>Net Total</span><strong>' + fmtMoney(o.total) + '</strong></div>' +
      '</div></div>' +
      '<div class="table-wrap"><table class="data-table"><thead><tr><th>Item</th><th>HSN</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">GST</th><th class="r">Gross</th></tr></thead>' +
      '<tbody>' + rowsHtml + '</tbody></table></div>' +
      '<div style="margin-top:14px;text-align:right;font-size:13px">' +
      'Subtotal: <strong>' + fmtMoney(o.subtotal) + '</strong> &middot; ' +
      'Discount: <strong style="color:#236442">-' + fmtMoney(o.discount) + '</strong> &middot; ' +
      'GST: <strong>' + fmtMoney(o.tax) + '</strong> &middot; ' +
      'Total: <strong style="font-size:16px">' + fmtMoney(o.total) + '</strong>' +
      '</div>' +
      (o.cancelReason ? '<div class="err" style="margin-top:12px">Cancelled (' + esc(o.cancelledAt || '') + '): ' + esc(o.cancelReason) + '</div>' : '');

    const footer =
      (o.status !== 'cancelled' ? '<button type="button" class="btn btn-danger-outline" data-cancel-order="' + o.id + '">Cancel Order</button>' : '') +
      '<a class="btn btn-secondary" href="/orders/' + o.id + '/invoice" target="_blank">Open Printable GST Invoice &nearr;</a>' +
      '<button type="button" class="btn btn-primary" data-dialog-close>Done</button>';

    openDialog('Invoice & Order #' + o.id, body, footer);
  } catch (err) {
    showToast(err.message);
  }
}

function promptCancelOrder(orderId) {
  const body =
    '<p style="margin-top:0">Cancelling Order <strong>#' + orderId + '</strong> restores its item quantities to physical stock and reverses any Khata debit.</p>' +
    '<div class="form-group"><label for="cancel-reason-input">Cancellation Reason</label>' +
    '<input type="text" id="cancel-reason-input" value="Cancelled from Order Register" placeholder="Reason for audit log"></div>';
  const footer =
    '<button type="button" class="btn btn-secondary" data-dialog-close>Keep Order</button>' +
    '<button type="button" class="btn btn-danger-outline" id="confirm-cancel-btn" data-order-id="' + orderId + '">Confirm Cancellation</button>';
  openDialog('Confirm Order Cancellation', body, footer);
}

async function executeCancelOrder(orderId, reason) {
  try {
    await api('/api/orders/' + orderId + '/cancel', { method: 'POST', body: { reason } });
    closeDialog();
    const msgEl = $('#orders-action-msg');
    msgEl.className = 'ok';
    msgEl.textContent = 'Order #' + orderId + ' cancelled and inventory restored.';
    showToast('Order #' + orderId + ' cancelled · stock restored');
    await Promise.all([loadOrders(), loadProducts(), loadCustomers(), loadDashboard(), loadReconciliation()]);
  } catch (err) {
    const msgEl = $('#orders-action-msg');
    msgEl.className = 'err';
    msgEl.textContent = err.message;
    showToast(err.message);
  }
}

function renderKhataTable() {
  $('#customers-table tbody').innerHTML = state.customers.map(c => {
    const pct = c.creditLimit > 0 ? Math.min(100, Math.round((c.balance / c.creditLimit) * 100)) : 0;
    const fillCls = pct >= 85 ? 'crit' : pct >= 60 ? 'high' : '';
    const balColor = c.balance > 0 ? '#a03245' : '#236442';
    return '<tr>' +
      '<td><div class="cell-person">' +
      '<span class="avatar ' + avatarClass(c.name) + '">' + esc(initials(c.name)) + '</span>' +
      '<div><button type="button" class="link-btn" data-open-customer="' + c.id + '">' + esc(c.name) + '</button>' +
      '<div class="prod-cat">' + esc(c.phone) + '</div></div></div></td>' +
      '<td><span class="sku-code">' + esc(c.type) + '</span>' +
      (c.gstin ? '<div class="prod-cat">' + esc(c.gstin) + '</div>' : '') + '</td>' +
      '<td><div class="credit-meter">' +
      '<div class="credit-meter-track"><div class="credit-meter-fill ' + fillCls + '" style="width:' + pct + '%"></div></div>' +
      '<div class="prod-cat">' + pct + '% of ' + fmtMoney(c.creditLimit) + '</div></div></td>' +
      '<td class="r">' + fmtMoney(c.openingBalance) + '</td>' +
      '<td class="r">' + fmtMoney(c.totalBilled) + '</td>' +
      '<td class="r">' + fmtMoney(c.totalSettled) + '</td>' +
      '<td class="r"><strong style="color:' + balColor + '">' + fmtMoney(c.balance) + '</strong></td>' +
      '<td class="r" style="white-space:nowrap">' +
      '<button type="button" class="btn btn-secondary btn-sm" data-open-customer="' + c.id + '">Statement</button> ' +
      '<button type="button" class="btn btn-ghost btn-sm" data-prefill-settle="' + c.id + '">Settle</button>' +
      '</td></tr>';
  }).join('');

  $('#settlements-list').innerHTML = state.settlements.length
    ? state.settlements.map(s =>
      '<div class="settlement-card">' +
      '<div class="settlement-card-top"><span>' + esc(s.customerName) + '</span><span style="color:#236442">+' + fmtMoney(s.amount) + '</span></div>' +
      '<div class="settlement-card-sub">' + esc(s.date) + ' · ' + esc(String(s.mode).toUpperCase()) + ' · ' + esc(s.note || '') + '</div>' +
      '</div>'
    ).join('')
    : '<div class="prod-cat">No settlements logged yet.</div>';
}

function openCustomerStatement(customerId, initialTab = 'overview') {
  const c = state.customers.find(x => x.id === Number(customerId));
  if (!c) return;
  const custOrders = state.orders.filter(o => Number(o.customerId) === c.id);
  const custSettles = state.settlements.filter(s => Number(s.customerId) === c.id);
  const avail = Math.max(0, Number(c.creditLimit) - Number(c.balance));

  const renderPanel = tab => {
    if (tab === 'orders') {
      return custOrders.length
        ? '<div class="table-wrap"><table class="data-table"><thead><tr><th>Order #</th><th>Date</th><th>Mode</th><th>Status</th><th class="r">Total</th><th class="r">Invoice</th></tr></thead><tbody>' +
          custOrders.map(o =>
            '<tr><td>#' + o.id + '</td><td>' + esc(o.date) + '</td><td>' + esc((o.paymentMode || 'cash').toUpperCase()) + '</td>' +
            '<td><span class="status-pill ' + esc(o.status) + '">' + esc(o.status) + '</span></td>' +
            '<td class="r"><strong>' + fmtMoney(o.total) + '</strong></td>' +
            '<td class="r"><a class="btn-link" href="/orders/' + o.id + '/invoice" target="_blank">Invoice &nearr;</a></td></tr>'
          ).join('') + '</tbody></table></div>'
        : '<div class="queue-empty">No orders recorded for this customer yet.</div>';
    }
    if (tab === 'settlements') {
      return custSettles.length
        ? '<div class="settlements-feed">' + custSettles.map(s =>
            '<div class="settlement-card"><div class="settlement-card-top"><span>Receipt #' + s.id + ' · ' + esc(s.mode.toUpperCase()) + '</span><span style="color:#236442">+' + fmtMoney(s.amount) + '</span></div>' +
            '<div class="settlement-card-sub">' + esc(s.date) + ' · ' + esc(s.note) + '</div></div>'
          ).join('') + '</div>'
        : '<div class="queue-empty">No payment settlements recorded yet.</div>';
    }
    return '<div class="chart-grid">' +
      '<div class="chart-card">' +
      '<div class="info-pair"><span>Account Type</span><strong>' + esc(c.type) + '</strong></div>' +
      '<div class="info-pair"><span>Phone</span><strong>' + esc(c.phone) + '</strong></div>' +
      '<div class="info-pair"><span>GSTIN</span><strong>' + esc(c.gstin || 'Unregistered / Retail') + '</strong></div>' +
      '<div class="info-pair"><span>Credit Limit</span><strong>' + fmtMoney(c.creditLimit) + '</strong></div>' +
      '</div>' +
      '<div class="chart-card">' +
      '<div class="info-pair"><span>Opening Balance</span><strong>' + fmtMoney(c.openingBalance) + '</strong></div>' +
      '<div class="info-pair"><span>Total Billed</span><strong>' + fmtMoney(c.totalBilled) + '</strong></div>' +
      '<div class="info-pair"><span>Total Settled</span><strong style="color:#236442">' + fmtMoney(c.totalSettled) + '</strong></div>' +
      '<div class="info-pair"><span>Balance Due</span><strong style="color:#a03245">' + fmtMoney(c.balance) + '</strong></div>' +
      '<div class="info-pair"><span>Available Credit</span><strong>' + fmtMoney(avail) + '</strong></div>' +
      '</div></div>';
  };

  const dlg = $('#dialog');
  dlg.innerHTML =
    '<header class="chart-header">' +
    '<div class="chart-identity">' +
    '<span class="avatar ' + avatarClass(c.name) + '">' + esc(initials(c.name)) + '</span>' +
    '<div><div class="eyebrow">Khata Account Statement</div><h2 id="dialog-title" style="margin:0">' + esc(c.name) + '</h2>' +
    '<div class="prod-cat">' + esc(c.type) + ' · ' + esc(c.phone) + (c.gstin ? ' · GSTIN ' + esc(c.gstin) : '') + '</div></div>' +
    '</div>' +
    '<button type="button" class="icon-btn" data-dialog-close aria-label="Close statement"><svg viewBox="0 0 24 24"><path d="M6 6l12 12 M18 6 6 18"/></svg></button>' +
    '</header>' +
    '<nav class="chart-tabs" role="tablist">' +
    [['overview', 'Overview'], ['orders', 'Billed Orders (' + custOrders.length + ')'], ['settlements', 'Settlements (' + custSettles.length + ')']].map(([k, lbl]) =>
      '<button type="button" role="tab" aria-selected="' + (k === initialTab) + '" data-stmt-tab="' + k + '">' + lbl + '</button>'
    ).join('') +
    '</nav>' +
    '<div class="chart-content" id="stmt-body">' + renderPanel(initialTab) + '</div>' +
    '<footer class="dialog-footer">' +
    '<button type="button" class="btn btn-secondary" data-dialog-close>Close</button>' +
    '<button type="button" class="btn btn-primary" data-prefill-settle="' + c.id + '">Record Settlement</button>' +
    '</footer>';

  dlg.querySelectorAll('[data-stmt-tab]').forEach(btn => {
    btn.onclick = () => {
      dlg.querySelectorAll('[data-stmt-tab]').forEach(b => b.setAttribute('aria-selected', String(b === btn)));
      $('#stmt-body').innerHTML = renderPanel(btn.dataset.stmtTab);
    };
  });
  if (!dlg.open) dlg.showModal();
}

function renderInventoryAuditTable() {
  $('#inventory-audit-table tbody').innerHTML = state.products.map(p => {
    const sellable = p.sellable != null ? p.sellable : p.stock;
    let health = '<span class="stock-pill in">Healthy</span>';
    if (sellable === 0) health = '<span class="stock-pill out">Depleted</span>';
    else if (sellable <= 2) health = '<span class="stock-pill low">Critical (1-2 Left)</span>';
    else if (sellable <= p.reorderLevel) health = '<span class="stock-pill low">Below Reorder (' + p.reorderLevel + ')</span>';

    return '<tr>' +
      '<td><span class="sku-code">' + esc(p.sku) + '</span></td>' +
      '<td><strong>' + esc(p.name) + '</strong></td>' +
      '<td>' + esc(p.category) + '</td>' +
      '<td><span class="hsn-badge">' + esc(p.hsn) + '</span></td>' +
      '<td class="r">' + p.gstPercent + '%</td>' +
      '<td class="r">' + fmtMoney(p.price) + '</td>' +
      '<td class="r">' + p.stock + '</td>' +
      '<td class="r">' + (p.reserved || 0) + '</td>' +
      '<td class="r"><strong>' + sellable + '</strong></td>' +
      '<td>' + health + '</td></tr>';
  }).join('');
}

function renderHsnSummaryTable() {
  const productMap = new Map(state.products.map(p => [Number(p.id), p]));
  const buckets = {};
  state.orders.filter(o => o.status !== 'cancelled').forEach(o => {
    const ratio = o.subtotal > 0 ? Number(o.discount || 0) / Number(o.subtotal) : 0;
    (o.items || []).forEach(it => {
      const hsn = it.hsn || 'OTHER';
      const rate = resolveItemTaxRate(it, productMap);
      const taxable = Number(it.price) * Number(it.qty) * (1 - ratio);
      const gst = taxable * (rate / 100);
      if (!buckets[hsn]) buckets[hsn] = { hsn, rate, lines: 0, taxable: 0, gst: 0 };
      buckets[hsn].lines += 1;
      buckets[hsn].taxable += taxable;
      buckets[hsn].gst += gst;
    });
  });

  const rows = Object.values(buckets).sort((a, b) => a.hsn.localeCompare(b.hsn));
  $('#hsn-summary-table tbody').innerHTML = rows.length
    ? rows.map(r => {
      const cgst = Math.round((r.gst / 2) * 100) / 100;
      const sgst = Math.round((r.gst - cgst) * 100) / 100;
      return '<tr>' +
        '<td><span class="hsn-badge">' + esc(r.hsn) + '</span></td>' +
        '<td class="r"><span class="gst-badge">' + r.rate + '%</span></td>' +
        '<td class="r">' + r.lines + '</td>' +
        '<td class="r">' + fmtMoney(r.taxable) + '</td>' +
        '<td class="r">' + fmtMoney(cgst) + '</td>' +
        '<td class="r">' + fmtMoney(sgst) + '</td>' +
        '<td class="r"><strong>' + fmtMoney(r.gst) + '</strong></td></tr>';
    }).join('')
    : '<tr><td colspan="7" class="c" style="padding:20px;color:#5e7280">No active line items.</td></tr>';
}

async function loadReconciliation() {
  try {
    const data = await api('/api/reports/gst-reconciliation');
    state.recon = data;
    const pill = $('#recon-summary-pill');
    if (data.mismatchCount > 0) {
      pill.className = 'status-pill cancelled';
      pill.textContent = data.mismatchCount + ' of ' + data.totalChecked + ' Mismatched (Δ ' + fmtMoney(data.totalDelta) + ')';
    } else {
      pill.className = 'status-pill completed';
      pill.textContent = 'All ' + data.totalChecked + ' Active Invoices Balanced';
    }

    $('#recon-table tbody').innerHTML = (data.rows || []).map(r => {
      const badge = r.matched
        ? '<span class="status-pill completed">Matched</span>'
        : '<span class="status-pill cancelled">Mismatch</span>';
      const deltaStr = (r.delta > 0 ? '+' : '') + fmtMoney(r.delta);
      const deltaStyle = r.matched ? 'color:#236442;font-weight:650' : 'color:#a03245;font-weight:750';
      return '<tr>' +
        '<td><a class="btn-link" href="/orders/' + r.orderId + '/invoice" target="_blank">#' + r.orderId + ' &nearr;</a></td>' +
        '<td>' + esc(r.date) + '</td>' +
        '<td>' + esc(r.customer) + '</td>' +
        '<td>' + (r.coupon ? '<span class="gst-badge">' + esc(r.coupon) + '</span>' : '-') + '</td>' +
        '<td class="r">' + fmtMoney(r.ledgerSubtotal) + '</td>' +
        '<td class="r">-' + fmtMoney(r.ledgerDiscount) + '</td>' +
        '<td class="r">' + fmtMoney(r.ledgerTax) + '</td>' +
        '<td class="r"><strong>' + fmtMoney(r.ledgerTotal) + '</strong></td>' +
        '<td class="r">-' + fmtMoney(r.invoiceDiscount) + '</td>' +
        '<td class="r">' + fmtMoney(r.invoiceTax) + '</td>' +
        '<td class="r"><strong>' + fmtMoney(r.invoiceTotal) + '</strong></td>' +
        '<td class="r" style="' + deltaStyle + '">' + deltaStr + '</td>' +
        '<td>' + badge + '</td></tr>';
    }).join('');

    renderHsnSummaryTable();
  } catch (err) {
    showToast(err.message);
  }
}

async function refreshAll() {
  await Promise.all([
    loadDashboard(),
    loadProducts(),
    loadCustomers(),
    loadOrders(true),
    loadReconciliation()
  ]);
}

// Event Listeners
document.addEventListener('click', async e => {
  const nav = e.target.closest('[data-tab]');
  if (nav) {
    e.preventDefault();
    showTab(nav.dataset.tab);
    return;
  }

  const jump = e.target.closest('[data-jump]');
  if (jump) {
    e.preventDefault();
    showTab(jump.dataset.jump);
    return;
  }

  const stepBtn = e.target.closest('[data-step-id]');
  if (stepBtn) {
    const id = Number(stepBtn.dataset.stepId);
    const delta = Number(stepBtn.dataset.delta);
    setCartQty(id, (state.cart[id] || 0) + delta);
    return;
  }

  const catBtn = e.target.closest('#pos-categories .cat-pill');
  if (catBtn) {
    state.activeCategory = catBtn.dataset.cat;
    document.querySelectorAll('#pos-categories .cat-pill').forEach(b => b.classList.toggle('active', b === catBtn));
    renderCatalogTable();
    return;
  }

  const promoBtn = e.target.closest('#promo-chips .promo-chip');
  if (promoBtn) {
    $('#coupon').value = promoBtn.dataset.code;
    updateCartPreview();
    return;
  }

  const inspectBtn = e.target.closest('[data-inspect-order]');
  if (inspectBtn) {
    openOrderDetailModal(Number(inspectBtn.dataset.inspectOrder));
    return;
  }

  const cancelBtn = e.target.closest('[data-cancel-order]');
  if (cancelBtn) {
    promptCancelOrder(Number(cancelBtn.dataset.cancelOrder));
    return;
  }

  if (e.target.id === 'confirm-cancel-btn') {
    const id = Number(e.target.dataset.orderId);
    const reason = ($('#cancel-reason-input')?.value || '').trim() || 'Cancelled from Order Register';
    await executeCancelOrder(id, reason);
    return;
  }

  const openCustBtn = e.target.closest('[data-open-customer]');
  if (openCustBtn) {
    openCustomerStatement(Number(openCustBtn.dataset.openCustomer));
    return;
  }

  const settleBtn = e.target.closest('[data-prefill-settle]');
  if (settleBtn) {
    closeDialog();
    showTab('khata');
    $('#settle-customer').value = String(settleBtn.dataset.prefillSettle);
    $('#settle-amount').focus();
    return;
  }

  if (e.target.closest('[data-dialog-close]')) {
    closeDialog();
  }
});

document.addEventListener('change', e => {
  if (e.target.matches('[data-qty-id]')) {
    setCartQty(Number(e.target.dataset.qtyId), e.target.value);
  }
  if (e.target.id === 'customer-select') {
    updateCustomerCreditHint();
  }
});

$('#pos-search').addEventListener('input', renderCatalogTable);
$('#coupon').addEventListener('input', updateCartPreview);
$('#recon-alert-btn').addEventListener('click', () => showTab('audit'));
$('#topbar-new-bill').addEventListener('click', e => { e.preventDefault(); showTab('new'); });

$('#mobile-menu-btn').addEventListener('click', () => {
  const open = $('#sidebar').classList.toggle('open');
  $('#mobile-menu-btn').setAttribute('aria-expanded', String(open));
});

$('#btn-refresh-all').addEventListener('click', async () => {
  await refreshAll();
  showToast('Workspace data refreshed');
});

$('#clear-cart').addEventListener('click', () => {
  state.cart = {};
  $('#coupon').value = '';
  $('#customer').value = '';
  $('#customer-select').value = '';
  $('#msg').className = '';
  $('#msg').innerHTML = '';
  updateCustomerCreditHint();
  renderCatalogTable();
  updateCartPreview();
});

$('#place').addEventListener('click', async () => {
  const items = getSelectedCartItems();
  const msg = $('#msg');
  if (!items.length) {
    msg.className = 'err';
    msg.textContent = 'Pick at least one item from the catalog.';
    return;
  }
  const custId = $('#customer-select').value;
  try {
    const order = await api('/api/orders', {
      method: 'POST',
      body: {
        items,
        customerId: custId ? Number(custId) : null,
        customer: $('#customer').value,
        paymentMode: $('#payment-mode').value,
        status: $('#order-status').value,
        coupon: $('#coupon').value
      }
    });
    state.cart = {};
    msg.className = 'ok';
    msg.innerHTML = '<strong>Order #' + order.id + ' placed!</strong> Total: ' + fmtMoney(order.total) +
      ' &middot; <a href="/orders/' + order.id + '/invoice" target="_blank">Open GST Invoice &nearr;</a>';
    showToast('Order #' + order.id + ' committed (' + fmtMoney(order.total) + ')');
    updateCartPreview();
    await refreshAll();
  } catch (err) {
    msg.className = 'err';
    msg.textContent = err.message;
    showToast(err.message);
  }
});

$('#btn-filter-orders').addEventListener('click', () => loadOrders(false));
$('#btn-reset-orders').addEventListener('click', () => {
  $('#orders-search').value = '';
  $('#orders-status').value = 'all';
  $('#orders-from').value = '';
  $('#orders-to').value = '';
  loadOrders(false);
});

$('#btn-record-settlement').addEventListener('click', async () => {
  const custId = $('#settle-customer').value;
  const amount = $('#settle-amount').value;
  const mode = $('#settle-mode').value;
  const note = $('#settle-note').value;
  const khataMsg = $('#khata-msg');

  try {
    const res = await api('/api/customers/' + custId + '/settle', {
      method: 'POST',
      body: { amount, mode, note }
    });
    khataMsg.className = 'ok';
    khataMsg.textContent = 'Recorded settlement for ' + res.customer.name + '. Updated balance: ' + fmtMoney(res.customer.balance);
    $('#settle-amount').value = '';
    $('#settle-note').value = '';
    showToast('Settled ' + fmtMoney(res.settlement.amount) + ' for ' + res.customer.name);
    await refreshAll();
  } catch (err) {
    khataMsg.className = 'err';
    khataMsg.textContent = err.message;
    showToast(err.message);
  }
});

$('#btn-export-orders-csv').addEventListener('click', async () => {
  try {
    const qs = new URLSearchParams({
      status: $('#orders-status').value || 'all',
      search: $('#orders-search').value || '',
      from: $('#orders-from').value || '',
      to: $('#orders-to').value || ''
    }).toString();
    const rows = await api('/api/orders?' + qs);
    downloadCsv(
      'shopledger-orders.csv',
      ['Order ID', 'Date', 'Customer', 'Payment Mode', 'Coupon', 'Subtotal', 'Discount', 'GST', 'Total', 'Status'],
      rows.map(o => [o.id, o.date, o.customer, o.paymentMode, o.coupon, o.subtotal, o.discount, o.tax, o.total, o.status])
    );
    showToast('Exported ' + rows.length + ' orders to CSV');
  } catch (err) {
    showToast(err.message);
  }
});

$('#btn-export-gst-csv').addEventListener('click', () => {
  const rows = (state.recon && state.recon.rows) || [];
  downloadCsv(
    'shopledger-gst-reconciliation.csv',
    ['Order ID', 'Date', 'Customer', 'Coupon', 'Subtotal', 'Ledger Disc', 'Ledger GST', 'Ledger Total', 'Invoice Disc', 'Invoice GST', 'Invoice Total', 'Variance', 'Matched'],
    rows.map(r => [r.orderId, r.date, r.customer, r.coupon, r.ledgerSubtotal, r.ledgerDiscount, r.ledgerTax, r.ledgerTotal, r.invoiceDiscount, r.invoiceTax, r.invoiceTotal, r.delta, r.matched])
  );
  showToast('Exported GST reconciliation report');
});

$('#global-search-form').addEventListener('submit', e => {
  e.preventDefault();
  const q = ($('#global-search-input').value || '').trim().toLowerCase();
  if (!q) return;

  const matchedCustomer = state.customers.find(c => c.name.toLowerCase().includes(q) || c.phone.includes(q));
  if (matchedCustomer) {
    showTab('khata');
    openCustomerStatement(matchedCustomer.id);
    return;
  }
  const matchedOrder = state.orders.find(o => String(o.id) === q.replace('#', '') || (o.customer || '').toLowerCase().includes(q));
  if (matchedOrder && /^\d+$/.test(q.replace('#', ''))) {
    showTab('orders');
    $('#orders-search').value = q.replace('#', '');
    loadOrders(false);
    return;
  }
  showTab('new');
  $('#pos-search').value = q;
  renderCatalogTable();
});

document.addEventListener('keydown', e => {
  if (e.key === '/' && !e.target.closest('input, select, textarea') && !$('#dialog').open) {
    e.preventDefault();
    $('#global-search-input').focus();
  }
});

window.addEventListener('hashchange', () => {
  const tab = (location.hash || '#overview').slice(1);
  showTab(tab, false);
});

// Boot
setGreeting();
const initialTab = (location.hash || '#overview').slice(1);
showTab(TAB_TITLES[initialTab] ? initialTab : 'overview', false);
refreshAll();
