import { db, auth, signInWithEmailAndPassword, signOut, onAuthStateChanged, setPersistence, browserLocalPersistence } from './firebase-config.js';
import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  orderBy,
  Timestamp
} from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";

// ==========================================================================
// Application State
// ==========================================================================
let allRestaurants = [];
let currentFilter = 'all'; // 'all' | 'pending' | 'visited'
let searchQuery = '';
let currentUserRole = null; // 'admin' | 'viewer' | null
let firestoreUnsubscribe = null;
const COLLECTION_NAME = 'restaurantes';

// Firestore collection where user roles are stored
const USERS_COLLECTION = 'usuarios';

// Preset category list to preserve ordering
const CATEGORIES_ORDER = [
  "🥙 Árabe",
  "🍺 Bar",
  "🌭 Cachorro-quente",
  "☕ Cafeteria",
  "🍗 Churrascaria",
  "🍰 Confeitaria",
  "🍔 Hamburgueria",
  "🍣 Japonês",
  "🍟 Lanchonete",
  "🌮 Mexicano",
  "🥟 Pastelaria",
  "🍕 Pizzaria",
  "🍝 Restaurante",
  "🍽️ Rodízio",
  "🥗 Saudável",
  "🍨 Sorveteria",
  "🍜 Outros"
];

// ==========================================================================
// DOM Elements Selection
// ==========================================================================
const containerGrouped = document.getElementById('restaurants-grouped-container');
const statTotal = document.getElementById('stat-total-count');
const statVisited = document.getElementById('stat-visited-count');
const statPending = document.getElementById('stat-pending-count');

const searchInput = document.getElementById('search-input');
const filterBtns = document.querySelectorAll('.filter-btn');

const modal = document.getElementById('restaurant-modal');
const modalTitle = document.getElementById('modal-title');
const form = document.getElementById('restaurant-form');
const btnOpenAddModal = document.getElementById('btn-open-add-modal');
const btnCloseModal = document.getElementById('btn-close-modal');
const btnCancelModal = document.getElementById('btn-cancel-modal');

const inputId = document.getElementById('restaurant-id');
const inputNome = document.getElementById('input-nome');
const categoryPillsContainer = document.getElementById('category-pills-container');
const inputInstaLugar = document.getElementById('input-instagram-lugar');
const inputInstaPrato = document.getElementById('input-instagram-prato');
const inputVisitado = document.getElementById('input-visitado');
const btnSaveText = document.getElementById('btn-save-text');

// Login Elements
const loginScreen = document.getElementById('login-screen');
const loginForm = document.getElementById('login-form');
const loginEmail = document.getElementById('login-email');
const loginPassword = document.getElementById('login-password');
const loginError = document.getElementById('login-error');
const loginErrorText = document.getElementById('login-error-text');
const loginSubmitBtn = document.getElementById('login-submit-btn');
const loginBtnText = document.getElementById('login-btn-text');
const loginSpinner = document.getElementById('login-spinner');
const togglePasswordBtn = document.getElementById('toggle-password');

// App Wrapper & Auth UI
const appWrapper = document.getElementById('app-wrapper');
const userRoleBadge = document.getElementById('user-role-badge');
const userRoleText = document.getElementById('user-role-text');
const btnLogout = document.getElementById('btn-logout');

// ==========================================================================
// Authentication System
// ==========================================================================
function initAuth() {
  // Set persistence to LOCAL so user stays logged in across sessions
  setPersistence(auth, browserLocalPersistence).then(() => {
    onAuthStateChanged(auth, handleAuthStateChanged);
  }).catch((error) => {
    console.error("Erro ao configurar persistência:", error);
    // Still listen for auth state changes
    onAuthStateChanged(auth, handleAuthStateChanged);
  });

  // Login form submit
  loginForm.addEventListener('submit', handleLogin);

  // Toggle password visibility
  togglePasswordBtn.addEventListener('click', () => {
    const isPassword = loginPassword.type === 'password';
    loginPassword.type = isPassword ? 'text' : 'password';
    togglePasswordBtn.querySelector('i').className = isPassword
      ? 'fa-solid fa-eye-slash'
      : 'fa-solid fa-eye';
  });

  // Logout button
  btnLogout.addEventListener('click', handleLogout);
}

