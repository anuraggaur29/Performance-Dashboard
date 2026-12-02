/**
 * Coding Ninjas | Team Performance & Conversion Analytics Hub
 * Supports Monthly (per-month), Quarterly (Q1-Q4), Half-Yearly (H1-H2), Yearly,
 * and Team & Target Planning with persistent localStorage state.
 */

const STORAGE_KEY = 'cn_performance_hub_v2';

const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
];

const MONTH_SHORT = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

// Base roster matching the December BDE dashboard
const DEFAULT_ROSTER = [
    { name: 'PRIYANSHI', target: 8 },
    { name: 'BHAVNA', target: 6 },
    { name: 'ATHARVA', target: 6 },
    { name: 'HARSH', target: 7 }
];

// Official dataset imported from the user's Google Sheet CSV (Sep, Oct, Nov, Dec 2026)
const OFFICIAL_2026_MONTHS = {
    8: [ // September
        { id: 1, name: 'PRIYANSHI', dp: 7, rfd: 2, refund: 5, target: 6 },
        { id: 2, name: 'RAVI',      dp: 9, rfd: 8, refund: 1, target: 8 },
        { id: 3, name: 'HARSH',     dp: 0, rfd: 0, refund: 0, target: 0 },
        { id: 4, name: 'SAUMYA',    dp: 1, rfd: 1, refund: 0, target: 0 }
    ],
    9: [ // October
        { id: 1, name: 'PRIYANSHI', dp: 0, rfd: 0, refund: 0, target: 7 },
        { id: 2, name: 'SAUMYA',    dp: 6, rfd: 4, refund: 2, target: 4 },
        { id: 3, name: 'HARSH',     dp: 2, rfd: 2, refund: 0, target: 4 },
        { id: 4, name: 'BHAVNA',    dp: 2, rfd: 1, refund: 1, target: 4 },
        { id: 5, name: 'ATHARVA',   dp: 7, rfd: 5, refund: 2, target: 3 }
    ],
    10: [ // November
        { id: 1, name: 'PRIYANSHI', dp: 4, rfd: 2, refund: 2, target: 7 },
        { id: 2, name: 'SAUMYA',    dp: 2, rfd: 0, refund: 2, target: 6 },
        { id: 3, name: 'BHAVNA',    dp: 3, rfd: 3, refund: 0, target: 5 },
        { id: 4, name: 'ATHARVA',   dp: 3, rfd: 3, refund: 0, target: 5 },
        { id: 5, name: 'HARSH',     dp: 3, rfd: 2, refund: 1, target: 6 }
    ],
    11: [ // December
        { id: 1, name: 'PRIYANSHI', dp: 0, rfd: 0, refund: 0, target: 8 },
        { id: 2, name: 'BHAVNA',    dp: 0, rfd: 0, refund: 0, target: 6 },
        { id: 3, name: 'ATHARVA',   dp: 0, rfd: 0, refund: 0, target: 6 },
        { id: 4, name: 'HARSH',     dp: 0, rfd: 0, refund: 0, target: 7 }
    ]
};

function createOfficial2026Data() {
    const months = {};
    for (let m = 0; m < 12; m++) {
        if (OFFICIAL_2026_MONTHS[m]) {
            months[m] = OFFICIAL_2026_MONTHS[m].map(row => ({ ...row }));
        } else {
            // Jan-Aug start blank (0 actuals, 0 target) so Q3/Q4/H2/Yearly reflect only recorded months
            months[m] = DEFAULT_ROSTER.map((rep, idx) => ({
                id: idx + 1,
                name: rep.name,
                dp: 0,
                rfd: 0,
                refund: 0,
                target: 0
            }));
        }
    }
    return months;
}

function createEmptyYearData(roster = DEFAULT_ROSTER) {
    const months = {};
    for (let m = 0; m < 12; m++) {
        months[m] = roster.map((rep, idx) => ({
            id: idx + 1,
            name: rep.name,
            dp: 0,
            rfd: 0,
            refund: 0,
            target: Number(rep.target) || 6
        }));
    }
    return months;
}

const SESSION_EDITOR_KEY = 'cn_editor_unlocked_v2';
const DEFAULT_PASSCODE_HASH = '763b489206c90213f407750e7db5d37454dd2831e36c196a7fd82ea1d4f4f43d';

// Application State
let state = {
    year: '2026',
    cycle: 'calendar', // 'calendar' | 'fiscal'
    activeView: 'overview',
    selectedMonth: 11, // Default to December (11)
    selectedQuarter: 'ALL', // 'ALL' | 'Q1' | 'Q2' | 'Q3' | 'Q4'
    selectedHalf: 'ALL',    // 'ALL' | 'H1' | 'H2'
    searchQuery: '',
    sortConfig: { key: null, direction: 'asc' },
    isEditor: false,
    hasUnpublishedChanges: false,
    passcodeHash: DEFAULT_PASSCODE_HASH,
    publishedSnapshot: null,
    yearsData: {
        '2025': createEmptyYearData(),
        '2026': createOfficial2026Data(),
        '2027': createEmptyYearData()
    }
};

let chartInstances = {};
let pendingConfirmAction = null;

// ============================================================================
// Supabase Real-Time Storage & Auto-Save
// ============================================================================

const CLIENT_INSTANCE_ID = `client_${Math.random().toString(36).slice(2, 10)}_${Date.now()}`;
let supabaseClient = null;
let supabaseChannel = null;
let supabaseSaveTimer = null;
let supabaseSyncStatus = 'local'; // 'local' | 'connecting' | 'synced' | 'saving' | 'error'

function getSupabaseConfig() {
    const cfg = window.SUPABASE_CONFIG;
    if (!cfg || !cfg.url || !cfg.anonKey) return null;
    if (cfg.url.includes('YOUR_SUPABASE_URL') || cfg.anonKey.includes('YOUR_SUPABASE_ANON_KEY')) {
        return null;
    }
    return {
        url: cfg.url.trim(),
        anonKey: cfg.anonKey.trim(),
        table: cfg.table || 'dashboard_state',
        rowId: cfg.rowId || 'main'
    };
}

function initSupabaseClient() {
    const cfg = getSupabaseConfig();
    if (!cfg || !window.supabase || typeof window.supabase.createClient !== 'function') {
        updateSyncStatusBadge('local');
        return null;
    }
    if (!supabaseClient) {
        supabaseClient = window.supabase.createClient(cfg.url, cfg.anonKey);
    }
    return supabaseClient;
}

function updateSyncStatusBadge(status, detail = '') {
    supabaseSyncStatus = status;
    const badge = document.getElementById('syncStatusBadge');
    if (!badge) return;

    const styles = {
        local: {
            cls: 'hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-full bg-slate-100 text-slate-500 border border-slate-200',
            html: '<i class="fa-solid fa-database text-[10px]"></i><span>Local</span>',
            title: 'Supabase not configured — using data.json & localStorage'
        },
        connecting: {
            cls: 'hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-full bg-slate-100 text-slate-600 border border-slate-200',
            html: '<i class="fa-solid fa-spinner fa-spin text-[10px]"></i><span>Connecting...</span>',
            title: 'Connecting to Supabase Realtime'
        },
        saving: {
            cls: 'hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-full bg-amber-50 text-amber-700 border border-amber-200',
            html: '<i class="fa-solid fa-cloud-arrow-up fa-fade text-[10px]"></i><span>Saving...</span>',
            title: 'Auto-saving changes to Supabase'
        },
        synced: {
            cls: 'hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200',
            html: '<span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span><span>Live Sync</span>',
            title: 'Connected to Supabase Realtime — changes auto-save'
        },
        error: {
            cls: 'hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-full bg-rose-50 text-rose-700 border border-rose-200',
            html: '<i class="fa-solid fa-triangle-exclamation text-[10px]"></i><span>Sync Error</span>',
            title: detail || 'Failed to sync with Supabase'
        }
    };

    const s = styles[status] || styles.local;
    badge.className = s.cls;
    badge.innerHTML = s.html;
    badge.title = detail ? `${s.title}: ${detail}` : s.title;
}

async function saveToSupabase(showSuccessToast = false) {
    const cfg = getSupabaseConfig();
    if (!supabaseClient || !cfg) return false;

    if (supabaseSaveTimer) {
        clearTimeout(supabaseSaveTimer);
        supabaseSaveTimer = null;
    }

    updateSyncStatusBadge('saving');
    const payload = buildPublishPayload();

    try {
        const { error } = await supabaseClient
            .from(cfg.table)
            .upsert({
                id: cfg.rowId,
                version: payload.version,
                cycle: payload.cycle,
                passcode_hash: payload.passcodeHash,
                years_data: payload.yearsData,
                updated_at: new Date().toISOString(),
                updated_by: CLIENT_INSTANCE_ID
            }, { onConflict: 'id' });

        if (error) throw error;

        state.publishedSnapshot = JSON.parse(JSON.stringify(payload));
        state.hasUnpublishedChanges = false;
        saveLocalDraftOnly();
        updateSyncStatusBadge('synced');
        renderAccessHeader();
        if (showSuccessToast) {
            showToast('Saved to Supabase — all viewers updated in real time.');
        }
        return true;
    } catch (err) {
        console.error('Supabase save failed:', err);
        updateSyncStatusBadge('error', err.message || 'Save failed');
        showToast('Failed to save to Supabase. Changes kept locally.', 'error');
        return false;
    }
}

function scheduleSupabaseSave() {
    if (!supabaseClient || !state.isEditor) return;
    if (supabaseSaveTimer) clearTimeout(supabaseSaveTimer);
    updateSyncStatusBadge('saving');
    supabaseSaveTimer = setTimeout(() => {
        saveToSupabase(false);
    }, 450);
}

function subscribeToSupabaseRealtime() {
    const cfg = getSupabaseConfig();
    if (!supabaseClient || !cfg) return;

    if (supabaseChannel) {
        supabaseClient.removeChannel(supabaseChannel);
        supabaseChannel = null;
    }

    updateSyncStatusBadge('connecting');
    supabaseChannel = supabaseClient
        .channel(`dashboard_state_${cfg.rowId}`)
        .on(
            'postgres_changes',
            {
                event: '*',
                schema: 'public',
                table: cfg.table,
                filter: `id=eq.${cfg.rowId}`
            },
            (payload) => {
                const row = payload.new;
                if (!row || !row.years_data) return;
                if (row.updated_by === CLIENT_INSTANCE_ID) return;

                const remoteSnapshot = {
                    version: row.version || 2,
                    cycle: row.cycle || 'calendar',
                    passcodeHash: row.passcode_hash || DEFAULT_PASSCODE_HASH,
                    yearsData: row.years_data
                };

                state.publishedSnapshot = JSON.parse(JSON.stringify(remoteSnapshot));
                state.yearsData = JSON.parse(JSON.stringify(remoteSnapshot.yearsData));
                if (remoteSnapshot.cycle) state.cycle = remoteSnapshot.cycle;
                if (remoteSnapshot.passcodeHash) state.passcodeHash = remoteSnapshot.passcodeHash;
                state.hasUnpublishedChanges = false;

                ensureYearExists(state.year);
                saveLocalDraftOnly();
                renderApp();
                showToast('Live update received from Supabase.');
            }
        )
        .subscribe((status) => {
            if (status === 'SUBSCRIBED') {
                updateSyncStatusBadge('synced');
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                updateSyncStatusBadge('error', status);
            }
        });
}

// ============================================================================
// Persistence, Publishing & Access Control
// ============================================================================

async function sha256Hex(message) {
    if (window.crypto && window.crypto.subtle) {
        const msgBuffer = new TextEncoder().encode(message);
        const hashBuffer = await window.crypto.subtle.digest('SHA-256', msgBuffer);
        return Array.from(new Uint8Array(hashBuffer))
            .map(b => b.toString(16).padStart(2, '0'))
            .join('');
    }
    // Fallback pure-JS SHA-256 for non-secure contexts
    const K = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    const rotr = (n, x) => (x >>> n) | (x << (32 - n));
    const bytes = Array.from(new TextEncoder().encode(message));
    const bitLen = bytes.length * 8;
    bytes.push(0x80);
    while ((bytes.length % 64) !== 56) bytes.push(0);
    for (let i = 7; i >= 0; i--) bytes.push((bitLen / Math.pow(2, i * 8)) & 0xff);
    const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    for (let offset = 0; offset < bytes.length; offset += 64) {
        const w = new Array(64);
        for (let i = 0; i < 16; i++) {
            w[i] = (bytes[offset + i * 4] << 24) | (bytes[offset + i * 4 + 1] << 16) | (bytes[offset + i * 4 + 2] << 8) | bytes[offset + i * 4 + 3];
        }
        for (let i = 16; i < 64; i++) {
            const s0 = rotr(7, w[i - 15]) ^ rotr(18, w[i - 15]) ^ (w[i - 15] >>> 3);
            const s1 = rotr(17, w[i - 2]) ^ rotr(19, w[i - 2]) ^ (w[i - 2] >>> 10);
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
        }
        let [a, b, c, d, e, f, g, h] = H;
        for (let i = 0; i < 64; i++) {
            const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
            const ch = (e & f) ^ (~e & g);
            const temp1 = (h + S1 + ch + K[i] + w[i]) | 0;
            const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
            const maj = (a & b) ^ (a & c) ^ (b & c);
            const temp2 = (S0 + maj) | 0;
            h = g; g = f; f = e; e = (d + temp1) | 0; d = c; c = b; b = a; a = (temp1 + temp2) | 0;
        }
        H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
        H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    return H.map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
}

function requireEditor() {
    if (!state.isEditor) {
        showToast('Viewer mode is read-only. Unlock Editor Access to make changes.', 'error');
        return false;
    }
    return true;
}

async function loadInitialData() {
    const cfg = getSupabaseConfig();
    const client = initSupabaseClient();
    let published = null;
    let loadedFromSupabase = false;

    if (client && cfg) {
        updateSyncStatusBadge('connecting');
        try {
            const { data, error } = await client
                .from(cfg.table)
                .select('version, cycle, passcode_hash, years_data')
                .eq('id', cfg.rowId)
                .maybeSingle();

            if (error) {
                console.warn('Supabase load error, falling back to data.json:', error);
            } else if (data && data.years_data) {
                published = {
                    version: data.version || 2,
                    cycle: data.cycle || 'calendar',
                    passcodeHash: data.passcode_hash || DEFAULT_PASSCODE_HASH,
                    yearsData: data.years_data
                };
                loadedFromSupabase = true;
            }
        } catch (err) {
            console.warn('Supabase unreachable, falling back to data.json:', err);
        }
    }

    if (!published) {
        try {
            const res = await fetch(`./data.json?t=${Date.now()}`, { cache: 'no-store' });
            if (res.ok) {
                published = await res.json();
            }
        } catch (err) {
            console.warn('Using embedded fallback dataset (data.json unreachable):', err);
        }
    }

    if (published && published.yearsData) {
        state.publishedSnapshot = JSON.parse(JSON.stringify(published));
        state.yearsData = JSON.parse(JSON.stringify(published.yearsData));
        if (published.cycle) state.cycle = published.cycle;
        if (published.passcodeHash) state.passcodeHash = published.passcodeHash;
    } else {
        state.publishedSnapshot = {
            version: 2,
            cycle: state.cycle,
            passcodeHash: state.passcodeHash,
            yearsData: JSON.parse(JSON.stringify(state.yearsData))
        };
    }

    try {
        state.isEditor = sessionStorage.getItem(SESSION_EDITOR_KEY) === '1';
    } catch (e) {
        state.isEditor = false;
    }

    if (state.isEditor) {
        try {
            const rawDraft = localStorage.getItem(STORAGE_KEY);
            if (rawDraft) {
                const parsed = JSON.parse(rawDraft);
                if (!loadedFromSupabase || parsed.hasUnpublishedChanges) {
                    if (parsed.yearsData) state.yearsData = parsed.yearsData;
                    if (parsed.cycle) state.cycle = parsed.cycle;
                    if (parsed.passcodeHash) state.passcodeHash = parsed.passcodeHash;
                    state.hasUnpublishedChanges = Boolean(parsed.hasUnpublishedChanges);
                }
            }
        } catch (err) {
            console.warn('Failed to load editor draft:', err);
        }
    }

    ensureYearExists(state.year);

    // Seed Supabase on first run if the table is empty
    if (client && cfg && !loadedFromSupabase) {
        await saveToSupabase(false);
    }
}

function saveLocalDraftOnly() {
    if (!state.isEditor) return;
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
            cycle: state.cycle,
            passcodeHash: state.passcodeHash,
            hasUnpublishedChanges: state.hasUnpublishedChanges,
            yearsData: state.yearsData
        }));
    } catch (err) {
        console.warn('Failed to save editor draft:', err);
    }
}

