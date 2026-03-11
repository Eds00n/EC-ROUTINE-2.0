// Configuração da API
const API_URL = 'http://localhost:3000/api';

let currentRoutine = null;

// Carregar dados ao iniciar
document.addEventListener('DOMContentLoaded', async () => {
    // Carregar nome do usuário
    const usernameElement = document.getElementById('username');
    const userName = localStorage.getItem('userName') || 'DESENVOLVEDOR';
    usernameElement.textContent = userName.toUpperCase();

    // Obter ID da rotina da URL
    const urlParams = new URLSearchParams(window.location.search);
    const routineId = urlParams.get('id');

    if (!routineId) {
        alert('Rotina não encontrada');
        window.location.href = 'dashboard.html';
        return;
    }

    // Carregar rotina
    await loadRoutine(routineId);

    // Configurar event listeners
    setupEventListeners();
});

// Configurar event listeners
function setupEventListeners() {
    // Botão de adicionar tarefa
    const addTaskBtn = document.getElementById('addTaskBtn');
    addTaskBtn.addEventListener('click', showAddTaskInput);

    // Botão de editar
    const editBtn = document.getElementById('editBtn');
    editBtn.addEventListener('click', () => {
        window.location.href = `create.html?edit=${currentRoutine.id}`;
    });

    // Botão de deletar
    const deleteBtn = document.getElementById('deleteBtn');
    deleteBtn.addEventListener('click', deleteRoutine);

    // Sem horário fixo: V = tarefa completa, × = tarefa incompleta (hoje)
    const btnComplete = document.getElementById('btnTaskCompleteDetail');
    const btnIncomplete = document.getElementById('btnTaskIncompleteDetail');
    if (btnComplete) btnComplete.addEventListener('click', markRoutineCompleteToday);
    if (btnIncomplete) btnIncomplete.addEventListener('click', markRoutineIncompleteToday);
}

// Marcar rotina como completa hoje (botão V na página de detalhe)
async function markRoutineCompleteToday() {
    if (!currentRoutine) return;
    const today = new Date().toISOString().split('T')[0];
    let needsSave = false;
    if (currentRoutine.tasks) {
        currentRoutine.tasks.forEach(task => {
            if (!task.completedDates) task.completedDates = [];
            if (!task.completedDates.includes(today)) {
                task.completedDates.push(today);
                task.completedDates.sort();
                needsSave = true;
            }
        });
        currentRoutine.tasks.forEach(t => { t.completed = true; });
    }
    if (!currentRoutine.checkIns) currentRoutine.checkIns = [];
    if (!currentRoutine.checkIns.includes(today)) {
        currentRoutine.checkIns.push(today);
        currentRoutine.checkIns.sort();
        needsSave = true;
    }
    if (needsSave) await saveRoutine();
    renderRoutine();
    showSaveSuccessMessage();
    setRoutineCompleteAnsweredToday(currentRoutine.id);
    hideCompleteQuestionBlock();
}

// Marcar rotina como incompleta hoje (botão × na página de detalhe)
async function markRoutineIncompleteToday() {
    if (!currentRoutine) return;
    const today = new Date().toISOString().split('T')[0];
    let needsSave = false;
    if (currentRoutine.tasks) {
        currentRoutine.tasks.forEach(task => {
            if (task.completedDates && task.completedDates.includes(today)) {
                task.completedDates = task.completedDates.filter(d => d !== today);
                task.completed = false;
                needsSave = true;
            }
        });
    }
    if (currentRoutine.checkIns && currentRoutine.checkIns.includes(today)) {
        currentRoutine.checkIns = currentRoutine.checkIns.filter(d => d !== today);
        needsSave = true;
    }
    if (needsSave) await saveRoutine();
    renderRoutine();
    showSaveSuccessMessage();
    setRoutineCompleteAnsweredToday(currentRoutine.id);
    hideCompleteQuestionBlock();
}

// Pergunta "TAREFA COMPLETA?" aparece só uma vez por dia (por rotina)
function getRoutineCompleteAnsweredKey(routineId) {
    const today = new Date().toISOString().split('T')[0];
    return `routineCompleteAnswered_${routineId}_${today}`;
}

