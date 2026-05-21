const STATUS_OPTIONS = ['Not Started', 'In Progress', 'Waiting', 'Done'];
const PRIORITY_OPTIONS = ['High', 'Medium', 'Low'];

const state = {
  activeTab: 'work-board',
  codexProjects: [],
  projects: [],
  selectedProjectId: null,
  settings: {
    gatewayPort: '3000'
  }
};

const saveTimers = new Map();
const codexSaveTimers = new Map();

const elements = {
  boardDetail: document.querySelector('#boardDetail'),
  codexFormMessage: document.querySelector('#codexFormMessage'),
  codexProjectForm: document.querySelector('#codexProjectForm'),
  codexProjectsList: document.querySelector('#codexProjectsList'),
  doneProjects: document.querySelector('#doneProjects'),
  formMessage: document.querySelector('#formMessage'),
  inProgressProjects: document.querySelector('#inProgressProjects'),
  panels: Array.from(document.querySelectorAll('[data-panel]')),
  projectForm: document.querySelector('#projectForm'),
  projectList: document.querySelector('#projectList'),
  settingsForm: document.querySelector('#settingsForm'),
  settingsMessage: document.querySelector('#settingsMessage'),
  tabButtons: Array.from(document.querySelectorAll('[data-tab]')),
  totalProjects: document.querySelector('#totalProjects'),
  waitingProjects: document.querySelector('#waitingProjects')
};

document.addEventListener('DOMContentLoaded', () => {
  bindEvents();
  loadBoard();
});

function bindEvents() {
  elements.projectForm.addEventListener('submit', handleProjectCreate);
  elements.codexProjectForm.addEventListener('submit', handleCodexProjectCreate);
  elements.settingsForm.addEventListener('submit', handleSettingsSave);

  elements.tabButtons.forEach((button) => {
    button.addEventListener('click', () => {
      state.activeTab = button.dataset.tab;
      renderTabs();
    });
  });

  elements.projectList.addEventListener('click', (event) => {
    const selectButton = event.target.closest('[data-action="select-project"]');

    if (!selectButton) {
      return;
    }

    event.preventDefault();
    state.selectedProjectId = selectButton.dataset.projectId;
    renderProjectList();
    renderProjectDetail();
  });

  elements.boardDetail.addEventListener('click', async (event) => {
    const addTaskButton = event.target.closest('[data-action="add-task"]');
    const removeTaskButton = event.target.closest('[data-action="remove-task"]');
    const deleteProjectButton = event.target.closest('[data-action="delete-project"]');

    if (addTaskButton) {
      event.preventDefault();
      handleTaskAdd(addTaskButton.closest('.project-card'));
      return;
    }

    if (removeTaskButton) {
      event.preventDefault();
      removeTaskButton.closest('.task-row')?.remove();
      const card = removeTaskButton.closest('.project-card');
      updateLocalProject(card);
      scheduleSave(card);
      return;
    }

    if (deleteProjectButton) {
      event.preventDefault();
      await handleProjectDelete(deleteProjectButton.closest('.project-card'));
    }
  });

  elements.boardDetail.addEventListener('keydown', (event) => {
    if (event.target.matches('.task-entry-input') && event.key === 'Enter') {
      event.preventDefault();
      handleTaskAdd(event.target.closest('.project-card'));
    }
  });

  elements.boardDetail.addEventListener('input', (event) => {
    const card = event.target.closest('.project-card');

    if (!card) {
      return;
    }

    updateLocalProject(card);
    scheduleSave(card);
  });

  elements.boardDetail.addEventListener('change', (event) => {
    const card = event.target.closest('.project-card');

    if (!card) {
      return;
    }

    updateLocalProject(card);
    scheduleSave(card);
  });

  elements.codexProjectsList.addEventListener('click', async (event) => {
    const deleteButton = event.target.closest('[data-action="delete-codex-project"]');

    if (!deleteButton) {
      return;
    }

    event.preventDefault();
    await handleCodexProjectDelete(deleteButton.closest('.codex-project-card'));
  });

  elements.codexProjectsList.addEventListener('input', (event) => {
    const card = event.target.closest('.codex-project-card');

    if (!card) {
      return;
    }

    updateLocalCodexProject(card);
    scheduleCodexSave(card);
  });
}