async function handleAuthStateChanged(user) {
  if (user) {
    // Fetch user role from Firestore collection 'usuarios'
    try {
      const userDocRef = doc(db, USERS_COLLECTION, user.email.toLowerCase());
      const userDocSnap = await getDoc(userDocRef);

      if (userDocSnap.exists() && userDocSnap.data().role === 'admin') {
        currentUserRole = 'admin';
      } else {
        currentUserRole = 'viewer';
      }
    } catch (error) {
      console.error('Erro ao buscar perfil do usuário:', error);
      currentUserRole = 'viewer'; // fallback seguro
    }

    // Show app, hide login
    loginScreen.classList.remove('active');
    appWrapper.style.display = '';

    // Update role badge
    updateRoleBadge();

    // Apply viewer restrictions
    applyRoleRestrictions();

    // Start the app
    initApp();
  } else {
    // User is signed out
    currentUserRole = null;

    // Show login, hide app
    loginScreen.classList.add('active');
    appWrapper.style.display = 'none';

    // Unsubscribe from Firestore if active
    if (firestoreUnsubscribe) {
      firestoreUnsubscribe();
      firestoreUnsubscribe = null;
    }

    // Reset state
    allRestaurants = [];
    document.body.classList.remove('viewer-mode');
  }
}

function updateRoleBadge() {
  if (currentUserRole === 'admin') {
    userRoleBadge.className = 'user-role-badge admin';
    userRoleBadge.querySelector('i').className = 'fa-solid fa-crown';
    userRoleText.textContent = 'Admin';
  } else {
    userRoleBadge.className = 'user-role-badge viewer';
    userRoleBadge.querySelector('i').className = 'fa-solid fa-eye';
    userRoleText.textContent = 'Visualizador';
  }
}

function applyRoleRestrictions() {
  if (currentUserRole === 'viewer') {
    document.body.classList.add('viewer-mode');
  } else {
    document.body.classList.remove('viewer-mode');
  }
}

async function handleLogin(e) {
  e.preventDefault();

  const email = loginEmail.value.trim();
  const password = loginPassword.value;

  if (!email || !password) return;

  // Show loading state
  setLoginLoading(true);
  hideLoginError();

  try {
    await signInWithEmailAndPassword(auth, email, password);
    // onAuthStateChanged will handle the rest
    loginForm.reset();
  } catch (error) {
    console.error("Erro no login:", error);
    let errorMessage = 'Credenciais inválidas. Tente novamente.';

    if (error.code === 'auth/user-not-found' || error.code === 'auth/wrong-password' || error.code === 'auth/invalid-credential') {
      errorMessage = 'E-mail ou senha incorretos.';
    } else if (error.code === 'auth/invalid-email') {
      errorMessage = 'E-mail inválido.';
    } else if (error.code === 'auth/too-many-requests') {
      errorMessage = 'Muitas tentativas. Aguarde alguns minutos.';
    } else if (error.code === 'auth/network-request-failed') {
      errorMessage = 'Erro de conexão. Verifique sua internet.';
    }

    showLoginError(errorMessage);
  } finally {
    setLoginLoading(false);
  }
}

async function handleLogout() {
  try {
    await signOut(auth);
    // onAuthStateChanged will handle the rest
  } catch (error) {
    console.error("Erro ao sair:", error);
    showToast("Erro ao fazer logout.", "error");
  }
}

function setLoginLoading(isLoading) {
  loginSubmitBtn.disabled = isLoading;
  loginBtnText.style.display = isLoading ? 'none' : '';
  loginSpinner.style.display = isLoading ? '' : 'none';
}

function showLoginError(message) {
  loginErrorText.textContent = message;
  loginError.style.display = 'flex';
}

function hideLoginError() {
  loginError.style.display = 'none';
}

// ==========================================================================
// Initialization & Firestore Realtime Sync
// ==========================================================================
function initApp() {
  initCategoryPills();
  setupEventListeners();
  subscribeFirestore();
}

function initCategoryPills() {
  if (!categoryPillsContainer) return;
  categoryPillsContainer.innerHTML = CATEGORIES_ORDER.map(cat => `
    <span class="category-pill-option" data-value="${cat}">
      ${cat}
    </span>
  `).join('');

  categoryPillsContainer.querySelectorAll('.category-pill-option').forEach(pill => {
    pill.addEventListener('click', () => {
      pill.classList.toggle('active');
    });
  });
}

