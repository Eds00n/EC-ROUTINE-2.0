const express = require('express');
const cors = require('cors');
const fs = require('fs').promises;
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const axios = require('axios');

const app = express();
const PORT = 3000;
const JWT_SECRET = 'seu-secret-key-aqui-mude-em-producao';

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('.'));

// Rotas para páginas (evitar "Cannot GET /dashboard")
app.get('/dashboard', (req, res) => res.sendFile(path.join(__dirname, 'dashboard.html')));
app.get('/create', (req, res) => res.sendFile(path.join(__dirname, 'create.html')));
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));

// Caminho para o arquivo de dados
const DATA_DIR = path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const ROUTINES_FILE = path.join(DATA_DIR, 'routines.json');

// Garantir que o diretório de dados existe
async function ensureDataDir() {
    try {
        await fs.mkdir(DATA_DIR, { recursive: true });
        
        // Criar arquivos se não existirem
        try {
            await fs.access(USERS_FILE);
        } catch {
            await fs.writeFile(USERS_FILE, JSON.stringify([], null, 2));
        }
        
        try {
            await fs.access(ROUTINES_FILE);
        } catch {
            await fs.writeFile(ROUTINES_FILE, JSON.stringify([], null, 2));
        }
    } catch (error) {
        console.error('Erro ao criar diretório de dados:', error);
    }
}

// Funções auxiliares para ler/escrever dados
async function readUsers() {
    try {
        const data = await fs.readFile(USERS_FILE, 'utf8');
        return JSON.parse(data);
    } catch (error) {
        return [];
    }
}

async function writeUsers(users) {
    await fs.writeFile(USERS_FILE, JSON.stringify(users, null, 2));
}

async function readRoutines() {
    try {
        const data = await fs.readFile(ROUTINES_FILE, 'utf8');
        return JSON.parse(data);
    } catch (error) {
        return [];
    }
}

async function writeRoutines(routines) {
    await fs.writeFile(ROUTINES_FILE, JSON.stringify(routines, null, 2));
}

// Calcular progresso de uma rotina
function calculateProgress(routine) {
    if (!routine.tasks || routine.tasks.length === 0) {
        return 0;
    }
    const completedTasks = routine.tasks.filter(t => t.completed).length;
    return Math.round((completedTasks / routine.tasks.length) * 100);
}

// Middleware de autenticação
function authenticateToken(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) {
        return res.status(401).json({ error: 'Token não fornecido' });
    }

    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) {
            return res.status(403).json({ error: 'Token inválido' });
        }
        req.user = user;
        next();
    });
}

// ==================== ROTAS DE AUTENTICAÇÃO ====================

// Registrar novo usuário
app.post('/api/register', async (req, res) => {
    try {
        const { name, email, password } = req.body;

        if (!name || !email || !password) {
            return res.status(400).json({ error: 'Todos os campos são obrigatórios' });
        }

        const users = await readUsers();

        // Verificar se o email já existe
        if (users.find(u => u.email === email)) {
            return res.status(400).json({ error: 'Email já cadastrado' });
        }

        // Hash da senha
        const hashedPassword = await bcrypt.hash(password, 10);

        // Criar novo usuário
        const newUser = {
            id: Date.now().toString(),
            name,
            email,
            password: hashedPassword,
            createdAt: new Date().toISOString()
        };

        users.push(newUser);
        await writeUsers(users);

        // Gerar token JWT
        const token = jwt.sign(
            { id: newUser.id, email: newUser.email },
            JWT_SECRET,
            { expiresIn: '7d' }
        );

        res.status(201).json({
            message: 'Usuário criado com sucesso',
            token,
            user: {
                id: newUser.id,
                name: newUser.name,
                email: newUser.email
            }
        });
    } catch (error) {
        console.error('Erro ao registrar usuário:', error);
        res.status(500).json({ error: 'Erro ao registrar usuário' });
    }
});

// Login
app.post('/api/login', async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({ error: 'Email e senha são obrigatórios' });
        }

        const users = await readUsers();
        const user = users.find(u => u.email === email);

        if (!user) {
            return res.status(401).json({ error: 'Email ou senha incorretos' });
        }

        // Verificar senha
        const validPassword = await bcrypt.compare(password, user.password);

        if (!validPassword) {
            return res.status(401).json({ error: 'Email ou senha incorretos' });
        }

        // Gerar token JWT
        const token = jwt.sign(
            { id: user.id, email: user.email },
            JWT_SECRET,
            { expiresIn: '7d' }
        );

        res.json({
            message: 'Login realizado com sucesso',
            token,
            user: {
                id: user.id,
                name: user.name,
                email: user.email
            }
        });
    } catch (error) {
        console.error('Erro ao fazer login:', error);
        res.status(500).json({ error: 'Erro ao fazer login' });
    }
});