function saveState(markDirty = false) {
    if (markDirty) state.hasUnpublishedChanges = true;
    if (!state.isEditor) return;
    saveLocalDraftOnly();
    if (markDirty && supabaseClient) {
        scheduleSupabaseSave();
    }
}

function handleAccessToggle() {
    if (state.isEditor) {
        if (state.hasUnpublishedChanges) {
            openConfirmModal(
                'Lock Back to Viewer Mode?',
                'You have unpublished edits. Publish first if you want viewers to see them, or lock now to preview the published read-only view.',
                () => lockToViewer()
            );
        } else {
            lockToViewer();
        }
    } else {
        openUnlockModal();
    }
}

function lockToViewer() {
    state.isEditor = false;
    try {
        sessionStorage.removeItem(SESSION_EDITOR_KEY);
    } catch (e) {}

    if (state.publishedSnapshot && state.publishedSnapshot.yearsData) {
        state.yearsData = JSON.parse(JSON.stringify(state.publishedSnapshot.yearsData));
        if (state.publishedSnapshot.cycle) state.cycle = state.publishedSnapshot.cycle;
        if (state.publishedSnapshot.passcodeHash) state.passcodeHash = state.publishedSnapshot.passcodeHash;
    }
    renderApp();
    showToast('Switched to Read-Only Viewer Mode.');
}

function openUnlockModal() {
    document.getElementById('unlockError').classList.add('hidden');
    document.getElementById('editorPasscodeInput').value = '';
    document.getElementById('unlockModal').classList.remove('hidden');
    document.getElementById('editorPasscodeInput').focus();
}

function closeUnlockModal() {
    document.getElementById('unlockModal').classList.add('hidden');
    document.getElementById('unlockForm').reset();
}

async function handleUnlockSubmit(event) {
    event.preventDefault();
    const raw = document.getElementById('editorPasscodeInput').value;
    const hash = await sha256Hex(raw);
    if (hash === state.passcodeHash) {
        state.isEditor = true;
        try {
            sessionStorage.setItem(SESSION_EDITOR_KEY, '1');
            const rawDraft = localStorage.getItem(STORAGE_KEY);
            if (rawDraft) {
                const parsed = JSON.parse(rawDraft);
                if (parsed.yearsData && parsed.hasUnpublishedChanges) {
                    state.yearsData = parsed.yearsData;
                    state.hasUnpublishedChanges = true;
                }
            }
        } catch (e) {}
        closeUnlockModal();
        renderApp();
        showToast('Editor Access unlocked.');
    } else {
        document.getElementById('unlockError').classList.remove('hidden');
        document.getElementById('editorPasscodeInput').select();
    }
}

function buildPublishPayload() {
    return {
        version: 2,
        cycle: state.cycle,
        passcodeHash: state.passcodeHash,
        yearsData: state.yearsData
    };
}

async function publishChanges() {
    if (!requireEditor()) return;

    if (supabaseClient) {
        const ok = await saveToSupabase(true);
        if (ok) {
            renderApp();
            return;
        }
    }

    const payload = buildPublishPayload();
    const jsonStr = JSON.stringify(payload, null, 2);

    try {
        const res = await fetch('/api/save-data', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: jsonStr
        });
        if (res.ok) {
            state.publishedSnapshot = JSON.parse(jsonStr);
            state.hasUnpublishedChanges = false;
            saveState(false);
            renderApp();
            showToast('Published! data.json updated — Viewer Mode now reflects these changes.');
            return;
        }
    } catch (err) {
        // Fallback for static hosting where /api/save-data does not exist
    }

    downloadBlob(jsonStr, 'data.json', 'application/json;charset=utf-8;');
    state.publishedSnapshot = JSON.parse(jsonStr);
    state.hasUnpublishedChanges = false;
    saveState(false);
    renderApp();
    showToast('Downloaded data.json — replace data.json on your host to publish updates.');
}

function downloadPublishedDataJson() {
    if (!requireEditor()) return;
    const jsonStr = JSON.stringify(buildPublishPayload(), null, 2);
    downloadBlob(jsonStr, 'data.json', 'application/json;charset=utf-8;');
    showToast('Downloaded data.json for static hosting.');
}

async function handleChangePasscode(event) {
    event.preventDefault();
    if (!requireEditor()) return;
    const p1 = document.getElementById('newPasscodeInput').value;
    const p2 = document.getElementById('confirmPasscodeInput').value;
    if (p1.length < 4) {
        showToast('Passcode must be at least 4 characters.', 'error');
        return;
    }
    if (p1 !== p2) {
        showToast('Passcodes do not match.', 'error');
        return;
    }
    state.passcodeHash = await sha256Hex(p1);
    saveState(true);
    document.getElementById('changePasscodeForm').reset();
    renderApp();
    showToast('Editor passcode updated. Click Publish to save it to data.json.');
}

function ensureYearExists(yearStr) {
    if (!state.yearsData[yearStr]) {
        const roster = getMasterRoster(state.year);
        state.yearsData[yearStr] = createEmptyYearData(roster.length ? roster : DEFAULT_ROSTER);
    }
    for (let m = 0; m < 12; m++) {
        if (!Array.isArray(state.yearsData[yearStr][m])) {
            state.yearsData[yearStr][m] = [];
        }
    }
}

// ============================================================================
// Cycle, Calculation & Aggregation Engine
// ============================================================================

function getCycleStructure(cycle = state.cycle) {
    if (cycle === 'fiscal') {
        return {
            label: 'Fiscal Year (Apr–Mar)',
            monthsOrder: [3, 4, 5, 6, 7, 8, 9, 10, 11, 0, 1, 2],
            quarters: [
                { key: 'Q1', label: 'Q1', sub: 'Apr – Jun', months: [3, 4, 5] },
                { key: 'Q2', label: 'Q2', sub: 'Jul – Sep', months: [6, 7, 8] },
                { key: 'Q3', label: 'Q3', sub: 'Oct – Dec', months: [9, 10, 11] },
                { key: 'Q4', label: 'Q4', sub: 'Jan – Mar', months: [0, 1, 2] }
            ],
            halves: [
                { key: 'H1', label: 'H1', sub: 'Apr – Sep', months: [3, 4, 5, 6, 7, 8] },
                { key: 'H2', label: 'H2', sub: 'Oct – Mar', months: [9, 10, 11, 0, 1, 2] }
            ]
        };
    }
    return {
        label: 'Calendar Year (Jan–Dec)',
        monthsOrder: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
        quarters: [
            { key: 'Q1', label: 'Q1', sub: 'Jan – Mar', months: [0, 1, 2] },
            { key: 'Q2', label: 'Q2', sub: 'Apr – Jun', months: [3, 4, 5] },
            { key: 'Q3', label: 'Q3', sub: 'Jul – Sep', months: [6, 7, 8] },
            { key: 'Q4', label: 'Q4', sub: 'Oct – Dec', months: [9, 10, 11] }
        ],
        halves: [
            { key: 'H1', label: 'H1', sub: 'Jan – Jun', months: [0, 1, 2, 3, 4, 5] },
            { key: 'H2', label: 'H2', sub: 'Jul – Dec', months: [6, 7, 8, 9, 10, 11] }
        ]
    };
}

function getQuarterBadgeForMonth(monthIndex) {
    const { quarters } = getCycleStructure();
    const found = quarters.find(q => q.months.includes(monthIndex));
    return found ? found.key : '';
}

function calculateRowMetrics(row) {
    const dp = Number(row.dp) || 0;
    const rfd = Number(row.rfd) || 0;
    const refund = Number(row.refund) || 0;
    const target = Number(row.target) || 0;

    return {
        ...row,
        dp,
        rfd,
        refund,
        target,
        achievement: target > 0 ? (rfd / target) * 100 : 0,
        refundPct: dp > 0 ? (refund / dp) * 100 : 0,
        dpToRfd: dp > 0 ? (rfd / dp) * 100 : 0
    };
}

function aggregateTotals(rows) {
    const sums = rows.reduce((acc, row) => {
        acc.dp += Number(row.dp) || 0;
        acc.rfd += Number(row.rfd) || 0;
        acc.refund += Number(row.refund) || 0;
        acc.target += Number(row.target) || 0;
        return acc;
    }, { dp: 0, rfd: 0, refund: 0, target: 0 });

    return calculateRowMetrics({ name: 'TOTAL', ...sums });
}

function getMonthRows(monthIndex, yearStr = state.year) {
    ensureYearExists(yearStr);
    return (state.yearsData[yearStr][monthIndex] || []).map(calculateRowMetrics);
}

function getMonthSummary(monthIndex, yearStr = state.year) {
    const rows = getMonthRows(monthIndex, yearStr);
    return {
        monthIndex,
        monthName: MONTH_NAMES[monthIndex],
        monthShort: MONTH_SHORT[monthIndex],
        rows,
        totals: aggregateTotals(rows)
    };
}

function aggregatePeriodByRep(monthIndices, yearStr = state.year) {
    ensureYearExists(yearStr);
    const repMap = new Map();

    monthIndices.forEach(mIdx => {
        const rows = state.yearsData[yearStr][mIdx] || [];
        rows.forEach(r => {
            const key = r.name.trim().toUpperCase();
            if (!repMap.has(key)) {
                repMap.set(key, {
                    name: key,
                    dp: 0,
                    rfd: 0,
                    refund: 0,
                    target: 0,
                    byMonth: {}
                });
            }
            const entry = repMap.get(key);
            const dp = Number(r.dp) || 0;
            const rfd = Number(r.rfd) || 0;
            const refund = Number(r.refund) || 0;
            const target = Number(r.target) || 0;

            entry.dp += dp;
            entry.rfd += rfd;
            entry.refund += refund;
            entry.target += target;
            entry.byMonth[mIdx] = calculateRowMetrics({ name: key, dp, rfd, refund, target });
        });
    });

    return Array.from(repMap.values()).map(calculateRowMetrics);
}

function getMasterRoster(yearStr = state.year) {
    ensureYearExists(yearStr);
    const map = new Map();
    for (let m = 0; m < 12; m++) {
        (state.yearsData[yearStr][m] || []).forEach(r => {
            const key = r.name.trim().toUpperCase();
            if (!map.has(key)) {
                map.set(key, { name: key, target: Number(r.target) || 6 });
            }
        });
    }
    return Array.from(map.values());
}

function filterAndSortRows(rows) {
    let result = [...rows];
    const query = state.searchQuery.trim().toLowerCase();
    if (query) {
        result = result.filter(r => r.name.toLowerCase().includes(query));
    }
    if (state.sortConfig.key) {
        const { key, direction } = state.sortConfig;
        result.sort((a, b) => {
            const valA = a[key];
            const valB = b[key];
            if (typeof valA === 'string') {
                return direction === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
            }
            return direction === 'asc' ? valA - valB : valB - valA;
        });
    }
    return result;
}

// ============================================================================
// Conditional Spreadsheet Cell Styling (from user's original dashboard)
// ============================================================================

function getDpCellStyle(dp) {
    if (dp === 0) return 'bg-slate-50 text-slate-600 font-medium';
    if (dp <= 2) return 'bg-amber-100 text-amber-900 font-semibold';
    return 'bg-[#d9ead3] text-slate-900 font-medium';
}

function getRfdCellStyle(rfd, dp) {
    if (dp === 0 && rfd === 0) return 'bg-slate-50 text-slate-600 font-medium';
    if (dp > 0 && rfd === 0) return 'bg-red-600 text-white font-bold';
    if (rfd >= dp && dp > 0) return 'bg-[#d9ead3] text-slate-900 font-medium';
    return 'bg-[#fff2cc] text-slate-900 font-medium';
}

function getAchievementBadge(pct) {
    if (pct >= 100) return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    if (pct >= 75) return 'bg-indigo-100 text-indigo-800 border-indigo-200';
    if (pct > 0) return 'bg-amber-100 text-amber-800 border-amber-200';
    return 'bg-slate-100 text-slate-600 border-slate-200';
}

// ============================================================================
// Navigation & Global Controls
// ============================================================================

const VALID_VIEWS = ['overview', 'monthly', 'quarterly', 'half-yearly', 'yearly', 'team'];

function syncHashToState() {
    const rawHash = (window.location.hash || '#overview').replace('#', '');
    const [viewPart, queryPart] = rawHash.split('?');
    if (VALID_VIEWS.includes(viewPart)) {
        state.activeView = viewPart;
    }
    if (queryPart) {
        const params = new URLSearchParams(queryPart);
        if (params.has('m')) {
            const m = parseInt(params.get('m'), 10);
            if (!isNaN(m) && m >= 0 && m <= 11) state.selectedMonth = m;
        }
        if (params.has('q')) {
            const q = params.get('q').toUpperCase();
            if (['ALL', 'Q1', 'Q2', 'Q3', 'Q4'].includes(q)) state.selectedQuarter = q;
        }
        if (params.has('h')) {
            const h = params.get('h').toUpperCase();
            if (['ALL', 'H1', 'H2'].includes(h)) state.selectedHalf = h;
        }
    }
}

function navigateTo(view, opts = {}) {
    if (!VALID_VIEWS.includes(view)) view = 'overview';
    state.activeView = view;
    if (opts.month !== undefined) state.selectedMonth = opts.month;
    if (opts.quarter !== undefined) state.selectedQuarter = opts.quarter;
    if (opts.half !== undefined) state.selectedHalf = opts.half;

    let hash = `#${view}`;
    if (view === 'monthly') hash += `?m=${state.selectedMonth}`;
    if (view === 'quarterly' && state.selectedQuarter !== 'ALL') hash += `?q=${state.selectedQuarter}`;
    if (view === 'half-yearly' && state.selectedHalf !== 'ALL') hash += `?h=${state.selectedHalf}`;

    if (window.location.hash !== hash) {
        history.replaceState(null, '', hash);
    }

    saveState();
    renderApp();
}

function changeYear(yearStr) {
    state.year = yearStr;
    ensureYearExists(yearStr);
    saveState();
    renderApp();
    showToast(`Switched to ${yearStr} workspace.`);
}

function changeCycle(cycle) {
    state.cycle = cycle;
    saveState();
    renderApp();
    showToast(`Switched to ${cycle === 'fiscal' ? 'Fiscal (Apr–Mar)' : 'Calendar (Jan–Dec)'} grouping.`);
}

function updateSearch(val) {
    state.searchQuery = val;
    renderApp();
    const input = document.getElementById('searchInput');
    if (input) {
        input.focus();
        input.setSelectionRange(val.length, val.length);
    }
}

function sortTable(key) {
    if (state.sortConfig.key === key) {
        state.sortConfig.direction = state.sortConfig.direction === 'asc' ? 'desc' : 'asc';
    } else {
        state.sortConfig.key = key;
        state.sortConfig.direction = 'asc';
    }
    renderApp();
}