function setSelectedCategoryPills(categoriesArray = []) {
  const normalizedArray = categoriesArray.map(normalizeCategory);
  const pills = categoryPillsContainer.querySelectorAll('.category-pill-option');
  pills.forEach(pill => {
    const val = pill.dataset.value;
    if (normalizedArray.includes(val)) {
      pill.classList.add('active');
    } else {
      pill.classList.remove('active');
    }
  });
}

function getSelectedCategoryPills() {
  const activePills = categoryPillsContainer.querySelectorAll('.category-pill-option.active');
  return Array.from(activePills).map(pill => pill.dataset.value);
}

function normalizeCategory(cat) {
  if (!cat) return '🍜 Outros';
  if (cat.includes('Rodízio') || cat.includes('Rodizio')) {
    return '🍽️ Rodízio';
  }
  return cat;
}

function getRestaurantCategories(item) {
  let rawCats = [];
  if (Array.isArray(item.categorias) && item.categorias.length > 0) {
    rawCats = item.categorias;
  } else if (item.categoria) {
    rawCats = [item.categoria];
  } else {
    rawCats = ["🍜 Outros"];
  }

  return rawCats.map(normalizeCategory);
}

function subscribeFirestore() {
  // Avoid double subscription
  if (firestoreUnsubscribe) return;

  try {
    const q = query(collection(db, COLLECTION_NAME), orderBy('createdAt', 'desc'));
    
    firestoreUnsubscribe = onSnapshot(q, (snapshot) => {
      allRestaurants = snapshot.docs.map(docSnap => ({
        id: docSnap.id,
        ...docSnap.data()
      }));
      render();
    }, (error) => {
      console.error("Erro ao conectar com Firebase Firestore:", error);
      if (error && error.code === 'permission-denied') {
        showToast("Firebase: Leitura negada! Atualize as Regras do Firestore no Firebase Console.", "error");
        renderEmptyState("Permissão negada no Firebase Console. Ajuste as Regras do Firestore para continuar.");
        return;
      }

      // Fallback query if index or timestamp sorting is delayed
      const fallbackQuery = collection(db, COLLECTION_NAME);
      firestoreUnsubscribe = onSnapshot(fallbackQuery, (snapshot) => {
        allRestaurants = snapshot.docs.map(docSnap => ({
          id: docSnap.id,
          ...docSnap.data()
        }));
        render();
      }, (err) => {
        handleFirestoreError(err, "Erro ao carregar dados do banco de dados.");
        renderEmptyState("Falha na conexão com o banco de dados.");
      });
    });
  } catch (error) {
    console.error("Erro inicial ao configurar Firestore:", error);
    handleFirestoreError(error, "Erro de configuração no Firebase.");
  }
}

// ==========================================================================
// Event Listeners
// ==========================================================================
function setupEventListeners() {
  // Modal open / close
  btnOpenAddModal.addEventListener('click', () => openModal());
  btnCloseModal.addEventListener('click', () => closeModal());
  btnCancelModal.addEventListener('click', () => closeModal());

  // Close modal when clicking outside
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  // ESC key to close modal
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.classList.contains('active')) {
      closeModal();
    }
  });

  // Form Submission (Add or Update)
  form.addEventListener('submit', handleFormSubmit);

  // Search Filter
  searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value.toLowerCase().trim();
    render();
  });

  // Status Filter Tabs
  filterBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      filterBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentFilter = btn.dataset.filter;
      render();
    });
  });
}