// Login com Google
app.post('/api/auth/google', async (req, res) => {
    try {
        const { token: googleToken } = req.body;

        if (!googleToken) {
            return res.status(400).json({ error: 'Token do Google é obrigatório' });
        }

        // Verificar token com Google (pode ser JWT do Identity Services ou Access Token)
        try {
            let googleResponse;
            
            // Tentar como JWT primeiro (Google Identity Services)
            try {
                // Decodificar JWT sem verificar (apenas para obter dados)
                const decoded = jwt.decode(googleToken);
                
                if (decoded && decoded.email) {
                    // É um JWT do Google Identity Services
                    googleResponse = { data: decoded };
                } else {
                    throw new Error('Não é JWT válido');
                }
            } catch (jwtError) {
                // Se não for JWT, tentar como Access Token
                googleResponse = await axios.get(
                    `https://www.googleapis.com/oauth2/v3/userinfo`,
                    {
                        headers: {
                            Authorization: `Bearer ${googleToken}`
                        }
                    }
                );
            }

            const userData = googleResponse.data;
            const googleId = userData.sub || userData.id || Date.now().toString();
            const email = userData.email;
            const name = userData.name || userData.given_name + ' ' + (userData.family_name || '') || email.split('@')[0];
            const picture = userData.picture || '';

            if (!email) {
                return res.status(400).json({ error: 'Não foi possível obter email do Google' });
            }

            const users = await readUsers();
            let user = users.find(u => u.email === email);

            // Se usuário não existe, criar novo
            if (!user) {
                user = {
                    id: Date.now().toString(),
                    name: name.trim(),
                    email,
                    googleId,
                    picture: picture || '',
                    password: null, // Usuários Google não têm senha
                    createdAt: new Date().toISOString()
                };

                users.push(user);
                await writeUsers(users);
            } else {
                // Atualizar dados do Google se necessário
                if (!user.googleId) {
                    user.googleId = googleId;
                }
                if (picture && !user.picture) {
                    user.picture = picture;
                }
                if (name && (!user.name || user.name === email.split('@')[0])) {
                    user.name = name.trim();
                }
                const userIndex = users.findIndex(u => u.id === user.id);
                users[userIndex] = user;
                await writeUsers(users);
            }

            // Gerar token JWT
            const token = jwt.sign(
                { id: user.id, email: user.email },
                JWT_SECRET,
                { expiresIn: '7d' }
            );

            res.json({
                message: 'Login com Google realizado com sucesso',
                token,
                user: {
                    id: user.id,
                    name: user.name,
                    email: user.email,
                    picture: user.picture || ''
                }
            });
        } catch (googleError) {
            console.error('Erro ao verificar token do Google:', googleError);
            return res.status(401).json({ 
                error: 'Token do Google inválido ou expirado',
                details: googleError.message 
            });
        }
    } catch (error) {
        console.error('Erro ao fazer login com Google:', error);
        res.status(500).json({ error: 'Erro ao fazer login com Google' });
    }
});

// Verificar token (usado para manter sessão)
app.get('/api/verify', authenticateToken, async (req, res) => {
    try {
        const users = await readUsers();
        const user = users.find(u => u.id === req.user.id);

        if (!user) {
            return res.status(404).json({ error: 'Usuário não encontrado' });
        }

        res.json({
            user: {
                id: user.id,
                name: user.name,
                email: user.email
            }
        });
    } catch (error) {
        console.error('Erro ao verificar token:', error);
        res.status(500).json({ error: 'Erro ao verificar token' });
    }
});

// ==================== ROTAS DE ROTINAS ====================

// Obter todas as rotinas do usuário
app.get('/api/routines', authenticateToken, async (req, res) => {
    try {
        const routines = await readRoutines();
        const userRoutines = routines.filter(r => r.userId === req.user.id);
        // Calcular progresso para cada rotina
        const routinesWithProgress = userRoutines.map(routine => ({
            ...routine,
            progress: calculateProgress(routine)
        }));
        res.json(routinesWithProgress);
    } catch (error) {
        console.error('Erro ao buscar rotinas:', error);
        res.status(500).json({ error: 'Erro ao buscar rotinas' });
    }
});