// ============================================================================
// Shared UI Components (KPI Cards, Aggregated Table, Charts)
// ============================================================================

function renderKpiCards(totals, targetLabelSuffix = 'Target', deltaHtml = '') {
    const pctClamped = Math.min(100, totals.achievement);
    return `
        <section class="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div class="bg-white rounded-xl p-4 sm:p-5 border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
                <div class="flex items-center justify-between mb-2">
                    <span class="text-xs font-semibold uppercase tracking-wider text-slate-500">Total DP</span>
                    <span class="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                        <i class="fa-solid fa-users-viewfinder text-sm"></i>
                    </span>
                </div>
                <div class="flex items-baseline gap-2">
                    <h2 class="text-2xl sm:text-3xl font-bold text-slate-900">${totals.dp}</h2>
                    <span class="text-xs text-slate-400 font-medium">Down Payments</span>
                </div>
                ${deltaHtml.dp || ''}
            </div>

            <div class="bg-white rounded-xl p-4 sm:p-5 border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
                <div class="flex items-center justify-between mb-2">
                    <span class="text-xs font-semibold uppercase tracking-wider text-slate-500">Total RFD</span>
                    <span class="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                        <i class="fa-solid fa-circle-check text-sm"></i>
                    </span>
                </div>
                <div class="flex items-baseline gap-2">
                    <h2 class="text-2xl sm:text-3xl font-bold text-slate-900">${totals.rfd}</h2>
                    <span class="text-xs text-slate-400 font-medium">Request for Debit</span>
                </div>
                ${deltaHtml.rfd || ''}
            </div>

            <div class="bg-white rounded-xl p-4 sm:p-5 border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
                <div class="flex items-center justify-between mb-2">
                    <span class="text-xs font-semibold uppercase tracking-wider text-slate-500">Achievement</span>
                    <span class="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                        <i class="fa-solid fa-bullseye text-sm"></i>
                    </span>
                </div>
                <div class="flex items-baseline gap-2 flex-wrap">
                    <h2 class="text-2xl sm:text-3xl font-bold text-indigo-600">${totals.achievement.toFixed(2)}%</h2>
                    <span class="text-xs text-slate-500 font-medium">${totals.rfd} / ${totals.target} ${targetLabelSuffix}</span>
                </div>
                <div class="w-full bg-slate-100 rounded-full h-1.5 mt-3 overflow-hidden">
                    <div class="bg-indigo-600 h-1.5 rounded-full transition-all duration-500" style="width: ${pctClamped}%"></div>
                </div>
            </div>

            <div class="bg-white rounded-xl p-4 sm:p-5 border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
                <div class="flex items-center justify-between mb-2">
                    <span class="text-xs font-semibold uppercase tracking-wider text-slate-500">DP to RFD %</span>
                    <span class="w-8 h-8 rounded-lg bg-teal-50 text-teal-600 flex items-center justify-center">
                        <i class="fa-solid fa-arrow-trend-up text-sm"></i>
                    </span>
                </div>
                <div class="flex items-baseline gap-2">
                    <h2 class="text-2xl sm:text-3xl font-bold text-teal-600">${totals.dpToRfd.toFixed(2)}%</h2>
                    <span class="text-xs text-slate-400 font-medium">Conversion Rate</span>
                </div>
                ${deltaHtml.conv || ''}
            </div>

            <div class="col-span-2 lg:col-span-1 bg-white rounded-xl p-4 sm:p-5 border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
                <div class="flex items-center justify-between mb-2">
                    <span class="text-xs font-semibold uppercase tracking-wider text-slate-500">Refund Rate</span>
                    <span class="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
                        <i class="fa-solid fa-rotate-left text-sm"></i>
                    </span>
                </div>
                <div class="flex items-baseline gap-2">
                    <h2 class="text-2xl sm:text-3xl font-bold text-rose-600">${totals.refundPct.toFixed(2)}%</h2>
                    <span class="text-xs text-slate-500 font-medium">${totals.refund} Refund${totals.refund === 1 ? '' : 's'}</span>
                </div>
                ${deltaHtml.refund || ''}
            </div>
        </section>
    `;
}

function getSortIconHtml(col) {
    if (state.sortConfig.key === col) {
        return state.sortConfig.direction === 'asc'
            ? '<i class="fa-solid fa-sort-up text-white ml-1"></i>'
            : '<i class="fa-solid fa-sort-down text-white ml-1"></i>';
    }
    return '<i class="fa-solid fa-sort text-emerald-300/70 ml-1"></i>';
}

