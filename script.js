const totalMoneyInput = document.getElementById('total-money');
const syncBtn = document.getElementById('syncBtn');
const syncStatus = document.getElementById('sync-status');
const groupsContainer = document.getElementById('groups-container');
const publishBtn = document.getElementById('publish-btn');
const webhookUrlInput = document.getElementById('webhook-url-input');
const headerBudgetDisplay = document.getElementById('header-budget-display');
const captureArea = document.getElementById('capture-area');
const exportTimestamp = document.getElementById('export-timestamp');

const newGroupNameInput = document.getElementById('new-group-name');
const newGroupPercInput = document.getElementById('new-group-perc');
const addGroupBtn = document.getElementById('addGroupBtn');

let groups = [];
let fileHandle = null;
let expandedMembers = new Set();

const DB_NAME = 'DeltaAppDB_V3';
const STORE_NAME = 'handles';

function getDB() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = (e) => e.target.result.createObjectStore(STORE_NAME);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function saveHandle(handle) {
    const db = await getDB();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(handle, 'fileHandle');
}

async function getHandle() {
    const db = await getDB();
    return new Promise((resolve) => {
        const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get('fileHandle');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
    });
}

window.addEventListener('DOMContentLoaded', async () => {
    try {
        const handle = await getHandle();
        if (handle) {
            fileHandle = handle;
            if (await fileHandle.queryPermission({ mode: 'readwrite' }) === 'granted') await loadFromFile();
            else {
                syncStatus.textContent = 'Needs Permission';
                syncBtn.textContent = 'Restore Access';
            }
        }
    } catch (e) { }
    const cachedUrl = localStorage.getItem('deltaTrackerWebhook');
    if (cachedUrl) webhookUrlInput.value = cachedUrl;
});

webhookUrlInput.addEventListener('input', () => localStorage.setItem('deltaTrackerWebhook', webhookUrlInput.value));
totalMoneyInput.addEventListener('input', saveAndRender);

addGroupBtn.addEventListener('click', () => {
    const name = newGroupNameInput.value.trim();
    const perc = Number(newGroupPercInput.value) || 0;
    if (name) {
        groups.push({ id: Date.now(), name, percentage: perc, splitMode: 'points', members: [] });
        newGroupNameInput.value = '';
        newGroupPercInput.value = '';
        saveAndRender();
    }
});

function removeGroup(groupId) {
    if (!confirm("Delete group?")) return;
    groups = groups.filter(g => g.id !== groupId);
    saveAndRender();
}

function updateGroup(groupId, field, value) {
    const g = groups.find(g => g.id === groupId);
    if (g) {
        g[field] = value;
        saveAndRender();
    }
}

function addMember(groupId, name) {
    const g = groups.find(g => g.id === groupId);
    if (g && name) {
        g.members.push({ id: Date.now(), name, tasks: [], bonus: 0 });
        saveAndRender();
    }
}

function removeMember(groupId, memberId) {
    if (!confirm("Remove member?")) return;
    const g = groups.find(g => g.id === groupId);
    if (g) {
        g.members = g.members.filter(m => m.id !== memberId);
        saveAndRender();
    }
}

function updateMember(groupId, memberId, field, value) {
    const g = groups.find(g => g.id === groupId);
    if (g) {
        const m = g.members.find(m => m.id === memberId);
        if (m) {
            m[field] = value;
            autoSave();
            if (field === 'bonus') render();
        }
    }
}

function addTask(groupId, memberId, tName, tScore) {
    const g = groups.find(g => g.id === groupId);
    if (g) {
        const m = g.members.find(m => m.id === memberId);
        if (m && tName && !isNaN(tScore)) {
            m.tasks.push({ id: Date.now(), name: tName, score: Number(tScore) });
            saveAndRender();
        }
    }
}

function removeTask(groupId, memberId, taskId) {
    if (!confirm("Delete task?")) return;
    const g = groups.find(g => g.id === groupId);
    if (g) {
        const m = g.members.find(m => m.id === memberId);
        if (m) m.tasks = m.tasks.filter(t => t.id !== taskId);
        saveAndRender();
    }
}