// Criar nova rotina
app.post('/api/routines', authenticateToken, async (req, res) => {
    try {
        const { title, description, tasks, schedule, planType, objectives, reasons, bulletType, context, tags } = req.body;

        if (!title) {
            return res.status(400).json({ error: 'Título é obrigatório' });
        }

        const routines = await readRoutines();

        const newRoutine = {
            id: Date.now().toString(),
            userId: req.user.id,
            title,
            description: description || '',
            tasks: tasks || [],
            schedule: schedule || {},
            planType: planType || 'daily',
            objectives: objectives || '',
            reasons: reasons || '',
            bulletType: bulletType || 'task',
            ...(context !== undefined && { context: context || '' }),
            ...(tags !== undefined && { tags: Array.isArray(tags) ? tags : [] }),
            checkIns: [], // Array de datas ISO (YYYY-MM-DD) quando a rotina foi completada
            completed: false,
            progress: calculateProgress({ tasks: tasks || [] }),
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
        };

        routines.push(newRoutine);
        await writeRoutines(routines);

        res.status(201).json(newRoutine);
    } catch (error) {
        console.error('Erro ao criar rotina:', error);
        res.status(500).json({ error: 'Erro ao criar rotina' });
    }
});

// Atualizar rotina
app.put('/api/routines/:id', authenticateToken, async (req, res) => {
    try {
        const { id } = req.params;
        const { title, description, tasks, schedule, completed, planType, objectives, reasons, bulletType, context, tags } = req.body;

        const routines = await readRoutines();
        const routineIndex = routines.findIndex(
            r => r.id === id && r.userId === req.user.id
        );

        if (routineIndex === -1) {
            return res.status(404).json({ error: 'Rotina não encontrada' });
        }

        const updatedRoutine = {
            ...routines[routineIndex],
            ...(title && { title }),
            ...(description !== undefined && { description }),
            ...(tasks && { tasks }),
            ...(schedule && { schedule }),
            ...(completed !== undefined && { completed }),
            ...(planType !== undefined && { planType: planType || 'daily' }),
            ...(objectives !== undefined && { objectives: objectives || '' }),
            ...(reasons !== undefined && { reasons: reasons || '' }),
            ...(bulletType !== undefined && { bulletType: bulletType || 'task' }),
            ...(context !== undefined && { context: context || '' }),
            ...(tags !== undefined && { tags: Array.isArray(tags) ? tags : [] }),
            checkIns: routines[routineIndex].checkIns || [], // Manter checkIns existentes
            updatedAt: new Date().toISOString()
        };

        // Recalcular progresso
        updatedRoutine.progress = calculateProgress(updatedRoutine);

        routines[routineIndex] = updatedRoutine;
        await writeRoutines(routines);

        res.json(updatedRoutine);
    } catch (error) {
        console.error('Erro ao atualizar rotina:', error);
        res.status(500).json({ error: 'Erro ao atualizar rotina' });
    }
});

// Deletar rotina
app.delete('/api/routines/:id', authenticateToken, async (req, res) => {
    try {
        const { id } = req.params;

        const routines = await readRoutines();
        const routineIndex = routines.findIndex(
            r => r.id === id && r.userId === req.user.id
        );

        if (routineIndex === -1) {
            return res.status(404).json({ error: 'Rotina não encontrada' });
        }

        routines.splice(routineIndex, 1);
        await writeRoutines(routines);

        res.json({ message: 'Rotina deletada com sucesso' });
    } catch (error) {
        console.error('Erro ao deletar rotina:', error);
        res.status(500).json({ error: 'Erro ao deletar rotina' });
    }
});

// Marcar check-in (dia completo)
app.post('/api/routines/:id/checkin', authenticateToken, async (req, res) => {
    try {
        const { id } = req.params;
        const { date } = req.body; // Data no formato YYYY-MM-DD (opcional, usa hoje se não fornecido)

        const routines = await readRoutines();
        const routineIndex = routines.findIndex(
            r => r.id === id && r.userId === req.user.id
        );

        if (routineIndex === -1) {
            return res.status(404).json({ error: 'Rotina não encontrada' });
        }

        // Usar data fornecida ou hoje
        const checkInDate = date || new Date().toISOString().split('T')[0];
        
        // Garantir que checkIns existe
        if (!routines[routineIndex].checkIns) {
            routines[routineIndex].checkIns = [];
        }

        // Adicionar check-in se não existir
        if (!routines[routineIndex].checkIns.includes(checkInDate)) {
            routines[routineIndex].checkIns.push(checkInDate);
            routines[routineIndex].checkIns.sort(); // Ordenar datas
            routines[routineIndex].updatedAt = new Date().toISOString();
            await writeRoutines(routines);
        }

        res.json({
            message: 'Check-in registrado com sucesso',
            checkIns: routines[routineIndex].checkIns
        });
    } catch (error) {
        console.error('Erro ao registrar check-in:', error);
        res.status(500).json({ error: 'Erro ao registrar check-in' });
    }
});

// ==================== ROTAS DE TAREFAS ====================