function renderSummaryRepTable(title, subtitle, rows, totals, extraMonthCols = []) {
    const filteredRows = filterAndSortRows(rows);
    const filteredTotals = aggregateTotals(filteredRows);

    return `
        <section class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div class="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-50/50">
                <div>
                    <div class="flex items-center gap-2">
                        <h3 class="text-base font-bold text-slate-900">${title}</h3>
                        <span class="px-2 py-0.5 text-[11px] font-semibold bg-emerald-100 text-emerald-800 rounded-full">Aggregated</span>
                    </div>
                    <p class="text-xs text-slate-500 mt-0.5">${subtitle}</p>
                </div>
                <div class="relative">
                    <i class="fa-solid fa-search absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
                    <input type="text" id="searchInput" value="${escapeHtml(state.searchQuery)}" onkeyup="updateSearch(this.value)" placeholder="Filter by name..." class="pl-8 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 bg-white w-44 sm:w-56">
                </div>
            </div>

            <div class="overflow-x-auto">
                <table class="w-full text-left border-collapse">
                    <thead>
                        <tr class="bg-[#23533a] text-white text-xs uppercase tracking-wider select-none">
                            <th class="py-3.5 px-4 font-semibold cursor-pointer hover:bg-[#1b422e] min-w-[140px]" onclick="sortTable('name')">
                                <div class="flex items-center justify-between"><span>NAME</span>${getSortIconHtml('name')}</div>
                            </th>
                            ${extraMonthCols.map(mIdx => `
                                <th class="py-3.5 px-3 font-semibold text-center bg-[#1d4631] border-l border-emerald-800/60 cursor-pointer hover:bg-[#153524]" onclick="navigateTo('monthly', { month: ${mIdx} })" title="Open ${MONTH_NAMES[mIdx]} editor">
                                    <div>${MONTH_SHORT[mIdx]}</div>
                                    <div class="text-[9px] font-normal text-emerald-200/80 normal-case">RFD / Tgt</div>
                                </th>
                            `).join('')}
                            <th class="py-3.5 px-4 font-semibold text-center cursor-pointer hover:bg-[#1b422e]" onclick="sortTable('dp')">
                                <div class="flex items-center justify-center gap-1"><span>DP</span>${getSortIconHtml('dp')}</div>
                            </th>
                            <th class="py-3.5 px-4 font-semibold text-center cursor-pointer hover:bg-[#1b422e]" onclick="sortTable('rfd')">
                                <div class="flex items-center justify-center gap-1"><span>RFD</span>${getSortIconHtml('rfd')}</div>
                            </th>
                            <th class="py-3.5 px-4 font-semibold text-center cursor-pointer hover:bg-[#1b422e]" onclick="sortTable('refund')">
                                <div class="flex items-center justify-center gap-1"><span>REFUND</span>${getSortIconHtml('refund')}</div>
                            </th>
                            <th class="py-3.5 px-4 font-semibold text-center cursor-pointer hover:bg-[#1b422e]" onclick="sortTable('target')">
                                <div class="flex items-center justify-center gap-1"><span>TARGET</span>${getSortIconHtml('target')}</div>
                            </th>
                            <th class="py-3.5 px-4 font-semibold text-right cursor-pointer hover:bg-[#1b422e]" onclick="sortTable('achievement')">
                                <div class="flex items-center justify-end gap-1"><span>ACHIEVEMENT %</span>${getSortIconHtml('achievement')}</div>
                            </th>
                            <th class="py-3.5 px-4 font-semibold text-right cursor-pointer hover:bg-[#1b422e]" onclick="sortTable('refundPct')">
                                <div class="flex items-center justify-end gap-1"><span>REFUND %</span>${getSortIconHtml('refundPct')}</div>
                            </th>
                            <th class="py-3.5 px-4 font-semibold text-right cursor-pointer hover:bg-[#1b422e]" onclick="sortTable('dpToRfd')">
                                <div class="flex items-center justify-end gap-1"><span>DP TO RFD %</span>${getSortIconHtml('dpToRfd')}</div>
                            </th>
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-200 text-sm">
                        ${filteredRows.length === 0 ? `
                            <tr><td colspan="${8 + extraMonthCols.length}" class="py-8 text-center text-slate-400">No representatives found matching your filter.</td></tr>
                        ` : filteredRows.map(row => `
                            <tr class="hover:bg-slate-50/80 transition-colors">
                                <td class="py-3 px-4 bg-[#ffe599]/80 border-r border-slate-200 font-bold text-slate-900">${escapeHtml(row.name)}</td>
                                ${extraMonthCols.map(mIdx => {
                                    const mData = row.byMonth && row.byMonth[mIdx] ? row.byMonth[mIdx] : { rfd: 0, target: 0, dp: 0 };
                                    const hit = mData.target > 0 && mData.rfd >= mData.target;
                                    const alert = mData.dp > 0 && mData.rfd === 0;
                                    const cellCls = alert ? 'bg-red-50 text-red-700 font-semibold' : hit ? 'bg-emerald-50/70 text-emerald-800 font-semibold' : 'text-slate-600';
                                    return `<td class="py-3 px-3 text-center border-r border-slate-200 text-xs font-mono ${cellCls}">${mData.rfd} / ${mData.target}</td>`;
                                }).join('')}
                                <td class="py-3 px-4 text-center border-r border-slate-200 font-medium text-slate-800">${row.dp}</td>
                                <td class="py-3 px-4 text-center border-r border-slate-200 font-semibold text-emerald-700">${row.rfd}</td>
                                <td class="py-3 px-4 text-center border-r border-slate-200 text-slate-700">${row.refund}</td>
                                <td class="py-3 px-4 text-center border-r border-slate-200 font-semibold text-slate-800">${row.target}</td>
                                <td class="py-3 px-4 text-right font-mono border-r border-slate-200 bg-slate-50/40">
                                    <span class="px-2 py-0.5 rounded-full text-xs font-semibold border ${getAchievementBadge(row.achievement)}">${row.achievement.toFixed(2)}%</span>
                                </td>
                                <td class="py-3 px-4 text-right font-mono border-r border-slate-200 ${row.refundPct >= 25 && row.dp > 0 ? 'text-rose-600 font-bold bg-rose-50/40' : 'text-slate-700'}">
                                    ${row.refundPct.toFixed(2)}%
                                </td>
                                <td class="py-3 px-4 text-right font-mono ${row.dpToRfd >= 70 && row.dp > 0 ? 'text-emerald-700 font-bold bg-emerald-50/40' : 'text-slate-700'}">
                                    ${row.dpToRfd.toFixed(2)}%
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                    <tfoot class="bg-[#e8b8ad]/60 border-t-2 border-slate-300 font-bold text-slate-900 text-sm">
                        <tr>
                            <td class="py-3.5 px-4 uppercase tracking-wider border-r border-slate-300">TOTAL</td>
                            ${extraMonthCols.map(mIdx => {
                                const mTot = getMonthSummary(mIdx).totals;
                                return `<td class="py-3.5 px-3 text-center border-r border-slate-300 text-xs font-mono">${mTot.rfd}/${mTot.target}</td>`;
                            }).join('')}
                            <td class="py-3.5 px-4 text-center border-r border-slate-300">${filteredTotals.dp}</td>
                            <td class="py-3.5 px-4 text-center border-r border-slate-300">${filteredTotals.rfd}</td>
                            <td class="py-3.5 px-4 text-center border-r border-slate-300">${filteredTotals.refund}</td>
                            <td class="py-3.5 px-4 text-center border-r border-slate-300">${filteredTotals.target}</td>
                            <td class="py-3.5 px-4 text-right font-mono border-r border-slate-300">${filteredTotals.achievement.toFixed(2)}%</td>
                            <td class="py-3.5 px-4 text-right font-mono border-r border-slate-300">${filteredTotals.refundPct.toFixed(2)}%</td>
                            <td class="py-3.5 px-4 text-right font-mono">${filteredTotals.dpToRfd.toFixed(2)}%</td>
                        </tr>
                    </tfoot>
                </table>
            </div>
        </section>
    `;
}

// ============================================================================
// View 1: Overview (Executive Summary)
// ============================================================================

function renderOverviewView() {
    const cycle = getCycleStructure();
    const yearTotals = aggregateTotals(aggregatePeriodByRep(cycle.monthsOrder));
    const repAnnualRows = aggregatePeriodByRep(cycle.monthsOrder).sort((a, b) => b.achievement - a.achievement);

    const quarterCardsHtml = cycle.quarters.map(q => {
        const qTotals = aggregateTotals(aggregatePeriodByRep(q.months));
        const badgeCls = getAchievementBadge(qTotals.achievement);
        return `
            <div onclick="navigateTo('quarterly', { quarter: '${q.key}' })" class="bg-white rounded-xl p-4 border border-slate-200 shadow-sm hover:shadow-md hover:border-emerald-300 transition-all cursor-pointer group">
                <div class="flex items-center justify-between mb-2">
                    <div>
                        <span class="text-sm font-bold text-slate-900 group-hover:text-emerald-700">${q.label}</span>
                        <span class="text-xs text-slate-500 ml-1.5">${q.sub}</span>
                    </div>
                    <span class="px-2 py-0.5 text-xs font-bold rounded-full border ${badgeCls}">${qTotals.achievement.toFixed(1)}%</span>
                </div>
                <div class="grid grid-cols-3 gap-2 text-center bg-slate-50 rounded-lg p-2 mt-2">
                    <div><div class="text-[10px] uppercase text-slate-400 font-semibold">DP</div><div class="text-sm font-bold text-slate-800">${qTotals.dp}</div></div>
                    <div><div class="text-[10px] uppercase text-slate-400 font-semibold">RFD</div><div class="text-sm font-bold text-emerald-700">${qTotals.rfd}</div></div>
                    <div><div class="text-[10px] uppercase text-slate-400 font-semibold">Target</div><div class="text-sm font-bold text-slate-800">${qTotals.target}</div></div>
                </div>
                <div class="w-full bg-slate-100 rounded-full h-1.5 mt-3 overflow-hidden">
                    <div class="bg-emerald-600 h-1.5 rounded-full" style="width: ${Math.min(100, qTotals.achievement)}%"></div>
                </div>
            </div>
        `;
    }).join('');

    const halfCardsHtml = cycle.halves.map(h => {
        const hTotals = aggregateTotals(aggregatePeriodByRep(h.months));
        return `
            <div onclick="navigateTo('half-yearly', { half: '${h.key}' })" class="bg-white rounded-xl p-4 border border-slate-200 shadow-sm hover:shadow-md hover:border-indigo-300 transition-all cursor-pointer group flex items-center justify-between gap-4">
                <div>
                    <div class="flex items-center gap-2">
                        <span class="text-base font-bold text-slate-900 group-hover:text-indigo-700">${h.label} (${h.sub})</span>
                        <span class="px-2 py-0.5 text-xs font-semibold rounded-full border ${getAchievementBadge(hTotals.achievement)}">${hTotals.achievement.toFixed(1)}%</span>
                    </div>
                    <p class="text-xs text-slate-500 mt-1">DP: <strong>${hTotals.dp}</strong> &bull; RFD: <strong class="text-emerald-700">${hTotals.rfd}</strong> / ${hTotals.target} Target &bull; Conv: <strong>${hTotals.dpToRfd.toFixed(1)}%</strong></p>
                </div>
                <i class="fa-solid fa-arrow-right text-slate-300 group-hover:text-indigo-600 transition-colors"></i>
            </div>
        `;
    }).join('');

    const quickMonthsHtml = [8, 9, 10, 11].map(mIdx => `
        <button onclick="navigateTo('monthly', { month: ${mIdx} })" class="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white hover:border-emerald-400 hover:bg-emerald-50 text-slate-700 transition-colors">
            ${MONTH_SHORT[mIdx]}
        </button>
    `).join('');

    return `
        <div class="space-y-6 view-animate">
            <!-- Page Header -->
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h2 class="text-xl sm:text-2xl font-bold text-slate-900">${state.year} Executive Performance Overview</h2>
                    <p class="text-xs sm:text-sm text-slate-500">${cycle.label} &bull; Click any quarter, half-year, or month bar to drill down</p>
                </div>
                <div class="flex items-center gap-2 flex-wrap">
                    <div class="flex items-center gap-1.5">
                        ${quickMonthsHtml}
                    </div>
                    <button onclick="navigateTo('monthly', { month: 11 })" class="px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-[#f26522] hover:bg-[#d95417] rounded-lg shadow-sm transition-colors flex items-center gap-1.5">
                        <i class="fa-solid fa-pen-to-square"></i>
                        <span>Open December Tracker</span>
                    </button>
                </div>
            </div>

            ${renderKpiCards(yearTotals, 'Yearly Target')}

            <!-- Quarter & Half-Year Quick Drill-Down Grid -->
            <section class="space-y-3">
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    ${quarterCardsHtml}
                </div>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    ${halfCardsHtml}
                </div>
            </section>

            <!-- Charts Row -->
            <section class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div class="lg:col-span-2 bg-white rounded-xl p-5 border border-slate-200 shadow-sm flex flex-col">
                    <div class="flex flex-col sm:flex-row sm:items-center justify-between mb-4 gap-2">
                        <div>
                            <h3 class="text-base font-bold text-slate-900">12-Month Funnel Trajectory (${state.year})</h3>
                            <p class="text-xs text-slate-500">Monthly DP, RFD, and Target progression across all 12 months</p>
                        </div>
                        <div class="flex items-center gap-3 text-xs">
                            <span class="inline-flex items-center gap-1 text-slate-600"><span class="w-2.5 h-2.5 rounded-full bg-blue-500"></span> DP</span>
                            <span class="inline-flex items-center gap-1 text-slate-600"><span class="w-2.5 h-2.5 rounded-full bg-emerald-500"></span> RFD</span>
                            <span class="inline-flex items-center gap-1 text-slate-600"><span class="w-2.5 h-2.5 rounded-full bg-slate-400"></span> Target</span>
                        </div>
                    </div>
                    <div class="relative flex-grow min-h-[270px] w-full">
                        <canvas id="overviewTrendChart"></canvas>
                    </div>
                </div>

                <!-- Annual Team Leaderboard -->
                <div class="bg-white rounded-xl p-5 border border-slate-200 shadow-sm flex flex-col">
                    <div class="flex items-center justify-between mb-4">
                        <div>
                            <h3 class="text-base font-bold text-slate-900">Annual Rep Leaderboard</h3>
                            <p class="text-xs text-slate-500">Cumulative ${state.year} RFD vs. Target</p>
                        </div>
                        <button onclick="navigateTo('yearly')" class="text-xs font-semibold text-emerald-700 hover:underline">Full Matrix &rarr;</button>
                    </div>
                    <div class="space-y-3 flex-grow">
                        ${repAnnualRows.map((rep, idx) => `
                            <div class="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                                <div class="flex items-center justify-between mb-1.5">
                                    <div class="flex items-center gap-2">
                                        <span class="w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center ${idx === 0 ? 'bg-amber-400 text-amber-950' : 'bg-slate-200 text-slate-700'}">${idx + 1}</span>
                                        <span class="font-bold text-sm text-slate-900">${escapeHtml(rep.name)}</span>
                                    </div>
                                    <span class="text-xs font-bold ${rep.achievement >= 80 ? 'text-emerald-700' : 'text-indigo-700'}">${rep.achievement.toFixed(1)}%</span>
                                </div>
                                <div class="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden mb-1.5">
                                    <div class="bg-emerald-600 h-1.5 rounded-full" style="width: ${Math.min(100, rep.achievement)}%"></div>
                                </div>
                                <div class="flex justify-between text-[11px] text-slate-500">
                                    <span>RFD: <strong class="text-slate-800">${rep.rfd}</strong> / ${rep.target}</span>
                                    <span>Conv: <strong class="text-slate-800">${rep.dpToRfd.toFixed(1)}%</strong></span>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            </section>
        </div>
    `;
}

function initOverviewCharts() {
    const cycle = getCycleStructure();
    const summaries = cycle.monthsOrder.map(m => getMonthSummary(m));

    const ctx = document.getElementById('overviewTrendChart')?.getContext('2d');
    if (!ctx) return;

    chartInstances.overviewTrend = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: summaries.map(s => s.monthShort),
            datasets: [
                {
                    label: 'DP',
                    data: summaries.map(s => s.totals.dp),
                    backgroundColor: '#3b82f6',
                    borderRadius: 4,
                    order: 2
                },
                {
                    label: 'RFD',
                    data: summaries.map(s => s.totals.rfd),
                    backgroundColor: '#10b981',
                    borderRadius: 4,
                    order: 2
                },
                {
                    label: 'Target',
                    data: summaries.map(s => s.totals.target),
                    type: 'line',
                    borderColor: '#475569',
                    backgroundColor: '#475569',
                    borderDash: [5, 4],
                    borderWidth: 2,
                    pointRadius: 3,
                    tension: 0.25,
                    order: 1
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            onClick: (evt, elements) => {
                if (elements.length > 0) {
                    const idx = elements[0].index;
                    const monthIndex = cycle.monthsOrder[idx];
                    navigateTo('monthly', { month: monthIndex });
                }
            },
            plugins: {
                legend: { display: false },
                tooltip: {
                    mode: 'index',
                    intersect: false,
                    backgroundColor: '#0f172a',
                    padding: 10,
                    cornerRadius: 8
                }
            },
            scales: {
                x: { grid: { display: false }, ticks: { font: { family: 'Inter', weight: '600', size: 11 } } },
                y: { beginAtZero: true, grid: { color: '#f1f5f9' }, ticks: { font: { family: 'Inter', size: 11 } } }
            }
        }
    });
}

// ============================================================================
// View 2: Monthly Tracker (Separate Interactive Dashboard per Month)
// ============================================================================

function renderMonthlyView() {
    const cycle = getCycleStructure();
    const mIdx = state.selectedMonth;
    const monthName = MONTH_NAMES[mIdx];
    const quarterTag = getQuarterBadgeForMonth(mIdx);
    const rawRows = getMonthRows(mIdx);
    const computedRows = filterAndSortRows(rawRows);
    const totals = aggregateTotals(computedRows);

    const monthPillsHtml = cycle.monthsOrder.map(idx => {
        const summary = getMonthSummary(idx);
        const isActive = idx === mIdx;
        const t = summary.totals;
        let dotClass = 'bg-slate-300';
        if (t.rfd > 0 && t.achievement >= 100) dotClass = 'bg-emerald-500';
        else if (t.dp > 0 || t.rfd > 0) dotClass = 'bg-amber-500';

        return `
            <button onclick="navigateTo('monthly', { month: ${idx} })"
                class="px-3 py-2 rounded-xl text-xs font-semibold border transition-all flex items-center gap-2 shrink-0 ${
                    isActive
                        ? 'bg-[#23533a] text-white border-[#23533a] shadow-sm'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/40'
                }">
                <span class="w-2 h-2 rounded-full ${isActive ? 'bg-emerald-300' : dotClass}"></span>
                <span>${MONTH_SHORT[idx]}</span>
                <span class="text-[10px] ${isActive ? 'text-emerald-200' : 'text-slate-400'}">${t.rfd}/${t.target}</span>
            </button>
        `;
    }).join('');

    const orderPos = cycle.monthsOrder.indexOf(mIdx);
    const prevMonth = cycle.monthsOrder[(orderPos - 1 + 12) % 12];
    const nextMonth = cycle.monthsOrder[(orderPos + 1) % 12];

    return `
        <div class="space-y-6 view-animate">
            <!-- Month Selector Strip -->
            <section class="bg-white rounded-xl p-4 border border-slate-200 shadow-sm space-y-3">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div class="flex items-center gap-2.5 flex-wrap">
                        <span class="px-2.5 py-1 text-xs font-bold rounded-lg bg-emerald-100 text-emerald-800">${quarterTag} &bull; ${state.year}</span>
                        <h2 class="text-lg sm:text-xl font-bold text-slate-900">${monthName} Performance &amp; Conversion</h2>
                    </div>
                    <div class="flex items-center gap-2">
                        <button onclick="navigateTo('monthly', { month: ${prevMonth} })" class="px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors" title="Previous Month">
                            <i class="fa-solid fa-chevron-left"></i> ${MONTH_SHORT[prevMonth]}
                        </button>
                        ${state.isEditor ? `
                            <button onclick="copyTargetsFromMonth(${prevMonth}, ${mIdx})" class="px-2.5 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors" title="Copy targets from ${MONTH_NAMES[prevMonth]}">
                                <i class="fa-regular fa-copy"></i> Copy ${MONTH_SHORT[prevMonth]} Targets
                            </button>
                        ` : ''}
                        <button onclick="navigateTo('monthly', { month: ${nextMonth} })" class="px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors" title="Next Month">
                            ${MONTH_SHORT[nextMonth]} <i class="fa-solid fa-chevron-right"></i>
                        </button>
                    </div>
                </div>
                <div class="flex items-center gap-2 overflow-x-auto pb-1">
                    ${monthPillsHtml}
                </div>
            </section>

            <!-- KPI Cards for Selected Month -->
            ${renderKpiCards(totals, 'Target')}

            <!-- Charts Section -->
            <section class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div class="lg:col-span-2 bg-white rounded-xl p-5 border border-slate-200 shadow-sm flex flex-col">
                    <div class="flex flex-col sm:flex-row sm:items-center justify-between mb-4 gap-2">
                        <div>
                            <h3 class="text-base font-bold text-slate-900">Individual Funnel Volume vs. Target (${monthName})</h3>
                            <p class="text-xs text-slate-500">Comparing DP, RFD, Refunds, and ${monthName} Target per BDE</p>
                        </div>
                        <div class="flex items-center gap-2 text-xs">
                            <span class="inline-flex items-center gap-1 text-slate-600"><span class="w-2.5 h-2.5 rounded-full bg-blue-500"></span> DP</span>
                            <span class="inline-flex items-center gap-1 text-slate-600"><span class="w-2.5 h-2.5 rounded-full bg-emerald-500"></span> RFD</span>
                            <span class="inline-flex items-center gap-1 text-slate-600"><span class="w-2.5 h-2.5 rounded-full bg-rose-500"></span> Refund</span>
                            <span class="inline-flex items-center gap-1 text-slate-600"><span class="w-2.5 h-2.5 rounded-full bg-slate-300"></span> Target</span>
                        </div>
                    </div>
                    <div class="relative flex-grow min-h-[260px] w-full">
                        <canvas id="monthlyVolumeChart"></canvas>
                    </div>
                </div>

                <div class="bg-white rounded-xl p-5 border border-slate-200 shadow-sm flex flex-col">
                    <div class="mb-4">
                        <h3 class="text-base font-bold text-slate-900">Target Achievement %</h3>
                        <p class="text-xs text-slate-500">RFD achieved relative to individual ${monthName} target</p>
                    </div>
                    <div class="relative flex-grow min-h-[260px] w-full">
                        <canvas id="monthlyAchievementChart"></canvas>
                    </div>
                </div>
            </section>

            <!-- Live Interactive Spreadsheet Data Grid (Matching User's Original Design) -->
            <section class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div class="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-50/50">
                    <div>
                        <div class="flex items-center gap-2">
                            <h3 class="text-base font-bold text-slate-900">${monthName} ${state.year} BDE Data Grid</h3>
                            ${state.isEditor
                                ? '<span class="px-2 py-0.5 text-[11px] font-semibold bg-emerald-100 text-emerald-800 rounded-full">Editor Active</span>'
                                : '<span class="px-2 py-0.5 text-[11px] font-semibold bg-slate-200 text-slate-700 rounded-full"><i class="fa-solid fa-eye mr-1"></i>Read-Only</span>'}
                        </div>
                        <p class="text-xs text-slate-500 mt-0.5">${state.isEditor
                            ? `Click any <span class="font-semibold text-slate-700">DP, RFD, Refund, or Target</span> cell to log ${monthName} numbers live.`
                            : `Viewing published ${monthName} ${state.year} figures. Only the owner can unlock editing.`}</p>
                    </div>
                    <div class="flex items-center gap-2">
                        <div class="relative">
                            <i class="fa-solid fa-search absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
                            <input type="text" id="searchInput" value="${escapeHtml(state.searchQuery)}" onkeyup="updateSearch(this.value)" placeholder="Filter by name..." class="pl-8 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 bg-white w-44 sm:w-56">
                        </div>
                        ${state.isEditor ? `
                            <button onclick="resetSingleMonth(${mIdx})" class="px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors" title="Clear ${monthName} actuals to 0">
                                <i class="fa-solid fa-eraser"></i>
                            </button>
                        ` : ''}
                    </div>
                </div>

                <div class="overflow-x-auto">
                    <table class="w-full text-left border-collapse">
                        <thead>
                            <tr class="bg-[#23533a] text-white text-xs uppercase tracking-wider select-none">
                                <th class="py-3.5 px-4 font-semibold cursor-pointer hover:bg-[#1b422e] min-w-[130px] sm:min-w-[145px]" onclick="sortTable('name')">
                                    <div class="flex items-center justify-between"><span>NAME</span>${getSortIconHtml('name')}</div>
                                </th>
                                <th class="py-3.5 px-4 font-semibold text-center cursor-pointer hover:bg-[#1b422e]" onclick="sortTable('dp')">
                                    <div class="flex items-center justify-center gap-1"><span>DP</span>${getSortIconHtml('dp')}</div>
                                </th>
                                <th class="py-3.5 px-4 font-semibold text-center cursor-pointer hover:bg-[#1b422e]" onclick="sortTable('rfd')">
                                    <div class="flex items-center justify-center gap-1"><span>RFD</span>${getSortIconHtml('rfd')}</div>
                                </th>
                                <th class="py-3.5 px-4 font-semibold text-center cursor-pointer hover:bg-[#1b422e]" onclick="sortTable('refund')">
                                    <div class="flex items-center justify-center gap-1"><span>REFUND</span>${getSortIconHtml('refund')}</div>
                                </th>
                                <th class="py-3.5 px-4 font-semibold text-center cursor-pointer hover:bg-[#1b422e]" onclick="sortTable('target')">
                                    <div class="flex items-center justify-center gap-1"><span>TARGET</span>${getSortIconHtml('target')}</div>
                                </th>
                                <th class="py-3.5 px-4 font-semibold text-right cursor-pointer hover:bg-[#1b422e]" onclick="sortTable('achievement')">
                                    <div class="flex items-center justify-end gap-1"><span>ACHIEVEMENT %</span>${getSortIconHtml('achievement')}</div>
                                </th>
                                <th class="py-3.5 px-4 font-semibold text-right cursor-pointer hover:bg-[#1b422e]" onclick="sortTable('refundPct')">
                                    <div class="flex items-center justify-end gap-1"><span>REFUND %</span>${getSortIconHtml('refundPct')}</div>
                                </th>
                                <th class="py-3.5 px-4 font-semibold text-right cursor-pointer hover:bg-[#1b422e]" onclick="sortTable('dpToRfd')">
                                    <div class="flex items-center justify-end gap-1"><span>DP TO RFD %</span>${getSortIconHtml('dpToRfd')}</div>
                                </th>
                                ${state.isEditor ? '<th class="py-3.5 px-3 font-semibold text-center w-12"><span class="sr-only">Actions</span></th>' : ''}
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-200 text-sm">
                            ${computedRows.length === 0 ? `
                                <tr><td colspan="${state.isEditor ? 9 : 8}" class="py-8 text-center text-slate-400">No representatives found for ${monthName}.</td></tr>
                            ` : computedRows.map(row => `
                                <tr class="hover:bg-slate-50/80 transition-colors">
                                    <td class="${state.isEditor ? 'p-0' : 'py-3 px-4 font-bold text-slate-900'} bg-[#ffe599]/80 border-r border-slate-200 min-w-[130px] sm:min-w-[145px]">
                                        ${state.isEditor ? `
                                            <input type="text" value="${escapeHtml(row.name)}"
                                                data-cell-id="m-${mIdx}-${row.id}-name"
                                                onchange="updateMonthCell(${mIdx}, ${row.id}, 'name', this.value)"
                                                class="w-full min-w-[130px] px-4 py-3 bg-transparent font-bold text-slate-900 focus:outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-emerald-600 uppercase"
                                                aria-label="Representative Name">
                                        ` : escapeHtml(row.name)}
                                    </td>
                                    <td class="${state.isEditor ? 'p-0' : 'py-3 px-4'} ${getDpCellStyle(row.dp)} border-r border-slate-200 text-center">
                                        ${state.isEditor ? `
                                            <input type="number" min="0" value="${row.dp}"
                                                data-cell-id="m-${mIdx}-${row.id}-dp"
                                                onchange="updateMonthCell(${mIdx}, ${row.id}, 'dp', this.value)"
                                                class="w-full px-3 py-3 bg-transparent text-center focus:outline-none focus:bg-white focus:text-slate-900 focus:ring-2 focus:ring-inset focus:ring-emerald-600"
                                                aria-label="DP Value">
                                        ` : row.dp}
                                    </td>
                                    <td class="${state.isEditor ? 'p-0' : 'py-3 px-4'} ${getRfdCellStyle(row.rfd, row.dp)} border-r border-slate-200 text-center">
                                        ${state.isEditor ? `
                                            <input type="number" min="0" value="${row.rfd}"
                                                data-cell-id="m-${mIdx}-${row.id}-rfd"
                                                onchange="updateMonthCell(${mIdx}, ${row.id}, 'rfd', this.value)"
                                                class="w-full px-3 py-3 bg-transparent text-center focus:outline-none focus:bg-white focus:text-slate-900 focus:ring-2 focus:ring-inset focus:ring-emerald-600"
                                                aria-label="RFD Value">
                                        ` : row.rfd}
                                    </td>
                                    <td class="${state.isEditor ? 'p-0' : 'py-3 px-4 font-medium text-slate-700'} bg-white border-r border-slate-200 text-center">
                                        ${state.isEditor ? `
                                            <input type="number" min="0" value="${row.refund}"
                                                data-cell-id="m-${mIdx}-${row.id}-refund"
                                                onchange="updateMonthCell(${mIdx}, ${row.id}, 'refund', this.value)"
                                                class="w-full px-3 py-3 bg-transparent text-center font-medium text-slate-700 focus:outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-emerald-600"
                                                aria-label="Refund Value">
                                        ` : row.refund}
                                    </td>
                                    <td class="${state.isEditor ? 'p-0' : 'py-3 px-4 font-semibold text-slate-800'} bg-white border-r border-slate-200 text-center">
                                        ${state.isEditor ? `
                                            <input type="number" min="0" value="${row.target}"
                                                data-cell-id="m-${mIdx}-${row.id}-target"
                                                onchange="updateMonthCell(${mIdx}, ${row.id}, 'target', this.value)"
                                                class="w-full px-3 py-3 bg-transparent text-center font-semibold text-slate-800 focus:outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-emerald-600"
                                                aria-label="Target Value">
                                        ` : row.target}
                                    </td>
                                    <td class="py-3 px-4 text-right font-mono border-r border-slate-200 bg-slate-50/40">
                                        <span class="font-semibold ${row.achievement >= 60 ? 'text-emerald-700' : 'text-slate-700'}">${row.achievement.toFixed(2)}%</span>
                                    </td>
                                    <td class="py-3 px-4 text-right font-mono border-r border-slate-200 ${row.refundPct >= 50 && row.dp > 0 ? 'text-rose-600 font-bold bg-rose-50/40' : 'text-slate-700'}">
                                        ${row.refundPct.toFixed(2)}%
                                    </td>
                                    <td class="py-3 px-4 text-right font-mono border-r border-slate-200 ${row.dpToRfd === 100 && row.dp > 0 ? 'text-emerald-700 font-bold bg-emerald-50/40' : 'text-slate-700'}">
                                        ${row.dpToRfd.toFixed(2)}%
                                    </td>
                                    ${state.isEditor ? `
                                        <td class="py-2 px-2 text-center">
                                            <button onclick="deleteMonthRow(${mIdx}, ${row.id})" class="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 transition-colors" title="Remove from ${monthName}">
                                                <i class="fa-solid fa-trash-can text-xs"></i>
                                            </button>
                                        </td>
                                    ` : ''}
                                </tr>
                            `).join('')}
                        </tbody>
                        <tfoot class="bg-[#e8b8ad]/60 border-t-2 border-slate-300 font-bold text-slate-900 text-sm">
                            <tr>
                                <td class="py-3.5 px-4 uppercase tracking-wider border-r border-slate-300">TOTAL</td>
                                <td class="py-3.5 px-4 text-center border-r border-slate-300">${totals.dp}</td>
                                <td class="py-3.5 px-4 text-center border-r border-slate-300">${totals.rfd}</td>
                                <td class="py-3.5 px-4 text-center border-r border-slate-300">${totals.refund}</td>
                                <td class="py-3.5 px-4 text-center border-r border-slate-300">${totals.target}</td>
                                <td class="py-3.5 px-4 text-right font-mono border-r border-slate-300">${totals.achievement.toFixed(2)}%</td>
                                <td class="py-3.5 px-4 text-right font-mono border-r border-slate-300">${totals.refundPct.toFixed(2)}%</td>
                                <td class="py-3.5 px-4 text-right font-mono border-r border-slate-300">${totals.dpToRfd.toFixed(2)}%</td>
                                ${state.isEditor ? '<td class="py-3.5 px-2"></td>' : ''}
                            </tr>
                        </tfoot>
                    </table>
                </div>

                <div class="bg-slate-50 px-4 py-3 border-t border-slate-200 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
                    <div class="flex flex-wrap items-center gap-4">
                        <span><strong>Formulas:</strong></span>
                        <span>&bull; Achievement % = <code class="bg-slate-200/70 px-1.5 py-0.5 rounded text-slate-700">(RFD / Target) &times; 100</code></span>
                        <span>&bull; Refund % = <code class="bg-slate-200/70 px-1.5 py-0.5 rounded text-slate-700">(Refund / DP) &times; 100</code></span>
                        <span>&bull; DP to RFD % = <code class="bg-slate-200/70 px-1.5 py-0.5 rounded text-slate-700">(RFD / DP) &times; 100</code></span>
                    </div>
                    <div class="flex items-center gap-3">
                        <span class="inline-flex items-center gap-1"><span class="w-3 h-3 rounded bg-emerald-100 border border-emerald-300"></span> Optimal</span>
                        <span class="inline-flex items-center gap-1"><span class="w-3 h-3 rounded bg-amber-100 border border-amber-300"></span> Moderate</span>
                        <span class="inline-flex items-center gap-1"><span class="w-3 h-3 rounded bg-red-600"></span> Critical Alert</span>
                    </div>
                </div>
            </section>
        </div>
    `;
}

function initMonthlyCharts() {
    const computedRows = filterAndSortRows(getMonthRows(state.selectedMonth));
    const labels = computedRows.map(r => r.name);
    const achievementData = computedRows.map(r => Number(r.achievement.toFixed(2)));

    const ctxVol = document.getElementById('monthlyVolumeChart')?.getContext('2d');
    if (ctxVol) {
        chartInstances.monthlyVol = new Chart(ctxVol, {
            type: 'bar',
            data: {
                labels,
                datasets: [
                    { label: 'DP', data: computedRows.map(r => r.dp), backgroundColor: '#3b82f6', borderRadius: 4 },
                    { label: 'RFD', data: computedRows.map(r => r.rfd), backgroundColor: '#10b981', borderRadius: 4 },
                    { label: 'Refund', data: computedRows.map(r => r.refund), backgroundColor: '#f43f5e', borderRadius: 4 },
                    { label: 'Target', data: computedRows.map(r => r.target), backgroundColor: '#cbd5e1', borderRadius: 4 }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: { mode: 'index', intersect: false, backgroundColor: '#0f172a', padding: 10, cornerRadius: 8 }
                },
                scales: {
                    x: { grid: { display: false }, ticks: { font: { family: 'Inter', weight: '600', size: 11 } } },
                    y: { beginAtZero: true, ticks: { stepSize: 1, font: { family: 'Inter', size: 11 } }, grid: { color: '#f1f5f9' } }
                }
            }
        });
    }

    const ctxAch = document.getElementById('monthlyAchievementChart')?.getContext('2d');
    if (ctxAch) {
        chartInstances.monthlyAch = new Chart(ctxAch, {
            type: 'bar',
            data: {
                labels,
                datasets: [{
                    label: 'Achievement %',
                    data: achievementData,
                    backgroundColor: achievementData.map(val => {
                        if (val >= 75) return '#10b981';
                        if (val >= 50) return '#6366f1';
                        if (val > 0) return '#f59e0b';
                        return '#cbd5e1';
                    }),
                    borderRadius: 6,
                    barThickness: 24
                }]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: '#0f172a',
                        padding: 10,
                        cornerRadius: 8,
                        callbacks: { label: ctx => `Achievement: ${ctx.raw}%` }
                    }
                },
                scales: {
                    x: {
                        beginAtZero: true,
                        max: Math.max(100, ...achievementData),
                        ticks: { callback: val => val + '%', font: { family: 'Inter', size: 11 } },
                        grid: { color: '#f1f5f9' }
                    },
                    y: { grid: { display: false }, ticks: { font: { family: 'Inter', weight: '600', size: 11 } } }
                }
            }
        });
    }
}