async function loadBoard() {
  try {
    const response = await fetch('/api/projects');
    const payload = await response.json();
    state.projects = Array.isArray(payload.projects) ? payload.projects : [];
    state.codexProjects = Array.isArray(payload.codexProjects) ? payload.codexProjects : [];
    state.settings = normalizeSettings(payload.settings);
    elements.settingsForm.querySelector('#gatewayPort').value = state.settings.gatewayPort;
    ensureSelectedProject();
    renderBoard();
  } catch (error) {
    elements.projectList.innerHTML = renderEmptyState(
      'Board failed to load',
      'Refresh the page or restart the app.'
    );
    elements.boardDetail.innerHTML = renderEmptyState(
      'Board failed to load',
      'Refresh the page or restart the app.'
    );
    elements.codexProjectsList.innerHTML = renderEmptyState(
      'Codex Projects failed to load',
      'Refresh the page or restart the app.'
    );
  }
}

async function handleProjectCreate(event) {
  event.preventDefault();

  const form = event.currentTarget;
  const formData = new FormData(form);
  const title = String(formData.get('title') || '').trim();

  if (!title) {
    setFormMessage('Project name is required.');
    return;
  }

  const payload = {
    title,
    jobNumber: String(formData.get('jobNumber') || '').trim(),
    rank: String(formData.get('rank') || '').trim(),
    devTarget: String(formData.get('devTarget') || '').trim(),
    workDirectory: String(formData.get('workDirectory') || '').trim(),
    status: String(formData.get('status') || 'In Progress'),
    priority: String(formData.get('priority') || 'Medium'),
    notes: String(formData.get('notes') || '').trim(),
    requiredItems: String(formData.get('requiredItems') || '')
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean)
      .map((text) => ({ text, done: false }))
  };

  try {
    setFormMessage('Adding project...');

    const response = await fetch('/api/projects', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || 'Unable to create project.');
    }

    state.projects.unshift(result.project);
    state.selectedProjectId = result.project.id;
    form.reset();
    form.querySelector('#projectStatus').value = 'In Progress';
    form.querySelector('#projectPriority').value = 'Medium';
    renderBoard();
    setFormMessage('Project added.');
  } catch (error) {
    setFormMessage(error.message);
  }
}

async function handleSettingsSave(event) {
  event.preventDefault();

  const formData = new FormData(event.currentTarget);
  const payload = {
    gatewayPort: String(formData.get('gatewayPort') || '').trim()
  };

  try {
    setSettingsMessage('Saving port...');

    const response = await fetch('/api/settings', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || 'Unable to save settings.');
    }

    state.settings = normalizeSettings(result.settings);
    elements.settingsForm.querySelector('#gatewayPort').value = state.settings.gatewayPort;
    renderProjectDetail();
    setSettingsMessage('Shared dev port saved.');
  } catch (error) {
    setSettingsMessage(error.message);
  }
}

async function handleCodexProjectCreate(event) {
  event.preventDefault();

  const form = event.currentTarget;
  const formData = new FormData(form);
  const title = String(formData.get('title') || '').trim();

  if (!title) {
    setCodexFormMessage('Codex project name is required.');
    return;
  }

  const payload = {
    title,
    workDirectory: String(formData.get('workDirectory') || '').trim(),
    notes: String(formData.get('notes') || '').trim()
  };

  try {
    setCodexFormMessage('Adding Codex project...');

    const response = await fetch('/api/codex-projects', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || 'Unable to create Codex project.');
    }

    state.codexProjects.unshift(result.project);
    form.reset();
    renderCodexProjects();
    setCodexFormMessage('Codex project added.');
  } catch (error) {
    setCodexFormMessage(error.message);
  }
}

