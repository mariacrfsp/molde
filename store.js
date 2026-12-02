// Saves projects and settings in the browser (localStorage).

const PROJECTS_KEY = 'feitio.projects.v1';
const SETTINGS_KEY = 'feitio.settings.v1';

export const uid = () => Math.random().toString(36).slice(2, 10);

export function loadProjects() {
  try {
    return JSON.parse(localStorage.getItem(PROJECTS_KEY)) || [];
  } catch {
    return [];
  }
}

function saveProjects(list) {
  try {
    localStorage.setItem(PROJECTS_KEY, JSON.stringify(list));
    return true;
  } catch (e) {
    console.warn('Could not save (storage may be full):', e);
    return false;
  }
}

export function getProject(id) {
  return loadProjects().find((p) => p.id === id) || null;
}

export function upsertProject(project) {
  const list = loadProjects();
  const i = list.findIndex((p) => p.id === project.id);
  if (i >= 0) list[i] = project;
  else list.unshift(project);
  return saveProjects(list);
}

export function deleteProject(id) {
  return saveProjects(loadProjects().filter((p) => p.id !== id));
}

export function loadSettings() {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {};
  } catch {
    return {};
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (e) {
    console.warn(e);
  }
}