// ============================================================================
// View 3: Quarterly Analytics (Q1 - Q4 + All Quarters Comparison)
// ============================================================================

function renderQuarterlyView() {
    const cycle = getCycleStructure();
    const activeKey = state.selectedQuarter;
    const selectedQuarterObj = cycle.quarters.find(q => q.key === activeKey);
    const activeMonths = selectedQuarterObj ? selectedQuarterObj.months : cycle.monthsOrder;

    const repRows = aggregatePeriodByRep(activeMonths);
    const totals = aggregateTotals(repRows);

    const subTabs = [
        { key: 'ALL', label: 'All Quarters (Q1–Q4)', sub: state.year },
        ...cycle.quarters
    ].map(tab => `
        <button onclick="navigateTo('quarterly', { quarter: '${tab.key}' })"
            class="px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all shrink-0 ${
                activeKey === tab.key
                    ? 'bg-[#23533a] text-white border-[#23533a] shadow-sm'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300'
            }">
            <span>${tab.label}</span>
            ${tab.sub ? `<span class="ml-1 text-[11px] ${activeKey === tab.key ? 'text-emerald-200' : 'text-slate-400'}">(${tab.sub})</span>` : ''}
        </button>
    `).join('');

    const title = selectedQuarterObj
        ? `${selectedQuarterObj.label} (${selectedQuarterObj.sub}) Quarterly Performance`
        : `All Quarters Comparison (Q1–Q4 ${state.year})`;

    const chartTitle = selectedQuarterObj
        ? `Month-by-Month Funnel inside ${selectedQuarterObj.label} (${selectedQuarterObj.sub})`
        : `Quarter-over-Quarter Volume Comparison (Q1–Q4)`;

    return `
        <div class="space-y-6 view-animate">
            <section class="bg-white rounded-xl p-4 border border-slate-200 shadow-sm space-y-3">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                        <h2 class="text-lg sm:text-xl font-bold text-slate-900">${title}</h2>
                        <p class="text-xs text-slate-500">${cycle.label} &bull; Click any month column in the table below to edit monthly entries</p>
                    </div>
                </div>
                <div class="flex items-center gap-2 overflow-x-auto pb-1">${subTabs}</div>
            </section>

            ${renderKpiCards(totals, selectedQuarterObj ? `${selectedQuarterObj.label} Target` : 'Annual Target')}

            <section class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div class="lg:col-span-2 bg-white rounded-xl p-5 border border-slate-200 shadow-sm flex flex-col">
                    <div class="flex items-center justify-between mb-4">
                        <div>
                            <h3 class="text-base font-bold text-slate-900">${chartTitle}</h3>
                            <p class="text-xs text-slate-500">Comparing DP, RFD, Refunds &amp; Targets</p>
                        </div>
                    </div>
                    <div class="relative flex-grow min-h-[260px] w-full">
                        <canvas id="quarterlyMainChart"></canvas>
                    </div>
                </div>

                <div class="bg-white rounded-xl p-5 border border-slate-200 shadow-sm flex flex-col">
                    <div class="mb-4">
                        <h3 class="text-base font-bold text-slate-900">Rep Achievement % (${activeKey})</h3>
                        <p class="text-xs text-slate-500">Aggregated RFD vs. Target for ${activeKey}</p>
                    </div>
                    <div class="relative flex-grow min-h-[260px] w-full">
                        <canvas id="quarterlyRepChart"></canvas>
                    </div>
                </div>
            </section>

            ${renderSummaryRepTable(
                `${activeKey} Representative Breakdown`,
                selectedQuarterObj
                    ? `Totals across ${selectedQuarterObj.sub} ${state.year} with monthly RFD / Target split`
                    : `Full-year quarterly rollup across all 4 quarters`,
                repRows,
                totals,
                selectedQuarterObj ? selectedQuarterObj.months : []
            )}
        </div>
    `;
}

