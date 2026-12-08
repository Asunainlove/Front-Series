import { useEffect, useRef, useState } from 'react';
import { Download, FileUp, FolderPlus, X } from 'lucide-react';
import { initial, MAX_LIBRARY_ASSETS, MAX_REPLAY_ENTRIES, restore, VERSION } from './model.js';
import { compareProject, migrateDocument } from './migration.js';
import { listArchives, putArchive, readArchive } from './storage.js';
import { newWorkspaceId } from './workspaceIdentity.js';
import { uuid } from './uuid.js';
import { expandJournalDocument, MAX_DOCUMENT_JSON_BYTES } from './documentCodec.js';
import { download } from './download.js';
import { PACKAGE_LIMIT } from './archiveFormat.js';
import { manifest } from './projectManifest.js';

function restoreImported(document) {
  return restore(JSON.stringify(document), { enforceLibraryLimit: true });
}

function validateDocument(document) {
  const expanded = expandJournalDocument(document);
  if (
    ![1, VERSION].includes(expanded?.schemaVersion) ||
    !Array.isArray(expanded?.journal) ||
    expanded.journal.length > MAX_REPLAY_ENTRIES
  ) {
    throw Error('未知项目格式');
  }
  const libraries = [expanded.componentLibrary, expanded.animationLibrary];
  if (
    libraries.some(library => library != null && !Array.isArray(library)) ||
    libraries.reduce((total, library) => total + (library?.length || 0), 0) > MAX_LIBRARY_ASSETS
  ) {
    throw Error('项目素材清单数量超过上限。');
  }
  for (const library of libraries) {
    if (library?.some(asset => typeof asset?.sourceId !== 'string')) {
      throw Error('项目素材清单格式无效。');
    }
  }
  return document;
}