function hasRoutineCompleteAnsweredToday(routineId) {
    return !!localStorage.getItem(getRoutineCompleteAnsweredKey(routineId));
}

function setRoutineCompleteAnsweredToday(routineId) {
    localStorage.setItem(getRoutineCompleteAnsweredKey(routineId), '1');
}

// Esconder a pergunta "TAREFA COMPLETA?" após o usuário responder (✓ ou ✗), com transição
function hideCompleteQuestionBlock() {
    const block = document.getElementById('routineCompleteBlock');
    if (!block) return;
    block.classList.add('routine-complete-block--hiding');
    setTimeout(() => {
        block.style.display = 'none';
        block.classList.remove('routine-complete-block--hiding');
    }, 350);
}

// Mensagem de sucesso ao salvar (toast estilizado); some ao clicar
function showSaveSuccessMessage() {
    const toast = document.getElementById('saveToast');
    if (!toast) return;
    toast.classList.remove('save-toast--visible', 'save-toast--hiding');
    clearTimeout(toast._hideTimeout);
    requestAnimationFrame(() => {
        toast.classList.add('save-toast--visible');
    });
    toast._hideTimeout = setTimeout(hideSaveSuccessMessage, 2500);
    toast.onclick = hideSaveSuccessMessage;
}

function hideSaveSuccessMessage() {
    const toast = document.getElementById('saveToast');
    if (!toast) return;
    clearTimeout(toast._hideTimeout);
    toast.onclick = null;
    toast.classList.add('save-toast--hiding');
    setTimeout(() => {
        toast.classList.remove('save-toast--visible', 'save-toast--hiding');
    }, 300);
}

// Carregar rotina
async function loadRoutine(routineId) {
    const token = localStorage.getItem('token');
    let routine = null;

    if (token) {
        try {
            const routines = await apiRequest('/routines');
            routine = routines.find(r => r.id === routineId);
        } catch (error) {
            console.log('Servidor não disponível, carregando localmente');
        }
    }

    // Modo offline: carregar do localStorage
    if (!routine) {
        const routines = JSON.parse(localStorage.getItem('localRoutines') || '[]');
        routine = routines.find(r => r.id === routineId);
    }

    if (!routine) {
        alert('Rotina não encontrada');
        window.location.href = 'dashboard.html';
        return;
    }

    currentRoutine = routine;
    renderRoutine();
}

// Compatibilidade: emoji antigo -> fallback Lucide
function getLucideIconName(icon) {
    if (!icon || typeof icon !== 'string') return 'clipboard-list';
    const trimmed = icon.trim();
    if (!trimmed) return 'clipboard-list';
    if (trimmed.length <= 2 || /[^\w-]/.test(trimmed)) return 'clipboard-list';
    return trimmed;
}

