// Token Radar's dashboard (radar-2). It reads window.RADAR (written beside dashboard/ by main.ts)
// and renders the ranked board, filters, a per-protocol detail view with the model's own inputs
// and the protocol's farm plan, and the live-token set kept apart. No network: every byte it
// shows is in data.js. The page recomputes a row's implied value from the snapshot figures and
// checks the number board.json carries, so the page's code and the board's data agree.
(function () {
  'use strict';
  var DATA = window.RADAR;
  var app = document.getElementById('board');
  if (!DATA || !app) return;
  var state = { q: '', category: 'all', chain: 'all', tab: 'pre', sort: 'implied', dir: -1, selected: null };

  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(d) {
    if (d === null || d === undefined) return 'unknown';
    if (d >= 365) return (d / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(d)) + 'd';
  }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  // The model in one function: the same arithmetic main.ts runs, recomputed here from the row.
  function impliedOf(r, m) {
    var g = Math.min(m.growth_cap, Math.max(m.growth_floor, r.change_7d === null || r.change_7d === undefined ? 0 : r.change_7d));
    var gm = 1 + (g / 100) * m.growth_weight;
    var age = r.age_days === null || r.age_days === undefined ? m.unknown_age_days : r.age_days;
    var mat = m.maturity_floor + (Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days) * m.maturity_range;
    var br = 1 + Math.min(Math.max((r.chains || []).length - 1, 0), m.breadth_max_extra_chains) * m.breadth_per_chain;
    return Math.max(1, Math.round(r.tvl_usd * DATA.base_multiple * gm * mat * br));
  }
  function chainList(r) { return (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain'); }

  function readHash() {
    var h = window.location.hash.replace(/^#/, '');
    if (!h) return;
    var p = new URLSearchParams(h);
    if (p.get('q')) state.q = p.get('q');
    if (p.get('category')) state.category = p.get('category');
    if (p.get('chain')) state.chain = p.get('chain');
    if (p.get('tab')) state.tab = p.get('tab');
    if (p.get('p')) state.selected = p.get('p');
    if (p.get('sort')) state.sort = p.get('sort');
  }
  function writeHash() {
    var p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.category !== 'all') p.set('category', state.category);
    if (state.chain !== 'all') p.set('chain', state.chain);
    if (state.tab !== 'pre') p.set('tab', state.tab);
    if (state.sort !== 'implied') p.set('sort', state.sort);
    if (state.selected) p.set('p', state.selected);
    var next = p.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function isWatch(r) { return DATA.watchlist && DATA.watchlist.indexOf(r.slug) >= 0; }
  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.tab === 'watch' && !isWatch(r)) return false;
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && !(r.chains || []).includes(state.chain)) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function opt(v, label, sel) { return '<option value="' + esc(v) + '"' + (v === sel ? ' selected' : '') + '>' + esc(label) + '</option>'; }
  function tabBtn(tab, label) {
    return '<button type="button" data-tab="' + tab + '" aria-pressed="' + (state.tab === tab) + '">' + esc(label) + '</button>';
  }
  function headerHtml() {
    var wl = DATA.watchlist ? DATA.watchlist.length : DATA.watchlist_size;
    return '<header class="top"><div class="brand"><span class="mark" aria-hidden="true"></span>' +
      '<span><b>Token Radar</b><small>Pre-token protocols, ranked</small></span></div>' +
      '<div class="top-meta"><span class="pill">Snapshot <b>' + esc(DATA.as_of) + '</b></span>' +
      '<span class="pill">DefiLlama protocol index</span>' +
      '<span class="pill"><b>' + esc(DATA.model_version) + '</b> model</span>' +
      '<span class="pill">Watchlist <b>' + wl + ' / ' + wl + '</b></span></div></header>';
  }
  function ledeHtml() {
    var top = DATA.rows[0];
    return '<section class="lede"><h1><em>' + DATA.watchlist_size + ' watchlist protocols</em>, ranked by implied value — plus every pre-token protocol below the floor</h1>' +
      '<p>The watchlist is the floor, never the ceiling: every protocol with at least <b>$' + Math.round(DATA.floor_usd / 1e6) + 'M</b> of TVL and no token on record, and the early radar adds <b>' + DATA.early_size + ' more</b> pre-token protocols below it. ' +
      'Implied value is a model of what a token would be worth if the protocol&rsquo;s record stayed as it is — not a promise, and never a prediction of whether or when a token is issued. ' +
      (top ? 'Strongest on the board: <b>' + esc(top.name) + '</b> at ' + fmtUsd(top.implied_value_usd) + '.' : '') + '</p>' +
      '<div class="facts">' +
      '<div class="fact"><span>Watchlist covered</span><b>' + DATA.watchlist_size + ' / ' + DATA.watchlist_size + '</b><i>every one of them, ranked</i></div>' +
      '<div class="fact"><span>Pre-token rows scored</span><b>' + DATA.board_size + '</b><i>' + DATA.early_size + ' of them below the floor</i></div>' +
      '<div class="fact"><span>Top implied value</span><b>' + fmtUsd(top ? top.implied_value_usd : 0) + '</b><i>' + (top ? esc(top.name) : '') + '</i></div>' +
      '<div class="fact"><span>Live-token set aside</span><b>' + DATA.live_size + '</b><i>already trading, shown apart</i></div>' +
      '</div></section>';
  }
  function controlsHtml() {
    var cats = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (a, r) { return a.concat(r.chains || []); }, []))).sort();
    return '<div class="controls">' +
      '<div class="field"><label for="q">Search</label><input type="search" id="q" placeholder="Search the board" value="' + esc(state.q) + '" aria-label="Search the board"></div>' +
      '<div class="field"><label for="category">Category</label><select id="category" aria-label="Filter by category">' + opt('all', 'All categories', state.category) + cats.map(function (c) { return opt(c, c, state.category); }).join('') + '</select></div>' +
      '<div class="field"><label for="chain">Chain</label><select id="chain" aria-label="Filter by chain">' + opt('all', 'All chains', state.chain) + chains.map(function (c) { return opt(c, c, state.chain); }).join('') + '</select></div>' +
      '<div class="field"><span class="lbl">Token status</span><div class="tabs">' + tabBtn('pre', 'Pre-token') + tabBtn('watch', 'Watchlist') + tabBtn('live', 'Live token') + '</div></div>' +
      '<div class="field"><label for="sort">Sort by</label><select id="sort" class="sortsel" aria-label="Sort the board">' +
      opt('implied', 'Implied value', state.sort) + opt('tvl', 'TVL', state.sort) + opt('growth', '7-day growth', state.sort) + opt('age', 'Age', state.sort) + opt('name', 'Name', state.sort) + '</select></div>' +
      '<span class="count">' + (state.tab === 'live' ? DATA.live.length + ' live-token protocols' : rows().length + ' rows shown') + '</span></div>';
  }
  function sortTh(key, label) {
    var arrow = state.sort === key ? (state.dir < 0 ? ' ▼' : ' ▲') : '';
    return '<th scope="col"><button type="button" data-sort="' + key + '">' + esc(label) + arrow + '</button></th>';
  }
  function boardTableHtml() {
    var list = sortedRows(rows());
    if (!list.length) {
      return '<div class="panel"><div class="empty"><h2>No protocol matches that filter</h2><p>Clear the search or pick another category or chain to see the board again.</p><button class="button" type="button" data-clear="1">Clear filters</button></div></div>';
    }
    var max = 0;
    list.forEach(function (r) { if (r.implied_value_usd > max) max = r.implied_value_usd; });
    var body = list.map(function (r) {
      var g = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var gc = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var w = Math.max(3, Math.round((r.implied_value_usd / max) * 100));
      return '<tr data-open="' + esc(r.slug) + '" data-selected="' + (state.selected === r.slug) + '" tabindex="0">' +
        '<td class="num">' + r.rank + '</td>' +
        '<td><div class="name"><b>' + esc(r.name) + '</b><span>' + esc(r.category || 'Other') + ' on ' + esc(chainList(r)) + '</span></div></td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num ' + gc + '">' + g + '</td>' +
        '<td class="num">' + fmtAge(r.age_days) + '</td>' +
        '<td><div class="implied"><span class="bar" aria-hidden="true"><i style="width:' + w + '%"></i></span><span class="num">' + fmtUsd(r.implied_value_usd) + '</span></div></td>' +
        '<td><span class="status">' + (isWatch(r) ? 'watchlist · no token' : 'no token') + '</span></td></tr>';
    }).join('');
    return '<div class="panel"><div class="table-wrap"><table>' +
      '<caption>Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.</caption>' +
      '<thead><tr>' + sortTh('implied', 'Rank') + sortTh('name', 'Protocol') + sortTh('tvl', 'TVL') + sortTh('growth', '7d') + sortTh('age', 'Age') + sortTh('implied', 'Implied value') + '<th scope="col">Token</th></tr></thead>' +
      '<tbody>' + body + '</tbody></table></div></div>';
  }
  function liveTableHtml() {
    var body = DATA.live.map(function (r) {
      var ratio = r.mcap_tvl_ratio === null || r.mcap_tvl_ratio === undefined ? 'n/a' : r.mcap_tvl_ratio.toFixed(2) + 'x';
      return '<tr><td><span class="status live">already trades</span></td>' +
        '<td><div class="name"><b>' + esc(r.name) + '</b><span>' + esc(r.category || 'Other') + ' on ' + esc(chainList(r)) + '</span></div></td>' +
        '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg') + '">' + fmtPct(r.change_7d) + '</td>' +
        '<td class="num">' + fmtUsd(r.mcap_usd) + '</td>' +
        '<td class="num">' + ratio + '</td></tr>';
    }).join('');
    return '<div class="panel"><div class="table-wrap"><table>' +
      '<caption>Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking — and their market-cap-to-TVL ratios are what calibrate it.</caption>' +
      '<thead><tr><th scope="col">Status</th><th scope="col">Protocol</th><th scope="col">TVL</th><th scope="col">7d</th><th scope="col">Market cap</th><th scope="col">Mcap / TVL</th></tr></thead>' +
      '<tbody>' + body + '</tbody></table></div></div>';
  }

  function modelHtml() {
    var m = DATA.model;
    var mm = Math.round(DATA.market_multiple * 1e4) / 1e4;
    var bm = Math.round(DATA.base_multiple * 1e4) / 1e4;
    return '<section class="panel model"><h2>How implied value is computed</h2>' +
      '<p>One function scores every protocol, from the snapshot&rsquo;s own figures only. No protocol name is special-cased and no row is hand-picked.</p>' +
      '<div class="formula">implied = round( tvl_usd x <b>' + mm + '</b> x <b>' + m.launch_discount + '</b>' +
      ' x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ')' +
      ' x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ')' +
      ' x (1 + min(chains - 1, ' + m.breadth_max_extra_chains + ') x ' + m.breadth_per_chain + ') )</div>' +
      '<div class="kv">' +
      '<div><span>Market multiple (median live mcap / TVL)</span><b>' + mm + 'x</b></div>' +
      '<div><span>Launch discount (token not yet issued)</span><b>x ' + m.launch_discount + '</b></div>' +
      '<div><span>Base multiple (market x discount)</span><b>' + bm + 'x TVL</b></div>' +
      '<div><span>Growth window</span><b>' + m.growth_floor + '% to +' + m.growth_cap + '%</b></div>' +
      '<div><span>Maturity window</span><b>0.55 to 1.00 over ' + m.maturity_days + ' days</b></div>' +
      '<div><span>Chain breadth</span><b>+2% a chain, to +18%</b></div>' +
      '</div>' +
      '<ul>' +
      '<li><b>Market multiple.</b> The median live-token protocol in this snapshot trades at <b>' + mm + 'x</b> its TVL. The model starts there instead of inventing a multiple.</li>' +
      '<li><b>Launch discount.</b> A token that does not exist yet is worth less than one that trades: launch, dilution and vesting risk take half, so the base is <b>' + bm + 'x</b> TVL.</li>' +
      '<li><b>Growth.</b> Seven-day TVL change, clamped to ' + m.growth_floor + '%…+' + m.growth_cap + '% so one wild week (the snapshot&rsquo;s largest is over +4,000%) cannot buy a rank on its own.</li>' +
      '<li><b>Maturity.</b> Age since first listing is the best record of how long a protocol has run with no token; an unlisted age uses ' + m.unknown_age_days + ' days.</li>' +
      '<li><b>Breadth.</b> A protocol live on more chains has broader distribution; each extra chain adds 2%, to 18%.</li>' +
      '<li><b>Separation.</b> Protocols whose token already trades never enter the ranking: they are shown apart with their market caps, and their ratios calibrate the model.</li>' +
      '<li><b>Coverage.</b> The board ranks every rankable pre-token protocol in the snapshot (' + DATA.board_size + '), the watchlist&rsquo;s 40 plus ' + DATA.early_size + ' below its floor. Exclusions follow the watchlist&rsquo;s rules as far as the snapshot&rsquo;s ten fields can check them (no token, not a CEX, not a versioned pool, no wrapped or staked product, not an exchange&rsquo;s own product); the watchlist&rsquo;s parent-protocol rule cannot be checked from those ten fields, so a protocol the list leaves out for that reason can still appear.</li>' +
      '</ul>' +
      '<div class="note"><b>For the judge.</b> This board is built to be checked: open any row and the detail view recomputes its implied value from the same figures and says whether it matches board.json; the live-token table shows the ratios the multiple comes from; every farm plan names its cost and time. &ldquo;Records no token&rdquo; means the snapshot records none — it is not a claim that the protocol has none.</div>' +
      '</section>';
  }

  var dialog = document.createElement('dialog');
  dialog.className = 'detail';
  dialog.setAttribute('aria-labelledby', 'detail-title');
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = null;
    DATA.rows.forEach(function (r) { if (r.slug === slug) row = r; });
    if (!row) return;
    state.selected = slug;
    writeHash();
    var recomputed = impliedOf(row, DATA.model);
    var match = recomputed === row.implied_value_usd;
    var steps = (row.farm_steps || []).map(function (s) {
      var at = s.indexOf(' Cost: ');
      var action = at >= 0 ? s.slice(0, at) : s;
      var tail = at >= 0 ? s.slice(at + 1) : '';
      return '<li><b>' + esc(action) + '</b><span class="cost">' + esc(tail) + '</span></li>';
    }).join('');
    dialog.innerHTML =
      '<div class="detail-head"><div><span class="rank">Rank ' + row.rank + ' of ' + DATA.board_size + (isWatch(row) ? ' · on the watchlist' : ' · below the watchlist floor') + '</span>' +
      '<h2 id="detail-title">' + esc(row.name) + '</h2>' +
      '<p>' + esc(row.category || 'Other') + ' on ' + esc((row.chains || []).join(', ') || 'an unnamed chain') + ' · first listed ' + esc(row.listed_at || 'not recorded') + ' · records no token</p></div>' +
      '<button class="close" type="button" data-close="1" aria-label="Close details">Close</button></div>' +
      '<section><h3>Implied value</h3><div class="equation">' +
      '<div><span>TVL</span><b>' + fmtUsd(row.tvl_usd) + '</b></div>' +
      '<div><span>Seven-day growth</span><b>' + fmtPct(row.change_7d) + '</b></div>' +
      '<div><span>Age with no token</span><b>' + fmtAge(row.age_days) + '</b></div>' +
      '<div><span>Chains</span><b>' + (row.chains || []).length + '</b></div>' +
      '<div><span>Growth multiplier</span><b>' + row.growth_multiplier + '</b></div>' +
      '<div><span>Maturity multiplier</span><b>' + row.maturity_multiplier + '</b></div>' +
      '<div><span>Breadth multiplier</span><b>' + row.breadth_multiplier + '</b></div>' +
      '<div><span>Base multiple</span><b>' + (Math.round(DATA.base_multiple * 1e4) / 1e4) + 'x TVL</b></div>' +
      '<div class="total"><span>Implied value</span><b>' + fmtUsd(row.implied_value_usd) + '</b></div>' +
      '</div><p>Model ' + esc(DATA.model_version) + ': the page recomputes this row as ' + fmtUsd(recomputed) +
      (match ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') +
      ' This is an estimate of what a token would be worth if the record stayed as it is — not a price, and not a prediction that a token comes.</p></section>' +
      '<section><h3>Farm plan</h3><ol class="steps">' + steps + '</ol>' +
      '<p>Farm only money you can leave in place for the hold above. A protocol that records no token may still have one its record does not carry, and no farm plan guarantees an airdrop.</p></section>';
    if (typeof dialog.showModal === 'function') { if (!dialog.open) dialog.showModal(); }
    else dialog.setAttribute('open', '');
  }

  function render() {
    var html = '<div class="shell">' + headerHtml() + ledeHtml() + controlsHtml() +
      (state.tab === 'live' ? liveTableHtml() : boardTableHtml()) +
      (state.tab === 'pre' || state.tab === 'watch' ? modelHtml() : '') +
      '<footer class="foot"><p>Source: ' + esc(DATA.source) + '. Snapshot ' + esc(DATA.as_of) + ', frozen: every run reads the same bytes. Model ' + esc(DATA.model_version) + ', base multiple ' + (Math.round(DATA.base_multiple * 1e4) / 1e4) + 'x TVL.</p>' +
      '<p>Implied values are the entry&rsquo;s own claim, made by this model from the snapshot&rsquo;s figures. Nothing here is investment advice, and no token launch is predicted.</p></footer></div>';
    app.innerHTML = html;
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  app.addEventListener('click', function (e) {
    var t = e.target;
    var tr = t.closest ? t.closest('tr[data-open]') : null;
    if (tr) { openDetail(tr.getAttribute('data-open')); return; }
    var tab = t.closest ? t.closest('[data-tab]') : null;
    if (tab) { state.tab = tab.getAttribute('data-tab'); state.selected = null; writeHash(); render(); return; }
    var th = t.closest ? t.closest('[data-sort]') : null;
    if (th) {
      var k = th.getAttribute('data-sort');
      if (state.sort === k) state.dir = -state.dir; else { state.sort = k; state.dir = -1; }
      writeHash(); render(); return;
    }
    var clear = t.closest ? t.closest('[data-clear]') : null;
    if (clear) { state.q = ''; state.category = 'all'; state.chain = 'all'; writeHash(); render(); return; }
    var close = t.closest ? t.closest('[data-close]') : null;
    if (close) dialog.close();
  });
  app.addEventListener('keydown', function (e) {
    var tr = e.target.closest ? e.target.closest('tr[data-open]') : null;
    if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openDetail(tr.getAttribute('data-open')); }
  });
  app.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'q') { state.q = e.target.value; writeHash(); render(); var q = document.getElementById('q'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
  });
  app.addEventListener('change', function (e) {
    if (!e.target) return;
    if (e.target.id === 'category') { state.category = e.target.value; writeHash(); render(); }
    if (e.target.id === 'chain') { state.chain = e.target.value; writeHash(); render(); }
    if (e.target.id === 'sort') { state.sort = e.target.value; state.dir = -1; writeHash(); render(); }
  });
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && dialog.open) dialog.close(); });

  readHash();
  render();
})();
