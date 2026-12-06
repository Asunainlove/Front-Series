import { chooseDraft } from './draftSnapshots.js';
import { restore } from './model.js';

export async function loadLocalDraft(id, { readArchive, readLocal, confirm }) {
  let local, archive, archiveError;
  try {
    archive = await readArchive(id);
  } catch (error) {
    archiveError = error;
  }
  try {
    local = readLocal(id);
  } catch {}
  const choice = chooseDraft(local, archive);
  let saved = choice.draft;
  let copy = false;
  if (choice.conflict) {
    saved = confirm('两份草稿内容不同，无法判断先后。确定：打开本机快照副本；取消：打开项目库副本。两份原稿都会保留。')
      ? local
      : archive;
    copy = true;
  } else if (archiveError && saved) {
    if (!confirm('项目库暂不可读。是否从本机快照打开一份独立草稿？原项目不会被覆盖。')) {
      throw Error('已取消打开，原草稿未更改。');
    }
    copy = true;
  }
  if (!saved) throw archiveError || Error('找不到这个本地草稿。');
  const data = restore(JSON.stringify(saved));
  return {
    data,
    saved,
    copy,
    mirrored: choice.mirrored,
    persistEmpty: !data.journal.length,
    deleted: Boolean(archive?.deletedAt)
  };
}