// Renderizar rotina
function renderRoutine() {
    if (!currentRoutine) return;

    // Título e ícone da categoria (Lucide)
    document.getElementById('routineTitle').textContent = currentRoutine.title;
    const iconEl = document.getElementById('routineIcon');
    if (iconEl) {
        const iconName = getLucideIconName(currentRoutine.category?.icon);
        iconEl.innerHTML = '<i data-lucide="' + escapeHtml(iconName) + '"></i>';
        const lucideLib = typeof lucide !== 'undefined' ? lucide : (typeof Lucide !== 'undefined' ? Lucide : null);
        if (lucideLib && lucideLib.createIcons) {
            lucideLib.createIcons();
        }
    }

    // Descrição
    const descriptionEl = document.getElementById('routineDescription');
    if (currentRoutine.description) {
        descriptionEl.textContent = currentRoutine.description;
        descriptionEl.style.display = 'block';
    } else {
        descriptionEl.style.display = 'none';
    }

    // Data e hora
    const dateEl = document.getElementById('routineDate');
    const timeEl = document.getElementById('routineTime');
    
    if (currentRoutine.schedule?.date) {
        const date = new Date(currentRoutine.schedule.date);
        dateEl.textContent = date.toLocaleDateString('pt-BR');
    } else {
        dateEl.textContent = 'Não definida';
    }

    if (currentRoutine.schedule?.time) {
        timeEl.textContent = currentRoutine.schedule.time;
    } else {
        timeEl.textContent = 'Não definido';
    }

    // Tipo de planejamento e repetição (semanal/mensal)
    const planType = currentRoutine.planType || 'daily';
    const planLabels = { daily: 'Dia', weekly: 'Semana', monthly: 'Mensal' };
    let planText = planLabels[planType] || 'Dia';
    const s = currentRoutine.schedule || {};
    if (s.weekDays && s.weekDays.length) {
        const dayNames = { 0: 'Dom', 1: 'Seg', 2: 'Ter', 3: 'Qua', 4: 'Qui', 5: 'Sex', 6: 'Sáb' };
        planText += ' · ' + s.weekDays.sort((a, b) => a - b).map(d => dayNames[d]).join(', ');
    }
    if (planType === 'monthly' && s.monthlyType) {
        if (s.monthlyType === 'dayOfMonth' && s.dayOfMonth) {
            planText += ' · Todo dia ' + s.dayOfMonth;
        }
        if (s.monthlyType === 'weekOfMonth' && (s.weekOfMonth != null || s.dayOfWeek != null)) {
            const ord = s.weekOfMonth === 'last' ? 'última' : (s.weekOfMonth + 'ª');
            const dayNames = { 0: 'domingo', 1: 'segunda', 2: 'terça', 3: 'quarta', 4: 'quinta', 5: 'sexta', 6: 'sábado' };
            planText += ' · Toda ' + ord + ' ' + (dayNames[s.dayOfWeek] || '');
        }
    }
    const planTypeEl = document.getElementById('routinePlanType');
    if (planTypeEl) planTypeEl.textContent = planText;

    // Sem horário fixo: mostrar pergunta TAREFA COMPLETA? só em dias selecionados e só uma vez no dia (por rotina)
    const noFixedTime = !currentRoutine.schedule || !currentRoutine.schedule.time;
    const weekDays = currentRoutine.schedule && currentRoutine.schedule.weekDays;
    const todayIsSelected = !weekDays || !weekDays.length || weekDays.indexOf(new Date().getDay()) !== -1;
    const alreadyAnsweredToday = hasRoutineCompleteAnsweredToday(currentRoutine.id);
    const completeBlock = document.getElementById('routineCompleteBlock');
    if (completeBlock) completeBlock.style.display = (noFixedTime && todayIsSelected && !alreadyAnsweredToday) ? 'block' : 'none';

    // Objetivos e motivos (mostrar só se preenchidos)
    const objectives = (currentRoutine.objectives || '').trim();
    const reasons = (currentRoutine.reasons || '').trim();
    const objectivesSection = document.getElementById('routineObjectivesSection');
    const reasonsSection = document.getElementById('routineReasonsSection');
    const objectivesEl = document.getElementById('routineObjectives');
    const reasonsEl = document.getElementById('routineReasons');
    if (objectivesSection && objectivesEl) {
        objectivesEl.textContent = objectives || '';
        objectivesSection.style.display = objectives ? 'block' : 'none';
    }
    if (reasonsSection && reasonsEl) {
        reasonsEl.textContent = reasons || '';
        reasonsSection.style.display = reasons ? 'block' : 'none';
    }

    // Progresso
    const progress = calculateProgress(currentRoutine);
    document.getElementById('progressPercent').textContent = `${progress}%`;
    document.getElementById('progressFill').style.width = `${progress}%`;

    // Tarefas
    renderTasks();
}