// Adicionar tarefa a uma rotina
app.post('/api/routines/:id/tasks', authenticateToken, async (req, res) => {
    try {
        const { id } = req.params;
        const { text } = req.body;

        if (!text || !text.trim()) {
            return res.status(400).json({ error: 'Texto da tarefa é obrigatório' });
        }

        const routines = await readRoutines();
        const routineIndex = routines.findIndex(
            r => r.id === id && r.userId === req.user.id
        );

        if (routineIndex === -1) {
            return res.status(404).json({ error: 'Rotina não encontrada' });
        }

        const newTask = {
            id: Date.now().toString(),
            text: text.trim(),
            completed: false,
            createdAt: new Date().toISOString()
        };

        if (!routines[routineIndex].tasks) {
            routines[routineIndex].tasks = [];
        }
        routines[routineIndex].tasks.push(newTask);
        routines[routineIndex].progress = calculateProgress(routines[routineIndex]);
        routines[routineIndex].updatedAt = new Date().toISOString();

        await writeRoutines(routines);

        res.status(201).json(newTask);
    } catch (error) {
        console.error('Erro ao adicionar tarefa:', error);
        res.status(500).json({ error: 'Erro ao adicionar tarefa' });
    }
});

// Atualizar tarefa
app.put('/api/routines/:id/tasks/:taskId', authenticateToken, async (req, res) => {
    try {
        const { id, taskId } = req.params;
        const { text, completed, annotation, annotationDate, annotationsByDate } = req.body;

        const routines = await readRoutines();
        const routineIndex = routines.findIndex(
            r => r.id === id && r.userId === req.user.id
        );

        if (routineIndex === -1) {
            return res.status(404).json({ error: 'Rotina não encontrada' });
        }

        const taskIndex = routines[routineIndex].tasks.findIndex(t => t.id === taskId);
        if (taskIndex === -1) {
            return res.status(404).json({ error: 'Tarefa não encontrada' });
        }

        if (text !== undefined) {
            routines[routineIndex].tasks[taskIndex].text = text.trim();
        }
        if (completed !== undefined) {
            routines[routineIndex].tasks[taskIndex].completed = completed;
        }
        if (annotation !== undefined) {
            const ann = annotation && typeof annotation === 'object'
                ? { type: annotation.type || '', data: annotation.data != null ? annotation.data : '' }
                : null;
            routines[routineIndex].tasks[taskIndex].annotation = ann;
            if (annotationDate && typeof annotationDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(annotationDate)) {
                const task = routines[routineIndex].tasks[taskIndex];
                if (!task.annotationsByDate || typeof task.annotationsByDate !== 'object') task.annotationsByDate = {};
                task.annotationsByDate[annotationDate] = ann;
            }
        }
        if (annotationsByDate !== undefined && annotationsByDate !== null && typeof annotationsByDate === 'object') {
            routines[routineIndex].tasks[taskIndex].annotationsByDate = annotationsByDate;
        }

        routines[routineIndex].progress = calculateProgress(routines[routineIndex]);
        routines[routineIndex].updatedAt = new Date().toISOString();

        await writeRoutines(routines);

        res.json(routines[routineIndex].tasks[taskIndex]);
    } catch (error) {
        console.error('Erro ao atualizar tarefa:', error);
        res.status(500).json({ error: 'Erro ao atualizar tarefa' });
    }
});

// Deletar tarefa
app.delete('/api/routines/:id/tasks/:taskId', authenticateToken, async (req, res) => {
    try {
        const { id, taskId } = req.params;

        const routines = await readRoutines();
        const routineIndex = routines.findIndex(
            r => r.id === id && r.userId === req.user.id
        );

        if (routineIndex === -1) {
            return res.status(404).json({ error: 'Rotina não encontrada' });
        }

        const taskIndex = routines[routineIndex].tasks.findIndex(t => t.id === taskId);
        if (taskIndex === -1) {
            return res.status(404).json({ error: 'Tarefa não encontrada' });
        }

        routines[routineIndex].tasks.splice(taskIndex, 1);
        routines[routineIndex].progress = calculateProgress(routines[routineIndex]);
        routines[routineIndex].updatedAt = new Date().toISOString();

        await writeRoutines(routines);

        res.json({ message: 'Tarefa deletada com sucesso' });
    } catch (error) {
        console.error('Erro ao deletar tarefa:', error);
        res.status(500).json({ error: 'Erro ao deletar tarefa' });
    }
});

// Inicializar servidor
async function startServer() {
    await ensureDataDir();
    
    app.listen(PORT, () => {
        console.log(`🚀 Servidor rodando em http://localhost:${PORT}`);
        console.log(`📁 Dados armazenados em: ${DATA_DIR}`);
    });
}

startServer().catch(console.error);
