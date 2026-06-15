/* ============================================================
   BingoJuego — Vista de usuario integrada en FonAhorro
   Usa fondo_token para auth y Auth.getUser().documento como cedula de bingo
   ============================================================ */
const BingoJuego = (() => {
  'use strict';

  // ── Estado ─────────────────────────────────────────────────
  const S = {
    cards:        [],
    cardsLoaded:  false,
    calledNums:   new Set(),
    lastCalled:   null,
    socket:       null,
    activeIdx:    0,
    prevCalled:   new Set(),
    newNumbers:   new Set(),
    bingoCantado: null
  };

  const COLS   = ['B','I','N','G','O'];
  const RANGES = { B:[1,15], I:[16,30], N:[31,45], G:[46,60], O:[61,75] };

  function _token()  { return localStorage.getItem('fondo_token'); }
  function _cedula() { return String(Auth.getUser().documento || ''); }

  // ── API ───────────────────────────────────────────────────
  async function _api(path, body) {
    const res = await fetch(CONFIG.BINGO_URL + path, {
      method:  'POST',
      headers: { 'Content-Type':'application/json', Authorization:'Bearer '+_token() },
      body:    JSON.stringify(body || {})
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      throw new Error(d.message || d.error || `Error ${res.status}`);
    }
    return res.json().catch(() => ({}));
  }

  async function _loadCards() {
    const data = await _api('/api/bingo/getCartonesUsuario', { cedulaUsuario: _cedula() });
    return Array.isArray(data) ? data : (data.cartones || data.data || []);
  }

  async function _getCalled() {
    const data = await _api('/api/bingo/getNumerosCantados');
    const list = Array.isArray(data) ? data : (data.numeros || data.cantados || []);
    return list.filter(n => Number.isInteger(n) && n >= 1 && n <= 75);
  }

  async function _setSeleccionados(idCarton, numero) {
    return _api('/api/bingo/setSeleccionados', { idCarton, numero });
  }

  async function _cantarBingo(idCarton) {
    return _api('/api/bingo/cantarBingo', { idCarton });
  }

  async function _cantarBingoSilencioso() {
    return _api('/api/bingo/cantarBingoSilencioso').catch(() => ({ ganador: null }));
  }

  // ── Socket ────────────────────────────────────────────────
  function _initSocket() {
    if (S.socket) { S.socket.disconnect(); S.socket = null; }
    try {
      S.socket = io(CONFIG.BINGO_URL, {
        transports: ['websocket', 'polling'],
        auth: { token: 'Bearer ' + _token() }
      });
      S.socket.on('connect',       () => console.log('[BingoJuego] socket conectado'));
      S.socket.on('connect_error', e  => console.warn('[BingoJuego] socket error:', e.message));

      S.socket.onAny((event, data) => {
        if (event === 'bingo_ganador') {
          if (data == null) { _handleGanador({ confirmado: 0 }); _hideWinnerModal(); }
          else _handleGanador({ confirmado: 1, ...data });
          return;
        }
        if (event === 'bingo_actualizado') {
          const num = data?.numeroGenerado ?? null;
          if (num !== null) _handleNumeroCantado(Number(num));
          return;
        }
        const raw = typeof data === 'number' ? data : (data?.numeroGenerado ?? data?.numero ?? null);
        if (raw !== null) _handleNumeroCantado(Number(raw));
      });
    } catch (e) { console.warn('[BingoJuego] socket no disponible:', e.message); }
  }

  function _destroySocket() {
    if (S.socket) { S.socket.disconnect(); S.socket = null; }
  }

  // ── Lógica del juego ──────────────────────────────────────
  function _buildGrid(card) {
    return Array.from({ length: 5 }, (_, row) =>
      COLS.map(letter => {
        const number  = card.numeros[letter][row];
        const isFree  = number === 0;
        const isMarked = isFree || card.jugadas.includes(number);
        return { number, isFree, isMarked, letter, row };
      })
    );
  }

  function _letraDe(n) {
    for (const [l, r] of Object.entries(RANGES)) if (n >= r[0] && n <= r[1]) return l;
    return 'O';
  }

  // ── Renderizado ───────────────────────────────────────────
  function _sec()     { return document.getElementById('view-bingo-juego'); }
  function _el(id)    { return document.getElementById(id); }

  function _renderTabs() {
    const cont = _el('bj-card-tabs');
    if (!cont) return;
    cont.innerHTML = '';
    S.cards.forEach((card, i) => {
      const btn = document.createElement('button');
      btn.className = `bj-tab-btn${i === S.activeIdx ? ' active' : ''}`;
      btn.innerHTML = `<span class="bj-tab-num">${i+1}</span><span class="bj-tab-lbl">#${card.id}</span>`;
      btn.addEventListener('click', () => {
        S.activeIdx = i;
        _renderTabs();
        _renderCard(S.cards[i]);
        _renderBoard();
      });
      cont.appendChild(btn);
    });
  }

  function _renderCard(card) {
    const disp = _el('bj-card-display');
    if (!disp) return;
    const grid   = _buildGrid(card);
    const marked = grid.flat().filter(c => c.isMarked && !c.isFree).length;
    const pct    = Math.round((marked / 24) * 100);
    const cantado = !!S.bingoCantado;

    disp.innerHTML = `
      <div class="bj-card">
        <div class="bj-card-meta">
          <span>Cartón #${card.id} · ${marked} marcados</span>
          <div style="display:flex;gap:6px;align-items:center">
            <button class="bj-btn-download" data-carton-id="${card.id}" title="Descargar imagen">
              <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            </button>
            <button class="bj-btn-bingo${cantado ? ' cantado' : ''}" data-carton-id="${card.id}">${cantado ? 'Cantado' : '¡BINGO!'}</button>
          </div>
        </div>
        <div class="bj-card-grid">
          ${COLS.map(l => `<div class="bj-cell-header">${l}</div>`).join('')}
          ${grid.map(row => row.map(cell => {
            let cls = 'bj-cell';
            if (cell.isFree)        cls += ' free';
            else if (cell.isMarked) cls += ' marked';
            const attr = cell.isFree ? '' : ` data-number="${cell.number}"`;
            return `<div class="${cls}"${attr}>${cell.isFree ? '<img src="images/fonahorro-50.png" alt="FREE">' : cell.number}</div>`;
          }).join('')).join('')}
        </div>
        <div class="bj-card-progress">
          <span>${marked}/24 marcados</span>
          <div class="bj-progress-bar"><div class="bj-progress-fill" style="width:${pct}%"></div></div>
        </div>
      </div>`;
  }

  function _renderBoard() {
    const el = _el('bj-master-board');
    if (!el) return;
    let html = '<div class="bj-board-grid">';
    COLS.forEach(col => { html += `<div class="bj-board-header">${col}</div>`; });
    for (let row = 0; row < 15; row++) {
      COLS.forEach(col => {
        const num    = RANGES[col][0] + row;
        const called = S.calledNums.has(num);
        const isNew  = S.newNumbers.has(num);
        html += `<div class="bj-board-cell${called ? ' called' : ''}${isNew ? ' new-call' : ''}">${num}</div>`;
      });
    }
    html += '</div>';
    el.innerHTML = html;
  }

  function _updateStats() {
    const elLast  = _el('bj-stat-last');
    const elCount = _el('bj-stat-count');
    if (elLast)  elLast.textContent  = S.lastCalled !== null ? S.lastCalled : '–';
    if (elCount) elCount.textContent = `${S.calledNums.size} / 75`;
  }

  function _updateBingoButtons() {
    const cantado = !!S.bingoCantado;
    document.querySelectorAll('.bj-btn-bingo').forEach(btn => {
      btn.textContent = cantado ? 'Cantado' : '¡BINGO!';
      btn.disabled    = false;
      btn.classList.toggle('cantado', cantado);
    });
  }

  // ── Modal ganador ─────────────────────────────────────────
  function _showWinnerModal(carton) {
    const grid = carton.numeros ? _buildGrid(carton) : null;
    const gridHtml = grid ? `
      <div class="bj-winner-grid">
        ${COLS.map(l => `<div class="bj-cell-header">${l}</div>`).join('')}
        ${grid.map(row => row.map(cell => {
          let cls = 'bj-cell';
          if (cell.isFree)       cls += ' free';
          else if (cell.isMarked) cls += ' marked';
          return `<div class="${cls}">${cell.isFree ? '<img src="images/fonahorro-50.png" alt="FREE" style="height:14px">' : cell.number}</div>`;
        }).join('')).join('')}
      </div>` : '';

    _el('bj-winner-name').textContent = carton.usuario || carton.nombre || 'Desconocido';
    _el('bj-winner-id').textContent   = `Cartón #${carton.id ?? carton.idCarton ?? '?'}`;
    _el('bj-winner-body').innerHTML   = gridHtml;
    _el('bj-winner-modal').classList.remove('hidden');
  }

  function _hideWinnerModal() {
    const m = _el('bj-winner-modal');
    if (m) m.classList.add('hidden');
  }

  // ── Ruleta / animación número cantado ─────────────────────
  let _rafId = null, _animTimer = null, _rCtx = null, _onClose = null;

  function _initCanvas() {
    const canvas = _el('bj-roulette-canvas');
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const SZ  = 220;
    canvas.width = SZ * dpr; canvas.height = SZ * dpr;
    canvas.style.width = SZ + 'px'; canvas.style.height = SZ + 'px';
    _rCtx = canvas.getContext('2d');
    _rCtx.scale(dpr, dpr);
  }

  function _drawWheel(letter, angleDeg) {
    const ctx = _rCtx, SZ = 220, cx = 110, cy = 110;
    const R = 104, innerR = 48, N = 15, segDeg = 360/N;
    const toRad = d => d * Math.PI / 180;
    const range = RANGES[letter];
    ctx.clearRect(0,0,SZ,SZ);
    ctx.beginPath(); ctx.arc(cx,cy,R+5,0,2*Math.PI); ctx.fillStyle='#F5A623'; ctx.fill();
    for (let i = 0; i < N; i++) {
      const a1 = toRad(-90+angleDeg+i*segDeg), a2 = toRad(-90+angleDeg+(i+1)*segDeg), mid = (a1+a2)/2;
      ctx.beginPath(); ctx.moveTo(cx,cy); ctx.arc(cx,cy,R,a1,a2); ctx.closePath();
      ctx.fillStyle = i%2===0 ? '#1B2D6B' : '#F9C74F'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(cx,cy); ctx.lineTo(cx+R*Math.cos(a1),cy+R*Math.sin(a1));
      ctx.strokeStyle='rgba(255,255,255,0.35)'; ctx.lineWidth=1.5; ctx.stroke();
      const tr = (R+innerR)/2+2;
      ctx.save(); ctx.translate(cx+tr*Math.cos(mid),cy+tr*Math.sin(mid)); ctx.rotate(mid+Math.PI/2);
      ctx.fillStyle = i%2===0 ? '#F5A623' : '#0F1A45';
      ctx.font='bold 13px system-ui,sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle';
      ctx.fillText(range[0]+i,0,0); ctx.restore();
    }
    const g = ctx.createRadialGradient(cx,cy,innerR-4,cx,cy,innerR+8);
    g.addColorStop(0,'rgba(0,0,0,0.35)'); g.addColorStop(1,'rgba(0,0,0,0)');
    ctx.beginPath(); ctx.arc(cx,cy,innerR+8,0,2*Math.PI); ctx.fillStyle=g; ctx.fill();
  }

  function _closeCalledModal() {
    if (_rafId)     { cancelAnimationFrame(_rafId); _rafId = null; }
    if (_animTimer) { clearTimeout(_animTimer); _animTimer = null; }
    const m = _el('bj-called-modal');
    if (m) m.classList.add('hidden');
    if (_onClose) { const cb = _onClose; _onClose = null; cb(); }
  }

  function _showCalledAnimation(num) {
    _closeCalledModal();
    const letter = _letraDe(num);
    const range  = RANGES[letter];
    const idx    = num - range[0];
    const modal  = _el('bj-called-modal');
    if (!modal) return;
    if (!_rCtx) _initCanvas();
    _el('bj-roulette-letter').textContent = letter;
    const numEl = _el('bj-roulette-number');
    numEl.textContent = '?'; numEl.classList.remove('final');
    modal.classList.remove('hidden');
    const segMid = idx * 24 + 12;
    const targetAngle = (360 - segMid + 360) % 360;
    const totalRot = 5*360 + targetAngle;
    const DURATION = 3500, start = performance.now();
    let settled = false, lastNumTs = 0;
    const easeOut = t => 1 - Math.pow(1-t,3);
    function frame(now) {
      const t = Math.min((now-start)/DURATION,1);
      _drawWheel(letter, totalRot * easeOut(t));
      const interval = 65 + t*380;
      if (!settled && now-lastNumTs > interval) {
        lastNumTs = now;
        if (t >= 0.88) { settled = true; numEl.classList.add('final'); numEl.textContent = num; }
        else numEl.textContent = Math.floor(Math.random()*(range[1]-range[0]+1))+range[0];
      }
      if (t < 1) { _rafId = requestAnimationFrame(frame); }
      else {
        _drawWheel(letter, totalRot);
        if (!settled) { numEl.classList.add('final'); numEl.textContent = num; }
        _animTimer = setTimeout(_closeCalledModal, 3000);
      }
    }
    _rafId = requestAnimationFrame(frame);
  }

  // ── Handlers ──────────────────────────────────────────────
  function _handleNumeroCantado(num) {
    if (!Number.isInteger(num) || num < 1 || num > 75) return;
    if (S.calledNums.has(num)) return;
    S.calledNums.add(num);
    S.lastCalled = num;
    S.newNumbers = new Set([num]);
    _showCalledAnimation(num);
    _onClose = () => {
      _renderBoard();
      _updateStats();
      setTimeout(() => { S.newNumbers = new Set(); }, 700);
    };
  }

  function _handleGanador(data) {
    if (!data) return;
    const confirmado = data.confirmado == 1;
    const src = data.carton ?? data;
    if (confirmado) {
      S.bingoCantado = {
        id:      src.id ?? src.idCarton ?? '?',
        numeros: src.numeros ?? null,
        jugadas: Array.isArray(src.jugadas) ? src.jugadas : [],
        usuario: src.usuario ?? src.nombre ?? 'Desconocido'
      };
      _updateBingoButtons();
      _showWinnerModal(S.bingoCantado);
    } else {
      S.bingoCantado = null;
      _updateBingoButtons();
    }
  }

  async function _handleCellClick(card, number) {
    const idx = card.jugadas.indexOf(number);
    if (idx === -1) card.jugadas.push(number);
    else            card.jugadas.splice(idx, 1);
    _renderCard(card);
    try { await _setSeleccionados(card.id, number); }
    catch (e) { console.error('Error al guardar selección:', e); }
  }

  // ── Descarga imagen cartón ────────────────────────────────
  function _downloadCard(card) {
    const CELL=68,W=CELL*5,TITLE=56,HDR=64,FOOT=38,H=TITLE+HDR+CELL*5+FOOT,DPR=2;
    const canvas=document.createElement('canvas');
    canvas.width=W*DPR; canvas.height=H*DPR;
    const ctx=canvas.getContext('2d'); ctx.scale(DPR,DPR);
    function draw(logo) {
      ctx.fillStyle='#fff'; ctx.fillRect(0,0,W,H);
      ctx.fillStyle='#1B2D6B'; ctx.fillRect(0,0,W,TITLE);
      if (logo) { const lh=36,lw=logo.naturalWidth*(lh/logo.naturalHeight); ctx.drawImage(logo,(W-lw)/2,(TITLE-lh)/2,lw,lh); }
      else { ctx.fillStyle='#F5A623'; ctx.font='bold 20px Arial'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText('FONAHORRO',W/2,TITLE/2); }
      COLS.forEach((l,i)=>{ ctx.fillStyle='#1B2D6B'; ctx.fillRect(i*CELL,TITLE,CELL,HDR); ctx.fillStyle='#F5A623'; ctx.font=`bold ${Math.floor(HDR*.56)}px Arial`; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText(l,i*CELL+CELL/2,TITLE+HDR/2); });
      const grid=_buildGrid(card), GY=TITLE+HDR;
      grid.forEach((row,ri)=>row.forEach((cell,ci)=>{
        const x=ci*CELL,y=GY+ri*CELL;
        ctx.fillStyle=cell.isFree?'#0F1A45':(cell.isMarked?'#22a657':'#fff'); ctx.fillRect(x,y,CELL,CELL);
        ctx.strokeStyle='#EEF1F8'; ctx.lineWidth=1; ctx.strokeRect(x+.5,y+.5,CELL-1,CELL-1);
        if (cell.isFree){ctx.fillStyle='#F5A623';ctx.font='bold 11px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('FREE',x+CELL/2,y+CELL/2);}
        else {ctx.fillStyle=cell.isMarked?'#fff':'#1B2D6B';ctx.font=`bold ${Math.floor(CELL*.38)}px Arial`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(cell.number,x+CELL/2,y+CELL/2);}
      }));
      const FY=GY+CELL*5,marked=grid.flat().filter(c=>c.isMarked&&!c.isFree).length;
      ctx.fillStyle='#EEF1F8';ctx.fillRect(0,FY,W,FOOT);
      ctx.fillStyle='#1B2D6B';ctx.font='bold 12px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText(`Cartón #${card.id}  ·  ${marked} de 24 marcados`,W/2,FY+FOOT/2);
      canvas.toBlob(blob=>{const url=URL.createObjectURL(blob),a=document.createElement('a');a.download=`carton-${card.id}.png`;a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);},'image/png');
    }
    const img=new Image(); img.onload=()=>draw(img); img.onerror=()=>draw(null); img.src='images/fonahorro-300.png';
  }

  // ── Ciclo de actualización ────────────────────────────────
  function _setSyncing(on) {
    const dot = _el('bj-pulse-dot'), lbl = _el('bj-sync-label');
    if (dot) dot.className = 'bj-pulse-dot' + (on ? ' syncing' : '');
    if (lbl) lbl.textContent = on ? 'Actualizando…' : 'En vivo';
  }

  function _showStatus(msg) {
    const el = _el('bj-card-display');
    if (el) el.innerHTML = `<div class="bj-loading-state"><div class="bj-spinner"></div><p>${msg}</p></div>`;
  }

  async function _update() {
    _setSyncing(true);
    try {
      if (!S.cardsLoaded) {
        const rawCards = await _loadCards();
        S.cards       = rawCards;
        S.cardsLoaded = true;
        const nums = await _getCalled();
        for (const n of nums) S.calledNums.add(n);
        if (nums.length) S.lastCalled = nums[nums.length-1];
        _initSocket();
      } else {
        const nums = await _getCalled();
        for (const n of nums) S.calledNums.add(n);
        if (nums.length) S.lastCalled = nums[nums.length-1];
      }
      const newNums = new Set();
      for (const n of S.calledNums) if (!S.prevCalled.has(n)) newNums.add(n);
      S.newNumbers = newNums;
      _renderTabs();
      if (S.cards[S.activeIdx]) _renderCard(S.cards[S.activeIdx]);
      else _el('bj-card-display').innerHTML = '<p style="padding:1rem;color:var(--gray-400);font-size:.9rem">No tienes cartones asignados para este bingo. Contacta al administrador.</p>';
      _renderBoard();
      _updateStats();
      S.prevCalled = new Set(S.calledNums);
    } catch (e) {
      const el = _el('bj-card-display');
      if (el) el.innerHTML = `<p style="padding:1rem;color:var(--red);font-size:.85rem">${e.message}</p>`;
    } finally { _setSyncing(false); }
  }

  // ── HTML del layout ───────────────────────────────────────
  function _renderLayout(sec) {
    sec.innerHTML = `
      <div class="bj-header">
        <div style="display:flex;align-items:center;gap:10px">
          <span class="bj-brand">🎱 BINGO</span>
        </div>
        <div style="display:flex;align-items:center;gap:10px">
          <div class="bj-refresh-indicator">
            <div class="bj-pulse-dot" id="bj-pulse-dot"></div>
            <span id="bj-sync-label">En vivo</span>
          </div>
          <button id="bj-btn-refresh" class="btn-secondary" style="font-size:.8rem;padding:5px 12px">↻ Actualizar</button>
        </div>
      </div>

      <div class="bj-layout">

        <!-- Panel izquierdo: cartones -->
        <aside class="bj-cards-panel">
          <div class="bj-card-tabs" id="bj-card-tabs"></div>
          <div class="bj-card-display" id="bj-card-display">
            <div class="bj-loading-state"><div class="bj-spinner"></div><p>Cargando cartones…</p></div>
          </div>
        </aside>

        <!-- Panel derecho: tablero -->
        <section class="bj-board-panel">
          <div class="bj-board-stats">
            <div class="bj-stat-box">
              <div class="bj-stat-label">Último número cantado</div>
              <div class="bj-stat-value accent" id="bj-stat-last">–</div>
            </div>
            <div class="bj-stat-box">
              <div class="bj-stat-label">Números cantados</div>
              <div class="bj-stat-value" id="bj-stat-count">0 / 75</div>
            </div>
          </div>
          <div class="bj-board-scroll">
            <div class="bj-master-board-wrap">
              <div id="bj-master-board"></div>
            </div>
          </div>
        </section>
      </div>

      <!-- Modal: número cantado (ruleta) -->
      <div id="bj-called-modal" class="bj-modal-overlay hidden">
        <div class="bj-called-box">
          <div class="bj-called-title">Número Cantado</div>
          <div class="bj-roulette-scene">
            <div class="bj-roulette-pointer">▼</div>
            <div class="bj-roulette-track">
              <canvas id="bj-roulette-canvas"></canvas>
              <div class="bj-roulette-center">
                <div class="bj-roulette-letter" id="bj-roulette-letter">B</div>
                <div class="bj-roulette-number" id="bj-roulette-number">?</div>
              </div>
            </div>
          </div>
          <div class="bj-called-hint">Toca para continuar</div>
        </div>
      </div>

      <!-- Modal: ganador -->
      <div id="bj-winner-modal" class="bj-modal-overlay hidden" style="align-items:flex-start;padding:80px 24px;background:rgba(10,18,55,.45)">
        <div class="bj-modal-box bj-winner-box">
          <div class="bj-modal-emoji">🏆</div>
          <h2 class="bj-modal-title" style="font-size:2rem;letter-spacing:8px">¡BINGO!</h2>
          <div class="bj-winner-meta">
            <span style="font-size:.72rem;color:var(--gray-400);text-transform:uppercase;letter-spacing:1px">Cantado por</span>
            <strong id="bj-winner-name" style="font-size:1.1rem;font-weight:800"></strong>
            <span id="bj-winner-id" style="font-size:.78rem;color:var(--gray-400);font-weight:600"></span>
          </div>
          <div id="bj-winner-body" style="width:100%;margin-bottom:18px"></div>
          <button id="bj-btn-winner-close" class="btn-primary" style="min-width:130px">Cerrar</button>
        </div>
      </div>

      <!-- Modal: propio bingo -->
      <div id="bj-bingo-modal" class="bj-modal-overlay hidden">
        <div class="bj-modal-box">
          <div class="bj-modal-emoji">🎉</div>
          <h2 class="bj-modal-title">¡BINGO!</h2>
          <p id="bj-bingo-modal-info" style="color:var(--gray-600);margin-bottom:24px">¡Cartón completado!</p>
          <button id="bj-btn-bingo-close" class="btn-primary" style="min-width:150px;padding:12px 28px">¡Celebrar!</button>
        </div>
      </div>`;
  }

  // ── Eventos ───────────────────────────────────────────────
  function _bindEvents(sec) {
    _el('bj-btn-refresh').addEventListener('click', _update);
    _el('bj-called-modal').addEventListener('click', _closeCalledModal);
    _el('bj-btn-winner-close').addEventListener('click', _hideWinnerModal);
    _el('bj-winner-modal').addEventListener('click', e => { if (e.target === _el('bj-winner-modal')) _hideWinnerModal(); });
    _el('bj-btn-bingo-close').addEventListener('click', () => _el('bj-bingo-modal').classList.add('hidden'));

    // Download cartón
    _el('bj-card-display').addEventListener('click', e => {
      const btn = e.target.closest('.bj-btn-download');
      if (!btn) return;
      const card = S.cards.find(c => c.id === parseInt(btn.dataset.cartonId,10));
      if (card) _downloadCard(card);
    });

    // Cantar bingo
    _el('bj-card-display').addEventListener('click', async e => {
      const btn = e.target.closest('.bj-btn-bingo');
      if (!btn || btn.disabled) return;
      if (S.bingoCantado) { _showWinnerModal(S.bingoCantado); return; }
      const idCarton = parseInt(btn.dataset.cartonId,10);
      btn.disabled = true; btn.textContent = '…';
      try {
        await _cantarBingo(idCarton);
        btn.textContent = '✓ Enviado';
        setTimeout(() => { btn.textContent = '¡BINGO!'; btn.disabled = false; }, 2500);
      } catch { btn.textContent = '¡BINGO!'; btn.disabled = false; }
    });

    // Marcar / desmarcar celda
    let _busy = false;
    _el('bj-card-display').addEventListener('click', async e => {
      if (_busy) return;
      const cell = e.target.closest('[data-number]');
      if (!cell) return;
      const number = parseInt(cell.dataset.number,10);
      const card   = S.cards[S.activeIdx];
      if (!card) return;
      _busy = true;
      try { await _handleCellClick(card, number); }
      finally { _busy = false; }
    });
  }

  // ── Entry point ───────────────────────────────────────────
  async function cargar() {
    const sec = document.getElementById('view-bingo-juego');
    if (!sec) return;

    // Reset estado al recargar la sección
    S.cards = []; S.cardsLoaded = false;
    S.calledNums = new Set(); S.lastCalled = null;
    S.activeIdx = 0; S.prevCalled = new Set();
    S.newNumbers = new Set(); S.bingoCantado = null;
    _destroySocket();
    _closeCalledModal();

    _renderLayout(sec);
    _bindEvents(sec);
    await _update();

    const silencioso = await _cantarBingoSilencioso();
    if (silencioso?.ganador != null) _handleGanador({ confirmado: 1, ...silencioso.ganador });
  }

  function destruir() { _destroySocket(); _closeCalledModal(); }

  return { cargar, destruir };
})();