async function handleProjectDelete(card) {
  if (!card) {
    return;
  }

  const projectId = card.dataset.projectId;

  if (!projectId || !window.confirm('Delete this project from the board?')) {
    return;
  }

  const sortedProjects = getSortedProjects();
  const projectIndex = sortedProjects.findIndex((project) => project.id === projectId);

  try {
    const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
      method: 'DELETE'
    });
    const payload = await response.json();

    if (!response.ok) {
      throw new Error(payload.error || 'Unable to delete project.');
    }

    clearTimeout(saveTimers.get(projectId));
    saveTimers.delete(projectId);

    const remainingProjects = state.projects.filter((project) => project.id !== projectId);
    const remainingSortedProjects = sortProjects(remainingProjects);
    const nextProject = remainingSortedProjects[projectIndex] || remainingSortedProjects[projectIndex - 1] || null;

    state.projects = remainingProjects;
    state.selectedProjectId = nextProject ? nextProject.id : null;
    renderBoard();
  } catch (error) {
    updateSaveState(card, error.message);
  }
}

async function handleCodexProjectDelete(card) {
  if (!card) {
    return;
  }

  const projectId = card.dataset.projectId;

  if (!projectId || !window.confirm('Delete this Codex project?')) {
    return;
  }

  try {
    const response = await fetch(`/api/codex-projects/${encodeURIComponent(projectId)}`, {
      method: 'DELETE'
    });
    const payload = await response.json();

    if (!response.ok) {
      throw new Error(payload.error || 'Unable to delete Codex project.');
    }

    clearTimeout(codexSaveTimers.get(projectId));
    codexSaveTimers.delete(projectId);
    state.codexProjects = state.codexProjects.filter((project) => project.id !== projectId);
    renderCodexProjects();
  } catch (error) {
    updateCodexSaveState(card, error.message);
  }
}

function handleTaskAdd(card) {
  if (!card) {
    return;
  }

  const input = card.querySelector('.task-entry-input');
  const text = input.value.trim();

  if (!text) {
    input.focus();
    return;
  }

  const taskList = card.querySelector('.task-list');

  if (taskList.querySelector('.meta-text')) {
    taskList.innerHTML = '';
  }

  taskList.insertAdjacentHTML('beforeend', renderTask({
    id: createClientId('task'),
    text,
    done: false
  }));
  input.value = '';
  updateLocalProject(card);
  scheduleSave(card);
}

function renderBoard() {
  ensureSelectedProject();
  renderTabs();
  renderProjectList();
  renderProjectDetail();
  renderCodexProjects();
  updateSummary();
}

function renderTabs() {
  elements.tabButtons.forEach((button) => {
    const isActive = button.dataset.tab === state.activeTab;
    button.classList.toggle('is-active', isActive);
    button.setAttribute('aria-pressed', String(isActive));
  });

  elements.panels.forEach((panel) => {
    panel.classList.toggle('hidden-panel', panel.dataset.panel !== state.activeTab);
  });
}

function renderProjectList() {
  if (!state.projects.length) {
    elements.projectList.innerHTML = renderEmptyState(
      'No projects yet',
      'Add your first board item from the left panel.'
    );
    return;
  }

  elements.projectList.innerHTML = getSortedProjects()
    .map((project) => renderProjectListItem(project))
    .join('');
}

function renderCodexProjects() {
  if (!state.codexProjects.length) {
    elements.codexProjectsList.innerHTML = renderEmptyState(
      'No Codex projects yet',
      'Add the first project you want to track in Codex.'
    );
    return;
  }

  elements.codexProjectsList.innerHTML = state.codexProjects
    .map((project) => renderCodexProjectCard(project))
    .join('');
}