// Renderizar tarefas
function renderTasks() {
    const taskList = document.getElementById('taskList');
    
    if (!currentRoutine.tasks || currentRoutine.tasks.length === 0) {
        taskList.innerHTML = '<p style="color: #666; text-align: center; padding: 20px;">Nenhuma tarefa adicionada ainda</p>';
        return;
    }

    taskList.innerHTML = currentRoutine.tasks.map(task => {
        const dates = task.completedDates || [];
        const datesFormatted = dates.map(d => {
            const date = new Date(d + 'T12:00:00');
            return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' });
        }).slice(-5).reverse();
        const datesHtml = datesFormatted.length > 0
            ? `<div class="task-completed-dates" title="Datas de conclusão: ${datesFormatted.join(', ')}">📅 ${datesFormatted.join(', ')}</div>`
            : '';
        return `
        <div class="task-item ${task.completed ? 'completed' : ''}" data-task-id="${task.id}">
            <div class="task-checkbox ${task.completed ? 'checked' : ''}" data-task-id="${task.id}"></div>
            <div class="task-content">
                <span class="task-text">${escapeHtml(task.text)}</span>
                ${datesHtml}
            </div>
            <button class="task-delete" data-task-id="${task.id}">×</button>
        </div>
        `;
    }).join('');

    // Adicionar event listeners
    document.querySelectorAll('.task-checkbox').forEach(checkbox => {
        checkbox.addEventListener('click', (e) => {
            const taskId = e.target.dataset.taskId;
            toggleTask(taskId);
        });
    });

    document.querySelectorAll('.task-delete').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const taskId = e.target.dataset.taskId;
            deleteTask(taskId);
        });
    });
}

// Calcular progresso
function calculateProgress(routine) {
    if (!routine.tasks || routine.tasks.length === 0) {
        return 0;
    }
    const completedTasks = routine.tasks.filter(t => t.completed).length;
    return Math.round((completedTasks / routine.tasks.length) * 100);
}

// Mostrar input para adicionar tarefa
function showAddTaskInput() {
    const taskList = document.getElementById('taskList');
    const inputHTML = `
        <div class="task-input-container" id="taskInputContainer">
            <input type="text" class="task-input" id="newTaskInput" placeholder="Digite a tarefa...">
            <button class="task-input-btn" id="saveTaskBtn">Salvar</button>
            <button class="task-input-btn cancel" id="cancelTaskBtn">Cancelar</button>
        </div>
    `;
    taskList.insertAdjacentHTML('beforeend', inputHTML);

    const input = document.getElementById('newTaskInput');
    input.focus();

    document.getElementById('saveTaskBtn').addEventListener('click', saveNewTask);
    document.getElementById('cancelTaskBtn').addEventListener('click', () => {
        document.getElementById('taskInputContainer').remove();
    });

    input.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            saveNewTask();
        }
    });
}

// Salvar nova tarefa
async function saveNewTask() {
    const input = document.getElementById('newTaskInput');
    const text = input.value.trim();

    if (!text) {
        alert('Por favor, digite uma tarefa');
        return;
    }

    const newTask = {
        id: Date.now().toString(),
        text: text,
        completed: false,
        completedDates: [],
        createdAt: new Date().toISOString()
    };

    if (!currentRoutine.tasks) {
        currentRoutine.tasks = [];
    }
    currentRoutine.tasks.push(newTask);

    await saveRoutine();
    renderRoutine();
}

// Alternar tarefa (marcar/desmarcar)
async function toggleTask(taskId) {
    const task = currentRoutine.tasks.find(t => t.id === taskId);
    if (task) {
        const today = new Date().toISOString().split('T')[0];
        
        if (!task.completedDates) {
            task.completedDates = [];
        }
        
        task.completed = !task.completed;
        
        if (task.completed) {
            if (!task.completedDates.includes(today)) {
                task.completedDates.push(today);
                task.completedDates.sort();
            }
        } else {
            task.completedDates = task.completedDates.filter(d => d !== today);
        }
        
        await saveRoutine();
        
        // Verificar se todas as tarefas foram completadas para marcar check-in
        checkAndMarkCheckIn();
        
        renderRoutine();
    }
}