syncBtn.addEventListener('click', async () => {
    try {
        if (fileHandle && await fileHandle.queryPermission({ mode: 'readwrite' }) !== 'granted') {
            if (await fileHandle.requestPermission({ mode: 'readwrite' }) !== 'granted') { fileHandle = null; return; }
        }
        if (!fileHandle) {
            [fileHandle] = await window.showOpenFilePicker({ types: [{ description: 'DB', accept: { 'text/plain': ['.txt', '.json'] } }] });
            await saveHandle(fileHandle);
        }
        await loadFromFile();
    } catch (e) { console.error(e); }
});

async function loadFromFile() {
    const file = await fileHandle.getFile();
    const text = await file.text();
    if (text.trim()) {
        const data = JSON.parse(text);
        groups = data.groups || [];
        totalMoneyInput.value = data.totalMoney || '';
    }
    syncStatus.textContent = 'Synced';
    syncStatus.className = 'status-synced';
    syncBtn.textContent = 'File Linked';
    render();
}

async function autoSave() {
    if (!fileHandle) return;
    const writable = await fileHandle.createWritable();
    await writable.write(JSON.stringify({ totalMoney: totalMoneyInput.value, groups }));
    await writable.close();
}

function saveAndRender() { autoSave(); render(); }

function render() {
    groupsContainer.innerHTML = '';
    const totalMoney = Number(totalMoneyInput.value) || 0;

    headerBudgetDisplay.textContent = totalMoney > 0 ? `$ ${totalMoney.toFixed(2)}` : '';

    groups.forEach(g => {
        const groupBudget = (g.percentage / 100) * totalMoney;
        const groupCard = document.createElement('div');
        groupCard.className = 'group-card';

        groupCard.innerHTML = `
            <div class="group-header">
                <div class="group-title-row">
                    <input class="group-name-input" value="${g.name}" onchange="updateGroup(${g.id}, 'name', this.value)">
                </div>
                <div class="group-controls">
                    ${g.splitMode === 'equal' ? '<span class="splitting-label">*Splitting Equally</span>' : ''}
                    <span class="group-budget-label">Group Budget: $${groupBudget.toFixed(2)} <span class="export-only">(${g.percentage}%)</span></span>
                    <label class="no-export">Mode</label>
                    <select class="no-export" onchange="updateGroup(${g.id}, 'splitMode', this.value)">
                        <option value="points" ${g.splitMode === 'points' ? 'selected' : ''}>By Points</option>
                        <option value="equal" ${g.splitMode === 'equal' ? 'selected' : ''}>Split Equally</option>
                    </select>
                    <label class="no-export">Group Percentage</label>
                    <div class="perc-edit-wrapper no-export">
                        <input type="number" value="${g.percentage}" onchange="updateGroup(${g.id}, 'percentage', Number(this.value))">
                        <span>%</span>
                    </div>
                    <button class="btn-remove no-export" onclick="removeGroup(${g.id})">Del</button>
                </div>
            </div>
            <table class="delta-table">
                <thead>
                    <tr>
                        <th style="width: 35%">Member</th>
                        <th style="width: 25%" class="${g.splitMode === 'equal' ? 'no-equal' : ''}">Points</th>
                        <th style="width: 25%">Final Payout</th>
                        <th style="width: 15%" class="no-export">Actions</th>
                    </tr>
                </thead>
                <tbody id="tbody-${g.id}"></tbody>
            </table>
            <div class="add-member-footer no-export">
                <input type="text" id="minp-${g.id}" placeholder="New Member Name" style="flex:1">
                <button onclick="addMember(${g.id}, document.getElementById('minp-${g.id}').value)">Add Member</button>
            </div>
        `;
        groupsContainer.appendChild(groupCard);

        const tbody = document.getElementById(`tbody-${g.id}`);
        let groupTotalPoints = g.members.reduce((s, m) => {
            const raw = m.tasks.reduce((ts, t) => ts + t.score, 0);
            return s + (raw + (raw * (m.bonus / 100)));
        }, 0);

        g.members.forEach(m => {
            const rawPoints = m.tasks.reduce((s, t) => s + t.score, 0);
            const boostedPoints = rawPoints + (rawPoints * (m.bonus / 100));

            let share = 0;
            if (g.splitMode === 'points' && groupTotalPoints > 0) share = boostedPoints / groupTotalPoints;
            else if (g.splitMode === 'equal' && g.members.length > 0) share = 1 / g.members.length;

            const finalPayout = share * groupBudget;
            const isExpanded = expandedMembers.has(m.id);
            const tr = document.createElement('tr');
            tr.className = 'emp-row';

            const pointsHTML = g.splitMode === 'points'
                ? `<td class="stat-highlight">${rawPoints} Pts ${m.bonus > 0 ? `<span class="bonus-tag">+${m.bonus}% Bonus</span>` : ''}</td>`
                : `<td class="no-equal">---</td>`;

            tr.innerHTML = `
                <td><input class="emp-name-input" value="${m.name}" onchange="updateMember(${g.id}, ${m.id}, 'name', this.value)"></td>
                ${pointsHTML}
                <td class="stat-highlight">$ ${finalPayout.toFixed(2)}</td>
                <td class="no-export">
                    <div class="action-controls">
                        ${g.splitMode === 'points' ? `<button onclick="toggleExpand(${m.id})">${isExpanded ? 'Hide' : 'Exp'}</button>` : ''}
                        <button class="btn-remove" onclick="removeMember(${g.id}, ${m.id})">X</button>
                    </div>
                </td>
            `;
            tbody.appendChild(tr);

            if (isExpanded && g.splitMode === 'points') {
                const trTasks = document.createElement('tr');
                trTasks.className = 'tasks-row active';
                trTasks.innerHTML = `
                    <td colspan="5">
                        <div class="tasks-container">
                            <div class="member-settings no-export">
                                <label>Passive Bonus:</label>
                                <div class="perc-edit-wrapper">
                                    <input type="number" value="${m.bonus}" onchange="updateMember(${g.id}, ${m.id}, 'bonus', Number(this.value))">
                                    <span>%</span>
                                </div>
                            </div>
                            <div class="tasks-list">
                                ${m.tasks.map(t => `<div class="task-item"><span>${t.name}</span><strong>${t.score}</strong><button class="btn-remove no-export" onclick="removeTask(${g.id}, ${m.id}, ${t.id})">✖</button></div>`).join('')}
                            </div>
                            <div class="task-add-form no-export">
                                <input type="text" id="tn-${m.id}" placeholder="Task name" style="flex:1">
                                <input type="number" id="ts-${m.id}" placeholder="Pts" style="width:60px">
                                <button onclick="addTask(${g.id}, ${m.id}, document.getElementById('tn-${m.id}').value, document.getElementById('ts-${m.id}').value)">Log It</button>
                            </div>
                        </div>
                    </td>
                `;
                tbody.appendChild(trTasks);
            }
        });
    });
}