function renderProjectListItem(project) {
  const isSelected = project.id === state.selectedProjectId;
  const selectedClass = isSelected ? ' is-selected' : '';

  return `
    <button
      class="project-list-item${selectedClass}"
      type="button"
      data-action="select-project"
      data-project-id="${escapeHtml(project.id)}"
      aria-pressed="${String(isSelected)}"
    >
      <span>
        <span class="project-list-item-title">${escapeHtml(project.title || 'Untitled Project')}</span>
        <span class="project-list-item-subtitle">Job #${escapeHtml(project.jobNumber || '----')}</span>
      </span>
      <span class="project-list-item-meta">
        <span class="badge badge-rank">${escapeHtml(formatRank(project.rank))}</span>
        <span class="badge priority-${escapeHtml(project.priority)}">${escapeHtml(project.priority)}</span>
      </span>
    </button>
  `;
}

function renderCodexProjectCard(project) {
  return `
    <article class="codex-project-card" data-project-id="${escapeHtml(project.id)}">
      <div class="card-topbar">
        <p class="eyebrow">Codex Project</p>
        <button class="secondary-button delete-project" type="button" data-action="delete-codex-project">Delete</button>
      </div>

      <label class="field">
        <span class="card-label">Project</span>
        <input class="project-field" name="title" type="text" value="${escapeHtml(project.title || '')}" maxlength="120" placeholder="Project name">
      </label>

      <label class="field">
        <span class="card-label">Work Directory</span>
        <input class="project-field" name="workDirectory" type="text" value="${escapeHtml(project.workDirectory || '')}" placeholder="C:\\Users\\...\\codex-project">
      </label>

      <label class="field">
        <span class="card-label">Notes</span>
        <textarea class="project-field card-notes" name="notes" rows="6" placeholder="Codex project notes">${escapeHtml(project.notes || '')}</textarea>
      </label>

      <div class="card-footer">
        <span class="save-state" data-role="save-state">Saved</span>
        <p class="meta-text">Updated <span data-role="updated-at">${formatDate(project.updatedAt)}</span></p>
      </div>
    </article>
  `;
}

function renderProjectDetail() {
  const project = getSelectedProject();

  if (!project) {
    elements.boardDetail.innerHTML = renderEmptyState(
      'Select a project',
      'Choose a project from the list to open its details.'
    );
    return;
  }

  elements.boardDetail.innerHTML = renderProjectCard(project);
}