function initQuarterlyCharts() {
    const cycle = getCycleStructure();
    const activeKey = state.selectedQuarter;
    const selectedQuarterObj = cycle.quarters.find(q => q.key === activeKey);
    const activeMonths = selectedQuarterObj ? selectedQuarterObj.months : cycle.monthsOrder;

    // Main Comparison Chart
    const ctxMain = document.getElementById('quarterlyMainChart')?.getContext('2d');
    if (ctxMain) {
        let labels, dpArr, rfdArr, refArr, tgtArr;
        if (selectedQuarterObj) {
            const sums = selectedQuarterObj.months.map(m => getMonthSummary(m));
            labels = sums.map(s => s.monthName);
            dpArr = sums.map(s => s.totals.dp);
            rfdArr = sums.map(s => s.totals.rfd);
            refArr = sums.map(s => s.totals.refund);
            tgtArr = sums.map(s => s.totals.target);
        } else {
            const qSums = cycle.quarters.map(q => ({
                label: `${q.label} (${q.sub})`,
                totals: aggregateTotals(aggregatePeriodByRep(q.months))
            }));
            labels = qSums.map(q => q.label);
            dpArr = qSums.map(q => q.totals.dp);
            rfdArr = qSums.map(q => q.totals.rfd);
            refArr = qSums.map(q => q.totals.refund);
            tgtArr = qSums.map(q => q.totals.target);
        }

        chartInstances.quarterlyMain = new Chart(ctxMain, {
            type: 'bar',
            data: {
                labels,
                datasets: [
                    { label: 'DP', data: dpArr, backgroundColor: '#3b82f6', borderRadius: 4 },
                    { label: 'RFD', data: rfdArr, backgroundColor: '#10b981', borderRadius: 4 },
                    { label: 'Refund', data: refArr, backgroundColor: '#f43f5e', borderRadius: 4 },
                    { label: 'Target', data: tgtArr, backgroundColor: '#cbd5e1', borderRadius: 4 }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { position: 'top', labels: { boxWidth: 10, font: { family: 'Inter', size: 11 } } },
                    tooltip: { mode: 'index', intersect: false, backgroundColor: '#0f172a', padding: 10, cornerRadius: 8 }
                },
                scales: {
                    x: { grid: { display: false }, ticks: { font: { family: 'Inter', weight: '600', size: 11 } } },
                    y: { beginAtZero: true, grid: { color: '#f1f5f9' } }
                }
            }
        });
    }

    // Rep Achievement Chart
    const repRows = aggregatePeriodByRep(activeMonths);
    const achData = repRows.map(r => Number(r.achievement.toFixed(2)));
    const ctxRep = document.getElementById('quarterlyRepChart')?.getContext('2d');
    if (ctxRep) {
        chartInstances.quarterlyRep = new Chart(ctxRep, {
            type: 'bar',
            data: {
                labels: repRows.map(r => r.name),
                datasets: [{
                    label: 'Achievement %',
                    data: achData,
                    backgroundColor: achData.map(v => v >= 75 ? '#10b981' : v >= 50 ? '#6366f1' : '#f59e0b'),
                    borderRadius: 6,
                    barThickness: 24
                }]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                    x: { beginAtZero: true, max: Math.max(100, ...achData), ticks: { callback: v => v + '%' }, grid: { color: '#f1f5f9' } },
                    y: { grid: { display: false }, ticks: { font: { family: 'Inter', weight: '600', size: 11 } } }
                }
            }
        });
    }
}

// ============================================================================
// View 4: Half-Yearly Analytics (H1 - H2 + H1 vs H2 Comparison)
// ============================================================================

function renderHalfYearlyView() {
    const cycle = getCycleStructure();
    const activeKey = state.selectedHalf;
    const selectedHalfObj = cycle.halves.find(h => h.key === activeKey);
    const activeMonths = selectedHalfObj ? selectedHalfObj.months : cycle.monthsOrder;

    const repRows = aggregatePeriodByRep(activeMonths);
    const totals = aggregateTotals(repRows);

    const h1Totals = aggregateTotals(aggregatePeriodByRep(cycle.halves[0].months));
    const h2Totals = aggregateTotals(aggregatePeriodByRep(cycle.halves[1].months));

    const subTabs = [
        { key: 'ALL', label: 'H1 vs H2 Comparison', sub: state.year },
        ...cycle.halves
    ].map(tab => `
        <button onclick="navigateTo('half-yearly', { half: '${tab.key}' })"
            class="px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all shrink-0 ${
                activeKey === tab.key
                    ? 'bg-[#23533a] text-white border-[#23533a] shadow-sm'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300'
            }">
            <span>${tab.label}</span>
            ${tab.sub ? `<span class="ml-1 text-[11px] ${activeKey === tab.key ? 'text-emerald-200' : 'text-slate-400'}">(${tab.sub})</span>` : ''}
        </button>
    `).join('');

    const title = selectedHalfObj
        ? `${selectedHalfObj.label} (${selectedHalfObj.sub}) Half-Yearly Analytics`
        : `H1 vs H2 Performance Comparison (${state.year})`;

    return `
        <div class="space-y-6 view-animate">
            <section class="bg-white rounded-xl p-4 border border-slate-200 shadow-sm space-y-3">
                <div>
                    <h2 class="text-lg sm:text-xl font-bold text-slate-900">${title}</h2>
                    <p class="text-xs text-slate-500">${cycle.label} &bull; Evaluate 6-month consistency, conversion shifts, and target pacing</p>
                </div>
                <div class="flex items-center gap-2 overflow-x-auto pb-1">${subTabs}</div>
            </section>

            ${renderKpiCards(totals, selectedHalfObj ? `${selectedHalfObj.label} Target` : 'Annual Target')}

            ${activeKey === 'ALL' ? `
                <section class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    ${[
                        { h: cycle.halves[0], t: h1Totals, color: 'emerald' },
                        { h: cycle.halves[1], t: h2Totals, color: 'indigo' }
                    ].map(item => `
                        <div class="bg-white rounded-xl p-5 border border-slate-200 shadow-sm">
                            <div class="flex items-center justify-between mb-3">
                                <div>
                                    <h3 class="text-base font-bold text-slate-900">${item.h.label} (${item.h.sub})</h3>
                                    <p class="text-xs text-slate-500">6-Month Summary</p>
                                </div>
                                <span class="px-2.5 py-1 text-xs font-bold rounded-full border ${getAchievementBadge(item.t.achievement)}">${item.t.achievement.toFixed(2)}% Ach</span>
                            </div>
                            <div class="grid grid-cols-4 gap-2 text-center bg-slate-50 rounded-xl p-3">
                                <div><div class="text-[10px] uppercase text-slate-400 font-semibold">DP</div><div class="text-lg font-bold text-slate-800">${item.t.dp}</div></div>
                                <div><div class="text-[10px] uppercase text-slate-400 font-semibold">RFD</div><div class="text-lg font-bold text-emerald-700">${item.t.rfd}</div></div>
                                <div><div class="text-[10px] uppercase text-slate-400 font-semibold">Target</div><div class="text-lg font-bold text-slate-800">${item.t.target}</div></div>
                                <div><div class="text-[10px] uppercase text-slate-400 font-semibold">Conv %</div><div class="text-lg font-bold text-teal-600">${item.t.dpToRfd.toFixed(1)}%</div></div>
                            </div>
                        </div>
                    `).join('')}
                </section>
            ` : ''}

            <section class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div class="lg:col-span-2 bg-white rounded-xl p-5 border border-slate-200 shadow-sm flex flex-col">
                    <div class="mb-4">
                        <h3 class="text-base font-bold text-slate-900">${selectedHalfObj ? `6-Month Trajectory (${selectedHalfObj.sub})` : 'H1 vs H2 Funnel Comparison'}</h3>
                        <p class="text-xs text-slate-500">DP, RFD, Refund, and Target across the selected half-year period</p>
                    </div>
                    <div class="relative flex-grow min-h-[260px] w-full">
                        <canvas id="halfYearlyMainChart"></canvas>
                    </div>
                </div>

                <div class="bg-white rounded-xl p-5 border border-slate-200 shadow-sm flex flex-col">
                    <div class="mb-4">
                        <h3 class="text-base font-bold text-slate-900">Rep RFD vs. Target (${activeKey})</h3>
                        <p class="text-xs text-slate-500">Half-year achievement % per representative</p>
                    </div>
                    <div class="relative flex-grow min-h-[260px] w-full">
                        <canvas id="halfYearlyRepChart"></canvas>
                    </div>
                </div>
            </section>

            ${renderSummaryRepTable(
                `${activeKey} Representative Performance`,
                selectedHalfObj
                    ? `6-month totals across ${selectedHalfObj.sub} ${state.year} with monthly RFD / Target breakdown`
                    : `Full-year half-yearly aggregate (${cycle.label})`,
                repRows,
                totals,
                selectedHalfObj ? selectedHalfObj.months : []
            )}
        </div>
    `;
}

function initHalfYearlyCharts() {
    const cycle = getCycleStructure();
    const activeKey = state.selectedHalf;
    const selectedHalfObj = cycle.halves.find(h => h.key === activeKey);
    const activeMonths = selectedHalfObj ? selectedHalfObj.months : cycle.monthsOrder;

    const ctxMain = document.getElementById('halfYearlyMainChart')?.getContext('2d');
    if (ctxMain) {
        let labels, dpArr, rfdArr, refArr, tgtArr;
        if (selectedHalfObj) {
            const sums = selectedHalfObj.months.map(m => getMonthSummary(m));
            labels = sums.map(s => s.monthShort);
            dpArr = sums.map(s => s.totals.dp);
            rfdArr = sums.map(s => s.totals.rfd);
            refArr = sums.map(s => s.totals.refund);
            tgtArr = sums.map(s => s.totals.target);
        } else {
            const hSums = cycle.halves.map(h => ({
                label: `${h.label} (${h.sub})`,
                totals: aggregateTotals(aggregatePeriodByRep(h.months))
            }));
            labels = hSums.map(h => h.label);
            dpArr = hSums.map(h => h.totals.dp);
            rfdArr = hSums.map(h => h.totals.rfd);
            refArr = hSums.map(h => h.totals.refund);
            tgtArr = hSums.map(h => h.totals.target);
        }

        chartInstances.halfMain = new Chart(ctxMain, {
            type: 'bar',
            data: {
                labels,
                datasets: [
                    { label: 'DP', data: dpArr, backgroundColor: '#3b82f6', borderRadius: 4 },
                    { label: 'RFD', data: rfdArr, backgroundColor: '#10b981', borderRadius: 4 },
                    { label: 'Refund', data: refArr, backgroundColor: '#f43f5e', borderRadius: 4 },
                    { label: 'Target', data: tgtArr, backgroundColor: '#cbd5e1', borderRadius: 4 }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { position: 'top', labels: { boxWidth: 10, font: { family: 'Inter', size: 11 } } },
                    tooltip: { mode: 'index', intersect: false, backgroundColor: '#0f172a', padding: 10, cornerRadius: 8 }
                },
                scales: {
                    x: { grid: { display: false }, ticks: { font: { family: 'Inter', weight: '600', size: 11 } } },
                    y: { beginAtZero: true, grid: { color: '#f1f5f9' } }
                }
            }
        });
    }

    const repRows = aggregatePeriodByRep(activeMonths);
    const achData = repRows.map(r => Number(r.achievement.toFixed(2)));
    const ctxRep = document.getElementById('halfYearlyRepChart')?.getContext('2d');
    if (ctxRep) {
        chartInstances.halfRep = new Chart(ctxRep, {
            type: 'bar',
            data: {
                labels: repRows.map(r => r.name),
                datasets: [{
                    label: 'Achievement %',
                    data: achData,
                    backgroundColor: achData.map(v => v >= 75 ? '#10b981' : v >= 50 ? '#6366f1' : '#f59e0b'),
                    borderRadius: 6,
                    barThickness: 24
                }]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                    x: { beginAtZero: true, max: Math.max(100, ...achData), ticks: { callback: v => v + '%' }, grid: { color: '#f1f5f9' } },
                    y: { grid: { display: false }, ticks: { font: { family: 'Inter', weight: '600', size: 11 } } }
                }
            }
        });
    }
}

// ============================================================================
// View 5: Yearly Analytics (12-Month Matrix & Conversion Trends)
// ============================================================================

function renderYearlyView() {
    const cycle = getCycleStructure();
    const repRows = aggregatePeriodByRep(cycle.monthsOrder);
    const totals = aggregateTotals(repRows);

    const monthSummaries = cycle.monthsOrder.map(m => getMonthSummary(m));

    return `
        <div class="space-y-6 view-animate">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h2 class="text-xl sm:text-2xl font-bold text-slate-900">${state.year} Full-Year Performance Center</h2>
                    <p class="text-xs sm:text-sm text-slate-500">${cycle.label} &bull; Complete 12-month conversion trends, rep contributions, and monthly ledger</p>
                </div>
            </div>

            ${renderKpiCards(totals, 'Annual Target')}

            <!-- Two Analytical Charts -->
            <section class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div class="lg:col-span-2 bg-white rounded-xl p-5 border border-slate-200 shadow-sm flex flex-col">
                    <div class="mb-4">
                        <h3 class="text-base font-bold text-slate-900">Annual Conversion &amp; Achievement Rates (%)</h3>
                        <p class="text-xs text-slate-500">Monthly Achievement %, DP-to-RFD Conversion %, and Refund Rate % trend</p>
                    </div>
                    <div class="relative flex-grow min-h-[260px] w-full">
                        <canvas id="yearlyRatesChart"></canvas>
                    </div>
                </div>

                <div class="bg-white rounded-xl p-5 border border-slate-200 shadow-sm flex flex-col">
                    <div class="mb-4">
                        <h3 class="text-base font-bold text-slate-900">RFD Share by Representative</h3>
                        <p class="text-xs text-slate-500">Contribution to total ${state.year} RFDs (${totals.rfd})</p>
                    </div>
                    <div class="relative flex-grow min-h-[260px] w-full">
                        <canvas id="yearlyShareChart"></canvas>
                    </div>
                </div>
            </section>

            <!-- 12-Month Rep Matrix -->
            ${renderSummaryRepTable(
                `Annual Representative Matrix (${state.year})`,
                '12-month RFD / Target cells (click any month header to edit) plus full-year totals',
                repRows,
                totals,
                cycle.monthsOrder
            )}

            <!-- Month-by-Month Ledger Table -->
            <section class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div class="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/50 flex items-center justify-between">
                    <div>
                        <h3 class="text-base font-bold text-slate-900">Month-by-Month Summary Ledger (${state.year})</h3>
                        <p class="text-xs text-slate-500">Click any row to jump directly into that month's live data grid</p>
                    </div>
                </div>
                <div class="overflow-x-auto">
                    <table class="w-full text-left border-collapse text-sm">
                        <thead>
                            <tr class="bg-[#23533a] text-white text-xs uppercase tracking-wider">
                                <th class="py-3 px-4">MONTH</th>
                                <th class="py-3 px-4 text-center">QUARTER</th>
                                <th class="py-3 px-4 text-center">DP</th>
                                <th class="py-3 px-4 text-center">RFD</th>
                                <th class="py-3 px-4 text-center">REFUND</th>
                                <th class="py-3 px-4 text-center">TARGET</th>
                                <th class="py-3 px-4 text-right">ACHIEVEMENT %</th>
                                <th class="py-3 px-4 text-right">REFUND %</th>
                                <th class="py-3 px-4 text-right">DP TO RFD %</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-200">
                            ${monthSummaries.map(s => `
                                <tr onclick="navigateTo('monthly', { month: ${s.monthIndex} })" class="hover:bg-emerald-50/40 cursor-pointer transition-colors">
                                    <td class="py-3 px-4 font-bold text-slate-900">${s.monthName}</td>
                                    <td class="py-3 px-4 text-center"><span class="px-2 py-0.5 text-[11px] font-semibold bg-slate-100 text-slate-700 rounded">${getQuarterBadgeForMonth(s.monthIndex)}</span></td>
                                    <td class="py-3 px-4 text-center">${s.totals.dp}</td>
                                    <td class="py-3 px-4 text-center font-semibold text-emerald-700">${s.totals.rfd}</td>
                                    <td class="py-3 px-4 text-center">${s.totals.refund}</td>
                                    <td class="py-3 px-4 text-center font-semibold">${s.totals.target}</td>
                                    <td class="py-3 px-4 text-right font-mono"><span class="px-2 py-0.5 rounded-full text-xs font-semibold border ${getAchievementBadge(s.totals.achievement)}">${s.totals.achievement.toFixed(2)}%</span></td>
                                    <td class="py-3 px-4 text-right font-mono text-slate-700">${s.totals.refundPct.toFixed(2)}%</td>
                                    <td class="py-3 px-4 text-right font-mono text-slate-700">${s.totals.dpToRfd.toFixed(2)}%</td>
                                </tr>
                            `).join('')}
                        </tbody>
                        <tfoot class="bg-[#e8b8ad]/60 border-t-2 border-slate-300 font-bold text-slate-900">
                            <tr>
                                <td class="py-3.5 px-4 uppercase" colspan="2">YEARLY TOTAL</td>
                                <td class="py-3.5 px-4 text-center">${totals.dp}</td>
                                <td class="py-3.5 px-4 text-center">${totals.rfd}</td>
                                <td class="py-3.5 px-4 text-center">${totals.refund}</td>
                                <td class="py-3.5 px-4 text-center">${totals.target}</td>
                                <td class="py-3.5 px-4 text-right font-mono">${totals.achievement.toFixed(2)}%</td>
                                <td class="py-3.5 px-4 text-right font-mono">${totals.refundPct.toFixed(2)}%</td>
                                <td class="py-3.5 px-4 text-right font-mono">${totals.dpToRfd.toFixed(2)}%</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </section>
        </div>
    `;
}