export default function DraftRecovery({
  session,
  asDialog = false,
  hideTrigger = false,
  openOnMount = false,
  onDialogClose,
  onImported
}) {
  const state = session?.state ?? null;
  const journal = session?.journal ?? [];
  const recovery = session?.recovery ?? null;
  const workspaceId = session?.workspaceId;
  const drafts = session?.drafts ?? [];
  const [archives, setArchives] = useState([]);
  const [archiveError, setArchiveError] = useState('');
  const [proposed, setProposed] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const lock = useRef(false);
  const details = useRef(null);
  const dialog = useRef(null);
  const needsRecovery = recovery !== null;

  useEffect(() => {
    if (!asDialog || !hideTrigger || !openOnMount) return;
    const node = dialog.current;
    if (node && !node.open) node.showModal();
  }, [asDialog, hideTrigger, openOnMount]);

  useEffect(() => {
    let live = true;
    listArchives().then(
      items => {
        if (live) {
          setArchives(items);
          setArchiveError('');
        }
      },
      () => {
        if (live) setArchiveError('无法读取已归档的原始版本；你仍可继续导入项目文件。');
      }
    );
    return () => {
      live = false;
    };
  }, []);

  async function run(task) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    setErrorMessage('');
    try {
      await task();
    } catch (error) {
      setErrorMessage(error instanceof SyntaxError ? '无法读取项目 JSON，请检查文件格式。' : error.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function replace(data, id, options) {
    const target = session ? await session.replaceWorkspace(data, id, options) : (id ?? newWorkspaceId());
    setProposed(null);
    return target;
  }

  async function openImported(data, notice, options) {
    const id = await replace(data, undefined, options);
    setMessage(notice);
    onImported?.(notice, id, data);
  }

  function propose(document, diff = compareProject(document)) {
    setProposed({ document, diff });
    if (details.current) details.current.open = true;
    setErrorMessage('');
    setMessage('已生成版本差异报告');
  }

  function importFile(file) {
    if (!file) return;
    return run(async () => {
      setProposed(null);
      const zip = /\.zip$/i.test(file.name);
      if (file.size > PACKAGE_LIMIT) throw Error('素材包超过 16 MB');
      if (!zip && file.size > MAX_DOCUMENT_JSON_BYTES) throw Error('项目 JSON 超过安全上限。');
      const document = validateDocument(
        zip
          ? await (await import('./archiveReader.js')).readPackageDocument(new Uint8Array(await file.arrayBuffer()))
          : JSON.parse(await file.text())
      );
      const diff = compareProject(document);
      if (diff.length) return propose(document, diff);
      await openImported(restoreImported(document), '已作为独立草稿导入');
    });
  }

  function archiveAndContinue(migrate) {
    return run(async () => {
      const migrated = migrate ? migrateDocument(proposed.document) : null;
      await putArchive('archive-' + uuid(), proposed.document);
      setArchives(await listArchives());
      if (migrated) {
        await openImported(migrated, '已归档原始 JSON，并创建使用当前 registry revision 的独立迁移副本。', {
          releaseRecovery: true
        });
      } else {
        setProposed(null);
        setMessage('原始版本已按只读 JSON 归档；当前可编辑草稿未被覆盖。');
      }
    });
  }

  const fileInput = (
    <label className={asDialog ? 'wb-import-file' : undefined}>
      导入项目 JSON 或 ZIP
      <input
        type="file"
        disabled={busy || needsRecovery}
        accept=".json,.zip,application/json,application/zip"
        onChange={event => {
          const file = event.target.files[0];
          event.target.value = '';
          void importFile(file);
        }}
      />
    </label>
  );
  const importDetails = (
    <>
      {proposed && (
        <section className="wb-migration" aria-label="版本差异">
          <h3>版本差异</h3>
          <pre className="wb-diff">
            {proposed.diff.map(d => d.item + ' · ' + JSON.stringify(d.from) + ' → ' + JSON.stringify(d.to)).join('\n')}
          </pre>
          <div className="wb-row">
            <button type="button" disabled={busy} onClick={() => archiveAndContinue(false)}>
              只读归档原版并保留当前草稿
            </button>
            {proposed.document.schemaVersion === 1 && !needsRecovery && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(() => openImported(restoreImported(proposed.document), '已打开独立的原版 v1 草稿。'))
                }
              >
                打开原版 v1 草稿
              </button>
            )}
            <button type="button" disabled={busy} onClick={() => archiveAndContinue(true)}>
              迁移为新副本
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setProposed(null);
                setErrorMessage('');
                setMessage('已取消导入');
              }}
            >
              取消导入
            </button>
          </div>
        </section>
      )}
      {archives.length > 0 && (
        <details>
          <summary>只读原始版本归档 · {archives.length}</summary>
          <ul className="wb-asset-list">
            {archives.map(item => (
              <li key={item.id}>
                <span>
                  {item.name} · schema v{item.schemaVersion}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const original = await readArchive(item.id);
                      if (original === undefined) throw Error('归档不存在');
                      download(
                        (item.name || 'original') + '.json',
                        'application/json',
                        JSON.stringify(original, null, 2)
                      );
                    })
                  }
                >
                  下载原始 JSON
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {needsRecovery && (
        <div className="wb-row wb-recovery-pending">
          <p>这台设备有一份待恢复的本地草稿。可先检查或下载原始文件。</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => propose(validateDocument(JSON.parse(recovery))))}
          >
            检查原草稿与迁移选项
          </button>
          <button type="button" onClick={() => void run(() => download('recovery.json', 'application/json', recovery))}>
            下载未覆盖的原始草稿
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (window.confirm('放弃无法读取的原草稿，改为保存当前工作？'))
                void run(() => replace({ state, journal }, workspaceId, { releaseRecovery: true }));
            }}
          >
            启用新草稿
          </button>
        </div>
      )}
    </>
  );
  const feedback = (
    <>
      <p role="status" className="wb-action-status">
        {busy ? '正在处理项目…' : message}
      </p>
      {archiveError && (
        <p role="alert" className="wb-import-error">
          {archiveError}
        </p>
      )}
      {errorMessage && (
        <p role="alert" className="wb-import-error">
          {errorMessage}
        </p>
      )}
    </>
  );

  if (asDialog) {
    return (
      <>
        {!hideTrigger && (
          <button
            className="wb-import-trigger wb-with-icon"
            type="button"
            aria-haspopup="dialog"
            onClick={() => dialog.current.showModal()}
          >
            <FileUp size={16} aria-hidden="true" /> 导入项目
          </button>
        )}
        <dialog
          className="wb-import-dialog"
          aria-labelledby="wb-import-title"
          ref={dialog}
          onCancel={event => {
            if (lock.current) event.preventDefault();
          }}
          onClose={() => {
            setProposed(null);
            setMessage('');
            setErrorMessage('');
            onDialogClose?.();
          }}
        >
          <header className="wb-import-heading">
            <div>
              <h2 id="wb-import-title">导入项目</h2>
              <p>选择工作台导出的项目 JSON 或 ZIP 素材包。校验通过后会打开一份独立草稿。</p>
            </div>
            <button type="button" aria-label="关闭" disabled={busy} onClick={() => dialog.current.close()}>
              <X size={18} aria-hidden="true" />
            </button>
          </header>
          {fileInput}
          {importDetails}
          {feedback}
        </dialog>
      </>
    );
  }

  const availableDrafts = drafts.filter(draft => !draft.deletedAt);
  return (
    <>
      {state.schemaVersion === 1 && (
        <aside className="wb-row wb-legacy">
          <span>项目格式 v1</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(() => propose(JSON.parse(manifest(state, journal))))}
          >
            查看升级
          </button>
        </aside>
      )}
      <details ref={details} className="wb-recovery">
        <summary>本地草稿与恢复</summary>
        <div className="wb-row">
          <button
            type="button"
            className="wb-with-icon"
            disabled={busy || needsRecovery}
            onClick={() =>
              void run(async () => {
                await replace({ state: initial(), journal: [] });
                setMessage('已创建空白草稿');
              })
            }
          >
            <FolderPlus size={16} aria-hidden="true" /> 新建项目
          </button>
          <label>
            打开草稿
            <select
              disabled={busy || needsRecovery}
              value={availableDrafts.some(d => d.id === workspaceId) ? workspaceId : ''}
              onChange={event => {
                const id = event.target.value;
                void run(async () => {
                  await session.openDraft(id);
                  setMessage('已打开草稿');
                });
              }}
            >
              <option value="" disabled>
                请选择
              </option>
              {availableDrafts.map(d => (
                <option key={d.id} value={d.id}>
                  {d.name} · v{d.schemaVersion}
                </option>
              ))}
            </select>
          </label>
        </div>
        {importDetails}
        <div className="wb-row wb-recovery-actions">
          <button
            type="button"
            className="wb-with-icon"
            onClick={() => void run(() => download('project.json', 'application/json', manifest(state, journal)))}
          >
            <Download size={16} aria-hidden="true" /> 备份当前项目 JSON
          </button>
          {fileInput}
        </div>
        {feedback}
      </details>
    </>
  );
}