function renderProjectCard(project) {
  const safeTitle = escapeHtml(project.title || '');
  const safeDevTarget = escapeHtml(project.devTarget || '');
  const safeWorkDirectory = escapeHtml(project.workDirectory || '');
  const safeNotes = escapeHtml(project.notes || '');
  const statusClass = makeStatusClass(project.status);
  const taskMarkup = Array.isArray(project.requiredItems) && project.requiredItems.length
    ? project.requiredItems.map(renderTask).join('')
    : `<p class="meta-text">No finish-line items yet.</p>`;
  const previewUrl = buildProjectUrl(project.devTarget);
  const previewMarkup = previewUrl
    ? `<a class="secondary-button" href="${escapeHtml(previewUrl)}" target="_blank" rel="noreferrer">Open Project</a>`
    : `<span class="meta-text">Add a Dev Target to open this project from the shared port.</span>`;

  return `
    <article class="project-card ${statusClass}" data-project-id="${escapeHtml(project.id)}">
      <div class="card-topbar">
        <div class="card-badges">
          <span class="badge priority-${escapeHtml(project.priority)}">${escapeHtml(project.priority)} Priority</span>
          <span class="save-state" data-role="save-state">Saved</span>
        </div>
        <button class="secondary-button delete-project" type="button" data-action="delete-project">Delete</button>
      </div>

      <label class="field">
        <span class="card-label">Project</span>
        <input class="project-field project-title-input" name="title" type="text" value="${safeTitle}" maxlength="120" placeholder="Project name">
      </label>

      <div class="card-topbar">
        <div class="field" style="flex:1;">
          <span class="card-label">Dev Target</span>
          <input class="project-field" name="devTarget" type="text" value="${safeDevTarget}" placeholder="shop, /menu, or app route">
        </div>
        ${previewMarkup}
      </div>

      <div class="card-grid">
        <label class="field">
          <span class="card-label">Job Number</span>
          <input class="project-field" name="jobNumber" type="number" min="101" step="1" value="${escapeHtml(project.jobNumber || '')}" placeholder="101">
        </label>

        <label class="field">
          <span class="card-label">Rank</span>
          <input class="project-field" name="rank" type="number" min="1" step="1" value="${escapeHtml(project.rank || '')}" placeholder="1">
        </label>

        <label class="field">
          <span class="card-label">Status</span>
          <select class="project-field status-select" name="status">
            ${renderSelectOptions(STATUS_OPTIONS, project.status)}
          </select>
        </label>

        <label class="field">
          <span class="card-label">Priority</span>
          <select class="project-field priority-select" name="priority">
            ${renderSelectOptions(PRIORITY_OPTIONS, project.priority)}
          </select>
        </label>
      </div>

      <label class="field">
        <span class="card-label">Work Directory</span>
        <input class="project-field" name="workDirectory" type="text" value="${safeWorkDirectory}" placeholder="C:\\Users\\...\\client-project">
      </label>

      <label class="field">
        <span class="card-label">Notes</span>
        <textarea class="project-field card-notes" name="notes" rows="6" placeholder="Project notes">${safeNotes}</textarea>
      </label>

      <section class="checklist-block">
        <span class="card-label">Needed To Finish</span>
        <div class="task-list">${taskMarkup}</div>
        <div class="task-entry">
          <input class="task-entry-input" type="text" placeholder="Add another finish-line step">
          <div class="task-controls">
            <p class="meta-text">Check items off as you finish them.</p>
            <button class="secondary-button" type="button" data-action="add-task">Add Step</button>
          </div>
        </div>
      </section>

      <div class="card-footer">
        <p class="meta-text">Updated <span data-role="updated-at">${formatDate(project.updatedAt)}</span></p>
      </div>
    </article>
  `;
}

function renderTask(task) {
  return `
    <div class="task-row" data-task-id="${escapeHtml(task.id)}">
      <input class="task-checkbox" type="checkbox" ${task.done ? 'checked' : ''} aria-label="Mark task complete">
      <input class="task-text-input" type="text" value="${escapeHtml(task.text)}" placeholder="Task details">
      <button class="icon-button" type="button" data-action="remove-task" aria-label="Remove task">x</button>
    </div>
  `;
}

function renderSelectOptions(options, selectedValue) {
  return options
    .map((option) => {
      const selected = option === selectedValue ? ' selected' : '';
      return `<option value="${escapeHtml(option)}"${selected}>${escapeHtml(option)}</option>`;
    })
    .join('');
}

function renderEmptyState(title, message) {
  return `
    <div class="empty-state">
      <h3>${escapeHtml(title)}</h3>
      <p>${escapeHtml(message)}</p>
    </div>
  `;
}

function createClientId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function readProjectFromCard(card) {
  const projectId = card.dataset.projectId;
  const currentProject = state.projects.find((project) => project.id === projectId);
  const title = card.querySelector('[name="title"]').value.trim();

  return {
    ...currentProject,
    id: projectId,
    jobNumber: card.querySelector('[name="jobNumber"]').value.trim(),
    rank: card.querySelector('[name="rank"]').value.trim(),
    title,
    devTarget: card.querySelector('[name="devTarget"]').value.trim(),
    workDirectory: card.querySelector('[name="workDirectory"]').value.trim(),
    status: card.querySelector('[name="status"]').value,
    priority: card.querySelector('[name="priority"]').value,
    notes: card.querySelector('[name="notes"]').value.trim(),
    requiredItems: Array.from(card.querySelectorAll('.task-row')).map((row) => ({
      id: row.dataset.taskId || createClientId('task'),
      text: row.querySelector('.task-text-input').value.trim(),
      done: row.querySelector('.task-checkbox').checked
    })).filter((task) => task.text)
  };
}