// Verificar e marcar check-in se todas as tarefas estiverem completas
async function checkAndMarkCheckIn() {
    if (!currentRoutine.tasks || currentRoutine.tasks.length === 0) {
        return;
    }
    
    const allCompleted = currentRoutine.tasks.every(t => t.completed);
    if (allCompleted) {
        const today = new Date().toISOString().split('T')[0];
        let needsSave = false;
        
        // Garantir que todas as tarefas tenham hoje em completedDates
        currentRoutine.tasks.forEach(task => {
            if (!task.completedDates) task.completedDates = [];
            if (!task.completedDates.includes(today)) {
                task.completedDates.push(today);
                task.completedDates.sort();
                needsSave = true;
            }
        });
        
        // Manter checkIns da rotina para compatibilidade (heatmap usa task.completedDates)
        if (!currentRoutine.checkIns) {
            currentRoutine.checkIns = [];
        }
        if (!currentRoutine.checkIns.includes(today)) {
            currentRoutine.checkIns.push(today);
            currentRoutine.checkIns.sort();
            needsSave = true;
        }
        
        if (needsSave) {
            const token = localStorage.getItem('token');
            if (token) {
                try {
                    await apiRequest(`/routines/${currentRoutine.id}/checkin`, {
                        method: 'POST',
                        body: JSON.stringify({ date: today })
                    });
                } catch (error) {
                    console.log('Erro ao salvar check-in no servidor, salvando localmente');
                }
            }
            await saveRoutine();
        }
    }
}

// Deletar tarefa
async function deleteTask(taskId) {
    if (!confirm('Tem certeza que deseja excluir esta tarefa?')) {
        return;
    }

    currentRoutine.tasks = currentRoutine.tasks.filter(t => t.id !== taskId);
    await saveRoutine();
    renderRoutine();
}

// Salvar rotina
async function saveRoutine() {
    // Recalcular progresso
    currentRoutine.progress = calculateProgress(currentRoutine);
    
    // Garantir que checkIns existe
    if (!currentRoutine.checkIns) {
        currentRoutine.checkIns = [];
    }

    const token = localStorage.getItem('token');

    if (token) {
        try {
            await apiRequest(`/routines/${currentRoutine.id}`, {
                method: 'PUT',
                body: JSON.stringify(currentRoutine)
            });
            return;
        } catch (error) {
            console.log('Servidor não disponível, salvando localmente');
        }
    }

    // Salvar no localStorage
    let routines = JSON.parse(localStorage.getItem('localRoutines') || '[]');
    const index = routines.findIndex(r => r.id === currentRoutine.id);
    if (index !== -1) {
        routines[index] = currentRoutine;
    } else {
        routines.push(currentRoutine);
    }
    localStorage.setItem('localRoutines', JSON.stringify(routines));
}

// Deletar rotina
async function deleteRoutine() {
    if (!confirm('Tem certeza que deseja excluir esta rotina? Todas as tarefas serão perdidas.')) {
        return;
    }

    const token = localStorage.getItem('token');

    if (token) {
        try {
            await apiRequest(`/routines/${currentRoutine.id}`, {
                method: 'DELETE'
            });
        } catch (error) {
            console.log('Servidor não disponível, removendo localmente');
        }
    }

    // Remover do localStorage
    let routines = JSON.parse(localStorage.getItem('localRoutines') || '[]');
    routines = routines.filter(r => r.id !== currentRoutine.id);
    localStorage.setItem('localRoutines', JSON.stringify(routines));

    window.location.href = 'dashboard.html';
}

// Função para fazer requisições à API
async function apiRequest(endpoint, options = {}) {
    try {
        const token = localStorage.getItem('token');
        const headers = {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
            ...options.headers
        };

        const response = await fetch(`${API_URL}${endpoint}`, {
            ...options,
            headers
        });

        let data;
        const contentType = response.headers.get('content-type');
        if (contentType && contentType.includes('application/json')) {
            data = await response.json();
        } else {
            const text = await response.text();
            throw new Error(text || 'Erro na requisição');
        }

        if (!response.ok) {
            throw new Error(data.error || 'Erro na requisição');
        }

        return data;
    } catch (error) {
        console.error('Erro na requisição:', error);
        throw error;
    }
}

// Função auxiliar para escapar HTML
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}