// ==========================================================================
// Form Submission & CRUD Handlers
// ==========================================================================
async function handleFormSubmit(e) {
  e.preventDefault();

  // Block if not admin
  if (currentUserRole !== 'admin') {
    showToast("Você não tem permissão para esta ação.", "error");
    return;
  }

  const id = inputId.value;
  const nome = inputNome.value.trim();
  const selectedCats = getSelectedCategoryPills();
  const instagramLugar = inputInstaLugar.value.trim();
  const instagramPrato = inputInstaPrato.value.trim();
  const visitado = inputVisitado.checked;

  if (!nome || selectedCats.length === 0) {
    showToast("Por favor, preencha o nome e selecione ao menos 1 categoria.", "error");
    return;
  }

  setSaveLoading(true);

  const payload = {
    nome,
    categorias: selectedCats,
    categoria: selectedCats[0], // Compatibilidade com registros anteriores
    instagramLugar,
    instagramPrato,
    visitado,
  };

  try {
    if (id) {
      // Update existing record
      const docRef = doc(db, COLLECTION_NAME, id);
      await updateDoc(docRef, payload);
      showToast(`Restaurante "${nome}" atualizado!`, "success");
    } else {
      // Create new record with Timestamp
      payload.createdAt = Timestamp.now();
      await addDoc(collection(db, COLLECTION_NAME), payload);
      showToast(`"${nome}" adicionado com sucesso!`, "success");
    }

    closeModal();
  } catch (error) {
    console.error("Erro ao salvar restaurante:", error);
    handleFirestoreError(error, "Erro ao salvar restaurante.");
  } finally {
    setSaveLoading(false);
  }
}

async function toggleVisitedStatus(id, currentStatus, nome) {
  // Block if not admin
  if (currentUserRole !== 'admin') {
    showToast("Apenas administradores podem alterar o status.", "error");
    return;
  }

  try {
    const docRef = doc(db, COLLECTION_NAME, id);
    const newStatus = !currentStatus;
    await updateDoc(docRef, { visitado: newStatus });
    
    const msg = newStatus 
      ? `Maravilha! Você visitou "${nome}".` 
      : `"${nome}" marcado como pendente.`;
    showToast(msg, "success");
  } catch (error) {
    console.error("Erro ao atualizar status:", error);
    handleFirestoreError(error, "Erro ao alterar status.");
  }
}

async function deleteRestaurant(id, nome) {
  // Block if not admin
  if (currentUserRole !== 'admin') {
    showToast("Apenas administradores podem excluir.", "error");
    return;
  }

  if (!confirm(`Tem certeza que deseja remover "${nome}" da sua lista?`)) return;

  try {
    const docRef = doc(db, COLLECTION_NAME, id);
    await deleteDoc(docRef);
    showToast(`"${nome}" foi removido.`, "success");
  } catch (error) {
    console.error("Erro ao deletar restaurante:", error);
    handleFirestoreError(error, "Erro ao remover restaurante.");
  }
}

function handleFirestoreError(error, defaultMsg) {
  if (error && (error.code === 'permission-denied' || (error.message && error.message.includes('permission')))) {
    showToast("Firebase: Permissão negada! Verifique as regras do Firestore no Firebase Console (allow read, write: if true;)", "error");
  } else {
    showToast(error?.message || defaultMsg, "error");
  }
}

// ==========================================================================
// Modal Helpers
// ==========================================================================
function openModal(restaurant = null) {
  form.reset();
  if (restaurant) {
    modalTitle.innerHTML = `<i class="fa-solid fa-pen-to-square" style="color: var(--primary);"></i> Editar Restaurante`;
    inputId.value = restaurant.id;
    inputNome.value = restaurant.nome || '';
    const cats = getRestaurantCategories(restaurant);
    setSelectedCategoryPills(cats);
    inputInstaLugar.value = restaurant.instagramLugar || '';
    inputInstaPrato.value = restaurant.instagramPrato || '';
    inputVisitado.checked = !!restaurant.visitado;
    btnSaveText.textContent = "Atualizar";
  } else {
    modalTitle.innerHTML = `<i class="fa-solid fa-store" style="color: var(--primary);"></i> Novo Restaurante`;
    inputId.value = '';
    setSelectedCategoryPills([]);
    btnSaveText.textContent = "Salvar";
  }
  modal.classList.add('active');
  inputNome.focus();
}

function closeModal() {
  modal.classList.remove('active');
  form.reset();
  inputId.value = '';
  setSelectedCategoryPills([]);
}

function setSaveLoading(isLoading) {
  const btn = document.getElementById('btn-save-restaurant');
  if (isLoading) {
    btn.disabled = true;
    btnSaveText.innerHTML = `<div class="spinner"></div> Salvando...`;
  } else {
    btn.disabled = false;
    btnSaveText.textContent = inputId.value ? "Atualizar" : "Salvar";
  }
}