function readCodexProjectFromCard(card) {
  const projectId = card.dataset.projectId;
  const currentProject = state.codexProjects.find((project) => project.id === projectId);

  return {
    ...currentProject,
    id: projectId,
    title: card.querySelector('[name="title"]').value.trim(),
    workDirectory: card.querySelector('[name="workDirectory"]').value.trim(),
    notes: card.querySelector('[name="notes"]').value.trim()
  };
}

function updateLocalProject(card) {
  const project = readProjectFromCard(card);
  const index = state.projects.findIndex((item) => item.id === project.id);

  if (index >= 0) {
    state.projects[index] = {
      ...state.projects[index],
      ...project
    };
  }

  renderProjectList();
  updateSummary();
}

function updateLocalCodexProject(card) {
  const project = readCodexProjectFromCard(card);
  const index = state.codexProjects.findIndex((item) => item.id === project.id);

  if (index >= 0) {
    state.codexProjects[index] = {
      ...state.codexProjects[index],
      ...project
    };
  }
}

function scheduleSave(card) {
  if (!card) {
    return;
  }

  const project = readProjectFromCard(card);

  if (!project.title) {
    updateSaveState(card, 'Project name required');
    return;
  }

  updateSaveState(card, 'Saving...');
  updateCardChrome(card);

  clearTimeout(saveTimers.get(project.id));
  saveTimers.set(project.id, window.setTimeout(() => {
    saveProject(project, card);
  }, 500));
}

function scheduleCodexSave(card) {
  if (!card) {
    return;
  }

  const project = readCodexProjectFromCard(card);

  if (!project.title) {
    updateCodexSaveState(card, 'Project name required');
    return;
  }

  updateCodexSaveState(card, 'Saving...');

  clearTimeout(codexSaveTimers.get(project.id));
  codexSaveTimers.set(project.id, window.setTimeout(() => {
    saveCodexProject(project, card);
  }, 500));
}

async function saveProject(project, card) {
  try {
    const response = await fetch(`/api/projects/${encodeURIComponent(project.id)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(project)
    });
    const payload = await response.json();

    if (!response.ok) {
      throw new Error(payload.error || 'Unable to save project.');
    }

    replaceProject(payload.project);
    updateSaveState(card, 'Saved');

    const updatedTimestamp = card.querySelector('[data-role="updated-at"]');

    if (updatedTimestamp) {
      updatedTimestamp.textContent = formatDate(payload.project.updatedAt);
    }
  } catch (error) {
    updateSaveState(card, error.message);
  }
}

async function saveCodexProject(project, card) {
  try {
    const response = await fetch(`/api/codex-projects/${encodeURIComponent(project.id)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(project)
    });
    const payload = await response.json();

    if (!response.ok) {
      throw new Error(payload.error || 'Unable to save Codex project.');
    }

    replaceCodexProject(payload.project);
    updateCodexSaveState(card, 'Saved');
    card.querySelector('[data-role="updated-at"]').textContent = formatDate(payload.project.updatedAt);
  } catch (error) {
    updateCodexSaveState(card, error.message);
  }
}

function replaceProject(project) {
  const index = state.projects.findIndex((item) => item.id === project.id);

  if (index >= 0) {
    state.projects[index] = project;
  }

  renderProjectList();
  updateSummary();
}

function replaceCodexProject(project) {
  const index = state.codexProjects.findIndex((item) => item.id === project.id);

  if (index >= 0) {
    state.codexProjects[index] = project;
  }

  renderCodexProjects();
}

