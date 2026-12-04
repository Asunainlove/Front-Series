// Both strings fit the editor's 120-character fields; the UTF-8 journal exceeds 16 MB.
export function largeHeadingJournal() {
  const journal = [
    { type: 'start', name: '长篇编辑', projectType: '作品集' },
    { type: 'saveAsset', id: 'id-title', sourceId: 'local/heading', name: '标题', value: '初稿' }
  ];
  const name = '编辑标题'.repeat(26);
  const text = '编辑正文'.repeat(26);
  for (let i = 0; i < 26_000; i++) {
    journal.push({ type: 'editAsset', id: 'id-title', name: name + i, props: { text: text + i } });
  }
  return journal;
}