function initYearlyCharts() {
    const cycle = getCycleStructure();
    const summaries = cycle.monthsOrder.map(m => getMonthSummary(m));

    const ctxRates = document.getElementById('yearlyRatesChart')?.getContext('2d');
    if (ctxRates) {
        chartInstances.yearlyRates = new Chart(ctxRates, {
            type: 'line',
            data: {
                labels: summaries.map(s => s.monthShort),
                datasets: [
                    {
                        label: 'Achievement %',
                        data: summaries.map(s => Number(s.totals.achievement.toFixed(2))),
                        borderColor: '#6366f1',
                        backgroundColor: 'rgba(99, 102, 241, 0.1)',
                        fill: true,
                        tension: 0.3,
                        borderWidth: 2.5
                    },
                    {
                        label: 'DP to RFD %',
                        data: summaries.map(s => Number(s.totals.dpToRfd.toFixed(2))),
                        borderColor: '#10b981',
                        backgroundColor: 'transparent',
                        tension: 0.3,
                        borderWidth: 2.5
                    },
                    {
                        label: 'Refund %',
                        data: summaries.map(s => Number(s.totals.refundPct.toFixed(2))),
                        borderColor: '#f43f5e',
                        backgroundColor: 'transparent',
                        borderDash: [4, 4],
                        tension: 0.3,
                        borderWidth: 2
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { position: 'top', labels: { boxWidth: 10, font: { family: 'Inter', size: 11 } } },
                    tooltip: {
                        mode: 'index',
                        intersect: false,
                        backgroundColor: '#0f172a',
                        callbacks: { label: ctx => `${ctx.dataset.label}: ${ctx.raw}%` }
                    }
                },
                scales: {
                    x: { grid: { display: false } },
                    y: { beginAtZero: true, ticks: { callback: v => v + '%' }, grid: { color: '#f1f5f9' } }
                }
            }
        });
    }

    const repRows = aggregatePeriodByRep(cycle.monthsOrder);
    const ctxShare = document.getElementById('yearlyShareChart')?.getContext('2d');
    if (ctxShare) {
        const palette = ['#10b981', '#6366f1', '#f26522', '#3b82f6', '#ec4899', '#14b8a6', '#f59e0b'];
        chartInstances.yearlyShare = new Chart(ctxShare, {
            type: 'doughnut',
            data: {
                labels: repRows.map(r => r.name),
                datasets: [{
                    data: repRows.map(r => r.rfd),
                    backgroundColor: repRows.map((_, i) => palette[i % palette.length]),
                    borderWidth: 2,
                    borderColor: '#ffffff'
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '62%',
                plugins: {
                    legend: { position: 'bottom', labels: { boxWidth: 10, font: { family: 'Inter', size: 11 } } }
                }
            }
        });
    }
}

// ============================================================================
// View 6: Team & Targets Planner + Backup / Data Controls
// ============================================================================

function renderTeamView() {
    const cycle = getCycleStructure();
    const roster = getMasterRoster();

    return `
        <div class="space-y-6 view-animate">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h2 class="text-xl sm:text-2xl font-bold text-slate-900">Team Roster &amp; Annual Target Planner (${state.year})</h2>
                    <p class="text-xs sm:text-sm text-slate-500">${state.isEditor
                        ? 'Set monthly targets across all 12 months, manage team members, and publish snapshots'
                        : 'Read-only view of monthly targets across all 12 months'}</p>
                </div>
                ${state.isEditor ? `
                    <button onclick="openAddModal()" class="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg shadow-sm flex items-center gap-1.5 self-start">
                        <i class="fa-solid fa-user-plus"></i> Add Team Member
                    </button>
                ` : `
                    <button onclick="openUnlockModal()" class="px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg flex items-center gap-1.5 self-start">
                        <i class="fa-solid fa-lock text-xs"></i> Unlock Editor Access
                    </button>
                `}
            </div>

            <!-- 12-Month Target Planner Matrix -->
            <section class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div class="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/50 flex items-center justify-between gap-2">
                    <div>
                        <h3 class="text-base font-bold text-slate-900">Monthly Target Allocation Matrix (${state.year})</h3>
                        <p class="text-xs text-slate-500 mt-0.5">${state.isEditor
                            ? "Edit any cell to update that rep's monthly RFD target, or click Fill to copy across all 12 months."
                            : 'Published monthly target schedule per representative.'}</p>
                    </div>
                    ${!state.isEditor ? '<span class="px-2.5 py-0.5 text-[11px] font-semibold bg-slate-200 text-slate-700 rounded-full shrink-0"><i class="fa-solid fa-eye mr-1"></i>Read-Only</span>' : ''}
                </div>
                <div class="overflow-x-auto">
                    <table class="w-full text-left border-collapse text-sm">
                        <thead>
                            <tr class="bg-[#23533a] text-white text-xs uppercase tracking-wider">
                                <th class="py-3 px-4 min-w-[140px]">REP NAME</th>
                                ${cycle.monthsOrder.map(mIdx => `<th class="py-3 px-2 text-center min-w-[58px]">${MONTH_SHORT[mIdx]}</th>`).join('')}
                                <th class="py-3 px-3 text-center">YEARLY TGT</th>
                                ${state.isEditor ? '<th class="py-3 px-3 text-center">ACTIONS</th>' : ''}
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-200">
                            ${roster.map(rep => {
                                let yearlyTarget = 0;
                                const cells = cycle.monthsOrder.map(mIdx => {
                                    const row = (state.yearsData[state.year][mIdx] || []).find(r => r.name.toUpperCase() === rep.name);
                                    const tgt = row ? (Number(row.target) || 0) : 0;
                                    yearlyTarget += tgt;
                                    return `
                                        <td class="${state.isEditor ? 'p-0' : 'py-2.5 px-2 font-semibold text-slate-800'} border-r border-slate-200 text-center">
                                            ${state.isEditor ? `
                                                <input type="number" min="0" value="${tgt}"
                                                    data-cell-id="t-${escapeHtml(rep.name)}-${mIdx}"
                                                    onchange="setRepMonthTarget('${escapeAttr(rep.name)}', ${mIdx}, this.value)"
                                                    class="w-full px-1.5 py-2.5 text-center font-semibold text-slate-800 bg-transparent focus:outline-none focus:bg-emerald-50 focus:ring-2 focus:ring-inset focus:ring-emerald-600"
                                                    aria-label="${escapeHtml(rep.name)} ${MONTH_SHORT[mIdx]} Target">
                                            ` : tgt}
                                        </td>
                                    `;
                                }).join('');

                                return `
                                    <tr class="hover:bg-slate-50/60">
                                        <td class="py-2.5 px-4 bg-[#ffe599]/80 border-r border-slate-200 font-bold text-slate-900">${escapeHtml(rep.name)}</td>
                                        ${cells}
                                        <td class="py-2.5 px-3 text-center font-bold text-indigo-700 bg-indigo-50/40 border-r border-slate-200">${yearlyTarget}</td>
                                        ${state.isEditor ? `
                                            <td class="py-2 px-3 text-center whitespace-nowrap">
                                                <button onclick="applyFirstTargetToYear('${escapeAttr(rep.name)}')" class="text-xs px-2 py-1 rounded bg-slate-100 hover:bg-emerald-100 text-slate-700 hover:text-emerald-800 mr-1" title="Fill all 12 months with first month target">
                                                    <i class="fa-solid fa-arrows-left-right"></i> Fill
                                                </button>
                                                <button onclick="confirmRemoveRepFromYear('${escapeAttr(rep.name)}')" class="text-xs px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-600" title="Remove rep from ${state.year}">
                                                    <i class="fa-solid fa-trash-can"></i>
                                                </button>
                                            </td>
                                        ` : ''}
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            </section>

            ${state.isEditor ? `
                <!-- Publishing & Security Card -->
                <section class="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div class="bg-white rounded-xl p-5 border border-slate-200 shadow-sm space-y-4">
                        <div>
                            <div class="flex items-center justify-between">
                                <h3 class="text-base font-bold text-slate-900">Publish Snapshot for Viewers</h3>
                                ${state.hasUnpublishedChanges
                                    ? '<span class="px-2 py-0.5 text-[11px] font-semibold bg-amber-100 text-amber-800 rounded-full">Unpublished Edits</span>'
                                    : '<span class="px-2 py-0.5 text-[11px] font-semibold bg-emerald-100 text-emerald-800 rounded-full">In Sync</span>'}
                            </div>
                            <p class="text-xs text-slate-500 mt-1">Viewers load read-only data from <code class="bg-slate-100 px-1 py-0.5 rounded">data.json</code>. Click <strong>Save &amp; Publish</strong> to update <code class="bg-slate-100 px-1 py-0.5 rounded">data.json</code> on localhost, or download it to deploy online.</p>
                        </div>
                        <div class="flex flex-wrap gap-2.5">
                            <button onclick="publishChanges()" class="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#f26522] hover:bg-[#d95417] rounded-lg shadow-sm flex items-center gap-2">
                                <i class="fa-solid fa-cloud-arrow-up"></i> Save &amp; Publish to data.json
                            </button>
                            <button onclick="downloadPublishedDataJson()" class="px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg flex items-center gap-2">
                                <i class="fa-solid fa-file-code"></i> Download data.json
                            </button>
                        </div>
                    </div>

                    <div class="bg-white rounded-xl p-5 border border-slate-200 shadow-sm space-y-4">
                        <div>
                            <h3 class="text-base font-bold text-slate-900">Change Editor Passcode</h3>
                            <p class="text-xs text-slate-500 mt-0.5">Update the passcode required to unlock Editor Access (stored as a SHA-256 hash inside <code class="bg-slate-100 px-1 py-0.5 rounded">data.json</code>).</p>
                        </div>
                        <form id="changePasscodeForm" onsubmit="handleChangePasscode(event)" class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                            <div>
                                <label class="block text-[11px] font-semibold text-slate-500 mb-1">New Passcode</label>
                                <input type="password" id="newPasscodeInput" required minlength="4" placeholder="Min 4 chars" class="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600">
                            </div>
                            <div>
                                <label class="block text-[11px] font-semibold text-slate-500 mb-1">Confirm</label>
                                <input type="password" id="confirmPasscodeInput" required minlength="4" placeholder="Repeat passcode" class="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600">
                            </div>
                            <button type="submit" class="px-4 py-1.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg">Update Key</button>
                        </form>
                    </div>
                </section>

                <!-- Data Management & Backup Cards -->
                <section class="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div class="bg-white rounded-xl p-5 border border-slate-200 shadow-sm space-y-4">
                        <div>
                            <h3 class="text-base font-bold text-slate-900">Backup &amp; Restore (JSON)</h3>
                            <p class="text-xs text-slate-500 mt-0.5">Download all years, months, targets, and team data as a portable JSON file or restore from a previous backup.</p>
                        </div>
                        <div class="flex flex-wrap gap-2.5">
                            <button onclick="exportFullJSON()" class="px-4 py-2 text-xs sm:text-sm font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg flex items-center gap-2">
                                <i class="fa-solid fa-download"></i> Export Full Backup (.json)
                            </button>
                            <button onclick="triggerImportJSON()" class="px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg flex items-center gap-2">
                                <i class="fa-solid fa-upload"></i> Import Backup (.json)
                            </button>
                        </div>
                    </div>

                    <div class="bg-white rounded-xl p-5 border border-slate-200 shadow-sm space-y-4">
                        <div>
                            <h3 class="text-base font-bold text-slate-900">Workspace Data Controls (${state.year})</h3>
                            <p class="text-xs text-slate-500 mt-0.5">Clear monthly actuals while preserving targets, or restore the imported Sep–Dec 2026 dataset.</p>
                        </div>
                        <div class="flex flex-wrap gap-2.5">
                            <button onclick="confirmClearActuals()" class="px-4 py-2 text-xs sm:text-sm font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg flex items-center gap-2">
                                <i class="fa-solid fa-broom"></i> Clear All Actuals (Keep Targets)
                            </button>
                            <button onclick="confirmLoadOfficialData()" class="px-4 py-2 text-xs sm:text-sm font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg flex items-center gap-2">
                                <i class="fa-solid fa-table"></i> Restore Official Sep–Dec 2026 Data
                            </button>
                            <button onclick="confirmResetAll()" class="px-4 py-2 text-xs sm:text-sm font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg flex items-center gap-2">
                                <i class="fa-solid fa-rotate-left"></i> Reset Everything
                            </button>
                        </div>
                    </div>
                </section>
            ` : `
                <section class="bg-slate-100/80 border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div class="flex items-start sm:items-center gap-3">
                        <div class="w-10 h-10 rounded-xl bg-white border border-slate-200 text-slate-600 flex items-center justify-center shrink-0">
                            <i class="fa-solid fa-lock"></i>
                        </div>
                        <div>
                            <h3 class="text-sm font-bold text-slate-900">Published Viewer Access Only</h3>
                            <p class="text-xs text-slate-600 mt-0.5">Editing team members, monthly targets, and published figures is restricted to the dashboard owner.</p>
                        </div>
                    </div>
                    <button onclick="openUnlockModal()" class="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#23533a] hover:bg-[#1b422e] rounded-lg shrink-0">
                        Editor Login
                    </button>
                </section>
            `}
        </div>
    `;
}

// ============================================================================
// Mutations & Actions
// ============================================================================

function renderAppPreservingFocus() {
    const activeCellId = document.activeElement && document.activeElement.dataset
        ? document.activeElement.dataset.cellId
        : null;
    renderApp();
    if (activeCellId) {
        const nextEl = Array.from(document.querySelectorAll('[data-cell-id]'))
            .find(el => el.dataset.cellId === activeCellId);
        if (nextEl) nextEl.focus();
    }
}

function updateMonthCell(monthIdx, id, field, value) {
    if (!requireEditor()) return;
    const rows = state.yearsData[state.year][monthIdx];
    const idx = rows.findIndex(r => r.id === id);
    if (idx === -1) return;

    if (field === 'name') {
        const trimmed = value.trim().toUpperCase();
        if (trimmed) rows[idx].name = trimmed;
    } else {
        const parsed = parseInt(value, 10);
        rows[idx][field] = isNaN(parsed) || parsed < 0 ? 0 : parsed;
    }

    saveState(true);
    renderAppPreservingFocus();
}

function deleteMonthRow(monthIdx, id) {
    if (!requireEditor()) return;
    const rows = state.yearsData[state.year][monthIdx];
    const target = rows.find(r => r.id === id);
    if (!target) return;
    state.yearsData[state.year][monthIdx] = rows.filter(r => r.id !== id);
    saveState(true);
    renderApp();
    showToast(`Removed ${target.name} from ${MONTH_NAMES[monthIdx]}.`);
}

function copyTargetsFromMonth(fromIdx, toIdx) {
    if (!requireEditor()) return;
    const fromRows = state.yearsData[state.year][fromIdx] || [];
    const toRows = state.yearsData[state.year][toIdx] || [];
    const targetByName = new Map(fromRows.map(r => [r.name.toUpperCase(), Number(r.target) || 0]));

    toRows.forEach(r => {
        const key = r.name.toUpperCase();
        if (targetByName.has(key)) {
            r.target = targetByName.get(key);
        }
    });

    saveState(true);
    renderApp();
    showToast(`Copied ${MONTH_NAMES[fromIdx]} targets into ${MONTH_NAMES[toIdx]}.`);
}

function resetSingleMonth(monthIdx) {
    if (!requireEditor()) return;
    openConfirmModal(
        `Clear ${MONTH_NAMES[monthIdx]} Actuals?`,
        `This will reset DP, RFD, and Refund to 0 for all reps in ${MONTH_NAMES[monthIdx]} ${state.year}, while keeping their Targets intact.`,
        () => {
            (state.yearsData[state.year][monthIdx] || []).forEach(r => {
                r.dp = 0;
                r.rfd = 0;
                r.refund = 0;
            });
            saveState(true);
            renderApp();
            showToast(`${MONTH_NAMES[monthIdx]} actuals cleared to 0.`);
        }
    );
}

function setRepMonthTarget(repName, monthIdx, val) {
    if (!requireEditor()) return;
    const parsed = Math.max(0, parseInt(val, 10) || 0);
    const rows = state.yearsData[state.year][monthIdx];
    const existing = rows.find(r => r.name.toUpperCase() === repName.toUpperCase());
    if (existing) {
        existing.target = parsed;
    } else {
        const nextId = rows.length > 0 ? Math.max(...rows.map(r => r.id)) + 1 : 1;
        rows.push({ id: nextId, name: repName.toUpperCase(), dp: 0, rfd: 0, refund: 0, target: parsed });
    }
    saveState(true);
    renderAppPreservingFocus();
}

function applyFirstTargetToYear(repName) {
    if (!requireEditor()) return;
    const cycle = getCycleStructure();
    const firstMonthIdx = cycle.monthsOrder[0];
    const firstRow = (state.yearsData[state.year][firstMonthIdx] || []).find(r => r.name.toUpperCase() === repName.toUpperCase());
    const val = firstRow ? Number(firstRow.target) || 0 : 6;

    for (let m = 0; m < 12; m++) {
        setRepMonthTarget(repName, m, val);
    }
    showToast(`Applied target ${val} across all 12 months for ${repName}.`);
}

function confirmRemoveRepFromYear(repName) {
    if (!requireEditor()) return;
    openConfirmModal(
        `Remove ${repName} from ${state.year}?`,
        `This removes ${repName} from all 12 months in ${state.year}.`,
        () => {
            for (let m = 0; m < 12; m++) {
                state.yearsData[state.year][m] = (state.yearsData[state.year][m] || [])
                    .filter(r => r.name.toUpperCase() !== repName.toUpperCase());
            }
            saveState(true);
            renderApp();
            showToast(`Removed ${repName} from ${state.year}.`);
        }
    );
}

function confirmClearActuals() {
    if (!requireEditor()) return;
    openConfirmModal(
        `Clear All ${state.year} Actuals?`,
        `All DP, RFD, and Refund numbers across Jan–Dec ${state.year} will be set to 0. Team members and monthly targets will be preserved.`,
        () => {
            for (let m = 0; m < 12; m++) {
                (state.yearsData[state.year][m] || []).forEach(r => {
                    r.dp = 0;
                    r.rfd = 0;
                    r.refund = 0;
                });
            }
            saveState(true);
            renderApp();
            showToast(`Cleared all ${state.year} actuals. Ready for live entry!`);
        }
    );
}

function confirmLoadOfficialData() {
    if (!requireEditor()) return;
    openConfirmModal(
        'Restore Official Sep–Dec 2026 Data?',
        'This restores the imported September, October, November, and December 2026 dataset from your sheet.',
        () => {
            state.year = '2026';
            state.yearsData['2026'] = createOfficial2026Data();
            saveState(true);
            renderApp();
            showToast('Restored official Sep–Dec 2026 dataset.');
        }
    );
}

function confirmResetAll() {
    if (!requireEditor()) return;
    openConfirmModal(
        'Reset Entire Workspace?',
        'This restores the imported Sep–Dec 2026 dataset and resets any manual edits.',
        () => {
            localStorage.removeItem(STORAGE_KEY);
            state.yearsData = {
                '2025': createEmptyYearData(),
                '2026': createOfficial2026Data(),
                '2027': createEmptyYearData()
            };
            saveState(true);
            renderApp();
            showToast('Workspace reset to official defaults.');
        }
    );
}

// ============================================================================
// Modals (Add Rep & Confirmation)
// ============================================================================

function openAddModal() {
    if (!requireEditor()) return;
    document.getElementById('addModal').classList.remove('hidden');
    document.getElementById('newName').focus();
}

function closeAddModal() {
    document.getElementById('addModal').classList.add('hidden');
    document.getElementById('addRepForm').reset();
}

function handleAddRep(event) {
    event.preventDefault();
    if (!requireEditor()) return;
    const name = document.getElementById('newName').value.trim().toUpperCase();
    const target = Math.max(1, parseInt(document.getElementById('newTarget').value, 10) || 6);
    const scope = document.getElementById('newScope').value;
    const dp = Math.max(0, parseInt(document.getElementById('newDp').value, 10) || 0);
    const rfd = Math.max(0, parseInt(document.getElementById('newRfd').value, 10) || 0);
    const refund = Math.max(0, parseInt(document.getElementById('newRefund').value, 10) || 0);

    if (!name) return;

    const targetMonths = scope === 'all_months'
        ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
        : [state.selectedMonth];

    targetMonths.forEach(mIdx => {
        const rows = state.yearsData[state.year][mIdx];
        if (!rows.some(r => r.name.toUpperCase() === name)) {
            const nextId = rows.length > 0 ? Math.max(...rows.map(r => r.id)) + 1 : 1;
            const isActiveMonth = mIdx === state.selectedMonth;
            rows.push({
                id: nextId,
                name,
                dp: isActiveMonth ? dp : 0,
                rfd: isActiveMonth ? rfd : 0,
                refund: isActiveMonth ? refund : 0,
                target
            });
        }
    });

    saveState(true);
    closeAddModal();
    renderApp();
    showToast(`Added ${name} (${scope === 'all_months' ? 'all 12 months' : MONTH_NAMES[state.selectedMonth]}).`);
}

function openConfirmModal(title, message, onConfirm) {
    document.getElementById('confirmTitle').textContent = title;
    document.getElementById('confirmMessage').textContent = message;
    pendingConfirmAction = onConfirm;
    document.getElementById('confirmModal').classList.remove('hidden');
}

function closeConfirmModal() {
    pendingConfirmAction = null;
    document.getElementById('confirmModal').classList.add('hidden');
}

// ============================================================================
// CSV & JSON Export / Import
// ============================================================================

function exportCurrentViewCSV() {
    const cycle = getCycleStructure();
    let label = '';
    let rows = [];

    if (state.activeView === 'monthly') {
        label = `${MONTH_NAMES[state.selectedMonth]}_${state.year}`;
        rows = getMonthRows(state.selectedMonth);
    } else if (state.activeView === 'quarterly') {
        const q = cycle.quarters.find(item => item.key === state.selectedQuarter);
        label = q ? `${q.key}_${state.year}` : `All_Quarters_${state.year}`;
        rows = aggregatePeriodByRep(q ? q.months : cycle.monthsOrder);
    } else if (state.activeView === 'half-yearly') {
        const h = cycle.halves.find(item => item.key === state.selectedHalf);
        label = h ? `${h.key}_${state.year}` : `Half_Yearly_${state.year}`;
        rows = aggregatePeriodByRep(h ? h.months : cycle.monthsOrder);
    } else {
        label = `Yearly_${state.year}`;
        rows = aggregatePeriodByRep(cycle.monthsOrder);
    }

    const totals = aggregateTotals(rows);
    const headers = ['NAME', 'DP', 'RFD', 'REFUND', 'TARGET', 'ACHIEVEMENT %', 'REFUND %', 'DP TO RFD %'];
    const csvLines = [headers.join(',')];

    rows.forEach(r => {
        csvLines.push([
            `"${r.name}"`, r.dp, r.rfd, r.refund, r.target,
            `${r.achievement.toFixed(2)}%`, `${r.refundPct.toFixed(2)}%`, `${r.dpToRfd.toFixed(2)}%`
        ].join(','));
    });

    csvLines.push([
        '"TOTAL"', totals.dp, totals.rfd, totals.refund, totals.target,
        `${totals.achievement.toFixed(2)}%`, `${totals.refundPct.toFixed(2)}%`, `${totals.dpToRfd.toFixed(2)}%`
    ].join(','));

    downloadBlob(csvLines.join('\n'), `CN_Performance_${label}.csv`, 'text/csv;charset=utf-8;');
    showToast(`Exported ${label.replace(/_/g, ' ')} CSV.`);
}

function exportFullJSON() {
    const payload = JSON.stringify({
        exportedAt: new Date().toISOString(),
        version: 1,
        cycle: state.cycle,
        yearsData: state.yearsData
    }, null, 2);
    downloadBlob(payload, `CN_Performance_Backup_${state.year}.json`, 'application/json;charset=utf-8;');
    showToast('Full JSON backup downloaded.');
}

function triggerImportJSON() {
    if (!requireEditor()) return;
    document.getElementById('importJsonInput').click();
}

function handleImportJSON(event) {
    if (!requireEditor()) return;
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = e => {
        try {
            const parsed = JSON.parse(e.target.result);
            if (!parsed || !parsed.yearsData) {
                showToast('Invalid backup file format.', 'error');
                return;
            }
            state.yearsData = parsed.yearsData;
            if (parsed.cycle) state.cycle = parsed.cycle;
            ensureYearExists(state.year);
            saveState(true);
            renderApp();
            showToast('Backup restored successfully.');
        } catch (err) {
            showToast('Could not parse JSON backup file.', 'error');
        }
    };
    reader.readAsText(file);
    event.target.value = '';
}

function downloadBlob(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
}

// ============================================================================
// Toast & Helpers
// ============================================================================

function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    const bgColor = type === 'success' ? 'bg-slate-900 text-white' : 'bg-rose-600 text-white';
    const icon = type === 'success' ? 'fa-circle-check text-emerald-400' : 'fa-circle-exclamation text-white';

    toast.className = `${bgColor} px-4 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2.5 transform transition-all duration-300 translate-y-2 opacity-0 pointer-events-auto`;
    toast.innerHTML = `<i class="fa-solid ${icon}"></i><span>${escapeHtml(message)}</span>`;
    container.appendChild(toast);

    requestAnimationFrame(() => {
        toast.classList.remove('translate-y-2', 'opacity-0');
    });

    setTimeout(() => {
        toast.classList.add('opacity-0', 'translate-y-2');
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function escapeAttr(str) {
    return escapeHtml(String(str).replace(/\\/g, '\\\\').replace(/'/g, "\\'"));
}

function destroyAllCharts() {
    Object.values(chartInstances).forEach(instance => {
        if (instance && typeof instance.destroy === 'function') {
            instance.destroy();
        }
    });
    chartInstances = {};
}

// ============================================================================
// Main Render Pipeline
// ============================================================================

function renderAccessHeader() {
    const badge = document.getElementById('accessBadge');
    const publishBtn = document.getElementById('publishBtn');
    const addRepBtn = document.getElementById('addRepBtn');
    const toggleBtn = document.getElementById('accessToggleBtn');
    const footerDot = document.getElementById('footerDot');
    const footerText = document.getElementById('footerStatusText');

    if (state.isEditor) {
        if (badge) {
            badge.className = 'hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200';
            badge.innerHTML = '<i class="fa-solid fa-pen-to-square text-[10px]"></i><span>Editor Mode</span>';
        }
        if (publishBtn) {
            publishBtn.classList.remove('hidden');
            publishBtn.innerHTML = state.hasUnpublishedChanges
                ? '<i class="fa-solid fa-cloud-arrow-up"></i><span class="hidden sm:inline">Publish*</span>'
                : '<i class="fa-solid fa-cloud-arrow-up"></i><span class="hidden sm:inline">Publish</span>';
        }
        if (addRepBtn) addRepBtn.classList.remove('hidden');
        if (toggleBtn) {
            toggleBtn.className = 'px-3 py-1.5 text-xs sm:text-sm font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors flex items-center gap-1.5';
            toggleBtn.title = 'Switch back to Read-Only Viewer Mode';
            toggleBtn.innerHTML = '<i class="fa-solid fa-lock-open text-xs"></i><span class="hidden sm:inline">Lock (Viewer)</span>';
        }
        if (footerDot) footerDot.className = 'w-2 h-2 rounded-full bg-emerald-500 animate-pulse';
        if (footerText) {
            footerText.textContent = state.hasUnpublishedChanges
                ? 'Editor Mode Active — Unpublished changes (click Publish to update data.json)'
                : 'Editor Mode Active — Published data.json is up to date';
        }
    } else {
        if (badge) {
            badge.className = 'hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-full bg-slate-100 text-slate-600 border border-slate-200';
            badge.innerHTML = '<i class="fa-solid fa-eye text-[10px]"></i><span>Viewer (Read-Only)</span>';
        }
        if (publishBtn) publishBtn.classList.add('hidden');
        if (addRepBtn) addRepBtn.classList.add('hidden');
        if (toggleBtn) {
            toggleBtn.className = 'px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors flex items-center gap-1.5';
            toggleBtn.title = 'Unlock Owner Editor Access';
            toggleBtn.innerHTML = '<i class="fa-solid fa-lock text-xs"></i><span class="hidden sm:inline">Editor Login</span>';
        }
        if (footerDot) footerDot.className = 'w-2 h-2 rounded-full bg-slate-400';
        if (footerText) footerText.textContent = 'Published Read-Only Viewer Mode';
    }
}

function renderApp() {
    destroyAllCharts();
    renderAccessHeader();

    // Update header controls
    const yearEl = document.getElementById('yearSelect');
    const cycleEl = document.getElementById('cycleSelect');
    if (yearEl) yearEl.value = state.year;
    if (cycleEl) cycleEl.value = state.cycle;

    // Update active nav tab
    document.querySelectorAll('[data-nav]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.nav === state.activeView);
    });

    const container = document.getElementById('app-content');
    if (!container) return;

    switch (state.activeView) {
        case 'overview':
            container.innerHTML = renderOverviewView();
            initOverviewCharts();
            break;
        case 'monthly':
            container.innerHTML = renderMonthlyView();
            initMonthlyCharts();
            break;
        case 'quarterly':
            container.innerHTML = renderQuarterlyView();
            initQuarterlyCharts();
            break;
        case 'half-yearly':
            container.innerHTML = renderHalfYearlyView();
            initHalfYearlyCharts();
            break;
        case 'yearly':
            container.innerHTML = renderYearlyView();
            initYearlyCharts();
            break;
        case 'team':
            container.innerHTML = renderTeamView();
            break;
        default:
            container.innerHTML = renderOverviewView();
            initOverviewCharts();
    }
}

// ============================================================================
// Bootstrapping
// ============================================================================

window.addEventListener('DOMContentLoaded', async () => {
    await loadInitialData();
    subscribeToSupabaseRealtime();
    syncHashToState();
    renderApp();

    const confirmBtn = document.getElementById('confirmActionBtn');
    if (confirmBtn) {
        confirmBtn.addEventListener('click', () => {
            const action = pendingConfirmAction;
            closeConfirmModal();
            if (typeof action === 'function') action();
        });
    }
});

window.addEventListener('hashchange', () => {
    syncHashToState();
    renderApp();
});

window.addEventListener('beforeunload', () => {
    if (supabaseSaveTimer && supabaseClient && state.isEditor) {
        saveToSupabase(false);
    }
});