function updateSummary() {
  elements.totalProjects.textContent = String(state.projects.length);
  elements.inProgressProjects.textContent = String(state.projects.filter((project) => project.status === 'In Progress').length);
  elements.waitingProjects.textContent = String(state.projects.filter((project) => project.status === 'Waiting').length);
  elements.doneProjects.textContent = String(state.projects.filter((project) => project.status === 'Done').length);
}

function updateCardChrome(card) {
  const status = card.querySelector('[name="status"]').value;
  const priority = card.querySelector('[name="priority"]').value;
  const badge = card.querySelector('.badge');

  card.classList.remove(
    'status-Not-Started',
    'status-In-Progress',
    'status-Waiting',
    'status-Done'
  );
  card.classList.add(makeStatusClass(status));
  badge.className = `badge priority-${priority}`;
  badge.textContent = `${priority} Priority`;
}

function updateSaveState(card, message) {
  const saveState = card.querySelector('[data-role="save-state"]');

  if (saveState) {
    saveState.textContent = message;
  }
}

function updateCodexSaveState(card, message) {
  const saveState = card.querySelector('[data-role="save-state"]');

  if (saveState) {
    saveState.textContent = message;
  }
}

function setFormMessage(message) {
  elements.formMessage.textContent = message;
}

function setCodexFormMessage(message) {
  elements.codexFormMessage.textContent = message;
}

function setSettingsMessage(message) {
  elements.settingsMessage.textContent = message;
}

function ensureSelectedProject() {
  if (!state.projects.length) {
    state.selectedProjectId = null;
    return;
  }

  const sortedProjects = getSortedProjects();
  const selectedProjectExists = sortedProjects.some((project) => project.id === state.selectedProjectId);

  if (!selectedProjectExists) {
    state.selectedProjectId = sortedProjects[0].id;
  }
}

function getSelectedProject() {
  return state.projects.find((project) => project.id === state.selectedProjectId) || null;
}

function getSortedProjects() {
  return sortProjects(state.projects);
}

function sortProjects(projects) {
  return [...projects].sort((leftProject, rightProject) => {
    const leftRank = getRankValue(leftProject.rank);
    const rightRank = getRankValue(rightProject.rank);

    if (leftRank !== rightRank) {
      return leftRank - rightRank;
    }

    return getJobNumberValue(leftProject.jobNumber) - getJobNumberValue(rightProject.jobNumber);
  });
}

function getRankValue(rank) {
  const numericRank = Number.parseInt(String(rank || '').trim(), 10);
  return Number.isInteger(numericRank) && numericRank > 0 ? numericRank : Number.POSITIVE_INFINITY;
}

function getJobNumberValue(jobNumber) {
  const numericJobNumber = Number.parseInt(String(jobNumber || '').trim(), 10);
  return Number.isInteger(numericJobNumber) ? numericJobNumber : Number.POSITIVE_INFINITY;
}

function formatRank(rank) {
  return Number.isFinite(getRankValue(rank)) ? `Rank ${String(rank).trim()}` : 'No Rank';
}

function normalizeSettings(input) {
  const numericPort = Number.parseInt(String(input?.gatewayPort || '3000').trim(), 10);

  return {
    gatewayPort: Number.isInteger(numericPort) && numericPort >= 1 && numericPort <= 65535
      ? String(numericPort)
      : '3000'
  };
}

function buildProjectUrl(devTarget) {
  const target = String(devTarget || '').trim();

  if (!target) {
    return '';
  }

  const normalizedTarget = target.startsWith('/') ? target : `/${target}`;
  return `http://127.0.0.1:${state.settings.gatewayPort}${normalizedTarget}`;
}

function makeStatusClass(status) {
  return `status-${String(status || '').replace(/\s+/g, '-')}`;
}

function formatDate(value) {
  if (!value) {
    return 'just now';
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date(value));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
