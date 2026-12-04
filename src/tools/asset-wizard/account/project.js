import { replayJournal, restore } from '../model.js';

function prepareProject(project, readDesign) {
  if (!project || typeof project.id !== 'string' || !project.id.trim()) throw new Error('当前项目缺少有效 ID。');
  if (!project.document || typeof project.document !== 'object' || Array.isArray(project.document)) {
    throw new Error('项目文档格式无效，无法保存到云端。');
  }
  const name = typeof project.name === 'string' ? project.name.trim() : '';
  if (!name || name.length > 120) throw new Error('请先设置项目名称（不超过 120 个字符）。');
  if (!Number.isInteger(project.stage) || project.stage < 0 || project.stage > 4) {
    throw new Error('当前项目阶段无效，无法保存。');
  }

  let restored;
  try {
    restored = readDesign(project.document);
  } catch (error) {
    throw new Error(`项目记录校验失败：${error.message || '无法恢复项目文档'}`);
  }
  if (restored.state.project.name !== name || restored.state.stage !== project.stage) {
    throw new Error('项目摘要与可恢复的设计记录不一致。请刷新工作区后再保存。');
  }
  const document = { ...project.document, journal: restored.journal, name, stage: project.stage };
  delete document.journalArchive;
  return { document, restored };
}

// Only the editor supplies this journal: imports have already hydrated legacy registry snapshots.
export function prepareEditorProject(project) {
  return prepareProject(project, ({ journal, schemaVersion }) => ({
    state: replayJournal(journal, schemaVersion ?? null),
    journal
  }));
}

export function prepareCloudProject(project) {
  return prepareProject(project, document => restore(JSON.stringify(document)));
}