function toggleExpand(mid) {
    if (expandedMembers.has(mid)) expandedMembers.delete(mid);
    else expandedMembers.add(mid);
    render();
}

publishBtn.addEventListener('click', async () => {
    const url = webhookUrlInput.value.trim();
    if (!url) return alert("Missing Webhook URL");

    // Set timestamp
    const now = new Date();
    exportTimestamp.textContent = now.toLocaleDateString() + ' ' + now.toLocaleTimeString();

    publishBtn.textContent = 'Generating Image...';
    captureArea.classList.add('exporting');

    try {
        const canvas = await html2canvas(captureArea, {
            backgroundColor: '#404258',
            scale: 2,
            logging: false,
            useCORS: true
        });

        captureArea.classList.remove('exporting');

        canvas.toBlob(async (blob) => {
            const formData = new FormData();
            formData.append('payload_json', JSON.stringify({
                username: "Delta Tracker",
                content: "@here"
            }));
            formData.append('file', blob, 'report.png');

            const res = await fetch(url, { method: 'POST', body: formData });
            if (res.ok) {
                publishBtn.textContent = 'Sent!';
                setTimeout(() => publishBtn.textContent = 'Publish Content', 2000);
            } else {
                alert("Error sending to Discord.");
                publishBtn.textContent = 'Publish Content';
            }
        }, 'image/png');

    } catch (e) {
        console.error(e);
        captureArea.classList.remove('exporting');
        alert("Error generating image.");
        publishBtn.textContent = 'Publish Content';
    }
});

window.updateGroup = updateGroup;
window.removeGroup = removeGroup;
window.addMember = addMember;
window.removeMember = removeMember;
window.updateMember = updateMember;
window.addTask = addTask;
window.removeTask = removeTask;
window.toggleExpand = toggleExpand;