// ==========================================================================
// Instagram URL Formatter Helper
// ==========================================================================
function formatInstagramLink(input, defaultLabel) {
  if (!input) return null;
  
  let cleanInput = input.trim();
  let url = '';
  let displayText = '';

  if (cleanInput.startsWith('http://') || cleanInput.startsWith('https://')) {
    url = cleanInput;
    const match = cleanInput.match(/instagram\.com\/([^/?#]+)/i);
    displayText = match ? `@${match[1]}` : defaultLabel;
  } else {
    const handle = cleanInput.replace(/^@/, '');
    url = `https://instagram.com/${handle}`;
    displayText = `@${handle}`;
  }

  return { url, displayText };
}

// ==========================================================================
// Rendering Engine
// ==========================================================================
function render() {
  // Update stats counters
  const totalCount = allRestaurants.length;
  const visitedCount = allRestaurants.filter(r => r.visitado).length;
  const pendingCount = totalCount - visitedCount;

  statTotal.textContent = totalCount;
  statVisited.textContent = visitedCount;
  statPending.textContent = pendingCount;

  // Filter restaurants based on Search Query & Filter Tabs
  const filtered = allRestaurants.filter(r => {
    const cats = getRestaurantCategories(r);
    const matchesSearch = 
      (r.nome && r.nome.toLowerCase().includes(searchQuery)) ||
      cats.some(cat => cat.toLowerCase().includes(searchQuery));

    let matchesFilter = true;
    if (currentFilter === 'visited') matchesFilter = r.visitado === true;
    if (currentFilter === 'pending') matchesFilter = !r.visitado;

    return matchesSearch && matchesFilter;
  });

  if (filtered.length === 0) {
    renderEmptyState();
    return;
  }

  // Group filtered restaurants by category
  const groupedMap = new Map();

  filtered.forEach(item => {
    const itemCats = getRestaurantCategories(item);
    itemCats.forEach(cat => {
      if (!groupedMap.has(cat)) {
        groupedMap.set(cat, []);
      }
      groupedMap.get(cat).push(item);
    });
  });

  // Sort categories according to CATEGORIES_ORDER or alphabetical fallback
  const sortedCategories = Array.from(groupedMap.keys()).sort((a, b) => {
    const indexA = CATEGORIES_ORDER.indexOf(a);
    const indexB = CATEGORIES_ORDER.indexOf(b);
    if (indexA !== -1 && indexB !== -1) return indexA - indexB;
    if (indexA !== -1) return -1;
    if (indexB !== -1) return 1;
    return a.localeCompare(b);
  });

  // Render Category Collapse Sections & Cards Grid
  let html = '';

  sortedCategories.forEach(category => {
    const restaurants = groupedMap.get(category);
    // Abre automaticamente ao buscar, senão vem fechado
    const isOpen = searchQuery.length > 0;

    html += `
      <section class="category-section${isOpen ? ' open' : ''}">
        <div class="category-header" data-action="toggle-category">
          <div class="category-header-title">
            <h2>${category}</h2>
            <span class="category-badge-count">${restaurants.length}</span>
          </div>
          <div class="category-header-controls">
            <i class="fa-solid fa-chevron-down category-toggle-icon"></i>
          </div>
        </div>
        <div class="category-content">
          <div class="cards-grid">
            ${restaurants.map(r => renderCardHTML(r)).join('')}
          </div>
        </div>
      </section>
    `;
  });

  containerGrouped.innerHTML = html;
  attachCardEvents();
}

function renderCardHTML(r) {
  const isVisited = !!r.visitado;
  const cats = getRestaurantCategories(r);
  const lugarLink = formatInstagramLink(r.instagramLugar, 'Instagram do Lugar');
  const pratoLink = formatInstagramLink(r.instagramPrato, 'Prato Recomendado');

  const extraCatsHTML = cats.length > 1
    ? `<div class="card-category-tags">${cats.map(c => `<span class="card-category-tag">${escapeHTML(c)}</span>`).join('')}</div>`
    : '';

  return `
    <div class="restaurant-card" data-id="${r.id}">
      <div class="card-top">
        <div>
          <h3 class="card-title">${escapeHTML(r.nome)}</h3>
          ${extraCatsHTML}
        </div>
        <span class="status-badge ${isVisited ? 'visited' : 'pending'}" 
              data-action="toggle-status" 
              title="${currentUserRole === 'admin' ? 'Clique para alterar o status' : ''}">
          <i class="fa-solid ${isVisited ? 'fa-check-circle' : 'fa-circle-dot'}"></i>
          ${isVisited ? 'Visitado' : 'Quero Ir'}
        </span>
      </div>

      <div class="card-details">
        <div class="insta-link-group">
          ${lugarLink ? `
            <a href="${lugarLink.url}" target="_blank" rel="noopener noreferrer" class="insta-btn">
              <i class="fa-brands fa-instagram insta-icon"></i>
              <span><strong>Lugar:</strong> ${escapeHTML(lugarLink.displayText)}</span>
            </a>
          ` : ''}

          ${pratoLink ? `
            <a href="${pratoLink.url}" target="_blank" rel="noopener noreferrer" class="insta-btn">
              <i class="fa-solid fa-utensils insta-icon" style="background: none; -webkit-text-fill-color: var(--secondary);"></i>
              <span><strong>Prato:</strong> ${escapeHTML(pratoLink.displayText)}</span>
            </a>
          ` : ''}
          
          ${!lugarLink && !pratoLink ? `
            <p style="font-size: 0.85rem; color: var(--text-dim); font-style: italic;">Nenhum Instagram adicionado.</p>
          ` : ''}
        </div>
      </div>

      <div class="card-actions">
        <button class="action-btn edit" data-action="edit" title="Editar informações">
          <i class="fa-solid fa-pen"></i>
        </button>
        <button class="action-btn delete" data-action="delete" title="Excluir restaurante">
          <i class="fa-solid fa-trash-can"></i>
        </button>
      </div>
    </div>
  `;
}

function attachCardEvents() {
  // Category Accordion Toggle
  const categoryHeaders = containerGrouped.querySelectorAll('[data-action="toggle-category"]');
  categoryHeaders.forEach(header => {
    header.addEventListener('click', () => {
      const section = header.closest('.category-section');
      section.classList.toggle('open');
    });
  });

  const cards = containerGrouped.querySelectorAll('.restaurant-card');

  cards.forEach(card => {
    const id = card.dataset.id;
    const restaurant = allRestaurants.find(r => r.id === id);
    if (!restaurant) return;

    // Toggle Status Badge Click
    const statusBtn = card.querySelector('[data-action="toggle-status"]');
    if (statusBtn) {
      statusBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleVisitedStatus(id, restaurant.visitado, restaurant.nome);
      });
    }

    // Edit Button Click
    const editBtn = card.querySelector('[data-action="edit"]');
    if (editBtn) {
      editBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openModal(restaurant);
      });
    }

    // Delete Button Click
    const deleteBtn = card.querySelector('[data-action="delete"]');
    if (deleteBtn) {
      deleteBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteRestaurant(id, restaurant.nome);
      });
    }
  });
}

