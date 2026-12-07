import { STAGES } from './workbenchConstants.js';

export const searchTerms = query => query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);

// A shelf refresh changes the index; switching view or typing a query does not re-sort or re-normalize the rows.
export function indexProjects(rows) {
  const sections = { projects: [], drafts: [], trash: [] };
  const recent = [...rows].sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
  for (const project of recent) {
    const entry = { project, text: [project.name, project.projectType].filter(Boolean).join(' ').toLocaleLowerCase() };
    if (project.deletedAt) {
      sections.trash.push(entry);
    } else {
      sections.projects.push(entry);
      if (project.stage < STAGES.length - 1) sections.drafts.push(entry);
    }
  }
  return sections;
}

export function filterProjects(entries, query) {
  if (!entries) return [];
  const terms = searchTerms(query);
  return terms.length ? entries.filter(entry => terms.every(term => entry.text.includes(term))) : entries;
}