function renderEmptyState(customMsg = null) {
  let title = "Nenhum restaurante encontrado";
  let message = "Comece adicionando seus lugares favoritos da cidade!";

  if (searchQuery || currentFilter !== 'all') {
    message = "Nenhum resultado corresponde à sua busca ou filtro atual.";
  }
  if (customMsg) {
    message = customMsg;
  }

  const showAddBtn = !searchQuery && currentFilter === 'all' && currentUserRole === 'admin';

  containerGrouped.innerHTML = `
    <div class="empty-state">
      <div class="empty-icon">📍</div>
      <h3>${title}</h3>
      <p>${message}</p>
      ${showAddBtn ? `
        <button class="btn-primary" onclick="document.getElementById('btn-open-add-modal').click()">
          <i class="fa-solid fa-plus"></i> Cadastrar Restaurante
        </button>
      ` : ''}
    </div>
  `;
}

// ==========================================================================
// Toast Notification Helper
// ==========================================================================
function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  
  const icon = type === 'success' ? 'fa-circle-check' : 'fa-triangle-exclamation';
  toast.innerHTML = `
    <i class="fa-solid ${icon}"></i>
    <span>${escapeHTML(message)}</span>
  `;

  container.appendChild(toast);

  setTimeout(() => {
    toast.style.animation = 'slideInRight 0.3s ease-in reverse forwards';
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

// Security HTML Escaper Helper
function escapeHTML(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ==========================================================================
// Start Application - Auth first, then app
// ==========================================================================
document.addEventListener('DOMContentLoaded', initAuth);
