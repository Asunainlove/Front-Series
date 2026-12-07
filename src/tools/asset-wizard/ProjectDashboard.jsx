import { useMemo, useRef, useState } from 'react';
import { ArrowUpRight, FileClock, FolderKanban, Grid2X2, LayoutTemplate, List, Plus, Trash2 } from 'lucide-react';
import brandMark from '../../assets/front-series-mark.svg';
import ExampleGallery from './ExampleGallery.jsx';
import ProjectShelfCard from './ProjectShelfCard.jsx';
import { filterProjects, indexProjects, searchTerms } from './projectShelfIndex.js';
import BitsSearchField from './BitsSearchField.jsx';
import './projectDashboard.css';

export default function ProjectDashboard({
  drafts = [],
  status = '',
  examples = [],
  onOpen,
  onCreate,
  onOpenExample,
  onDelete,
  onRestore,
  headerAction,
  importAction
}) {
  const [section, setSection] = useState('projects');
  const [query, setQuery] = useState('');
  const [exampleQuery, setExampleQuery] = useState('');
  const [view, setView] = useState('grid');
  const [notice, setNotice] = useState('');
  const searchInput = useRef(null);
  const shelf = useMemo(() => indexProjects(drafts), [drafts]);
  const filtered = useMemo(() => filterProjects(shelf[section], query), [shelf, section, query]);
  const hasProjectQuery = Boolean(query.trim());
  const browsingExamples = section === 'examples';
  const exampleTerms = searchTerms(exampleQuery);
  const matchingExamples =
    browsingExamples && exampleTerms.length
      ? examples.filter(example => {
          const text = [example.name, example.projectType, example.description].join(' ').toLocaleLowerCase();
          return exampleTerms.every(term => text.includes(term));
        })
      : examples;
  const exampleGallery = section === 'projects' && !hasProjectQuery && examples.length > 0 && (
    <ExampleGallery examples={examples} onOpen={onOpenExample} />
  );
  const startWithExamples = shelf.projects.length === 0 && Boolean(exampleGallery);

  function clearSearch() {
    if (browsingExamples) setExampleQuery('');
    else setQuery('');
    searchInput.current?.focus();
  }

  async function open(item) {
    try {
      await onOpen(item.id);
    } catch (error) {
      setNotice(error.message || '打开项目失败，请稍后重试。');
    }
  }

  async function moveToTrash(item) {
    const name = item.name || '未命名项目';
    if (!window.confirm(`将「${name}」移入已删除？你之后仍可恢复。`)) return;
    try {
      await onDelete(item.id);
      setNotice(`「${name}」已移入已删除。`);
    } catch (error) {
      setNotice(error.message || '无法移动这个项目。');
    }
  }

  async function restore(item) {
    try {
      await onRestore(item.id);
      setNotice(`「${item.name || '未命名项目'}」已恢复。`);
    } catch (error) {
      setNotice(error.message || '无法恢复这个项目。');
    }
  }

  return (
    <main className="wb wb-dashboard-shell">
      <header className="wb-nav wb-dashboard-nav">
        <a className="wb-brand" href="/asset-wizard" aria-label="Front-Series 项目主页">
          <img className="wb-brand-mark" src={brandMark} alt="" width="32" height="32" />
          <span className="wb-brand-copy">
            <b>Front-Series</b>
            <small>DESIGN WORKBENCH</small>
          </span>
        </a>
        <div className="wb-dashboard-nav-actions">
          <span className="wb-local-status" role="status">
            <i /> {status || '本地工作区'}
          </span>
          {headerAction}
        </div>
      </header>

      <div className="wb-dashboard-layout">
        <aside className="wb-project-sidebar" aria-label="项目导航">
          <BitsSearchField
            ref={searchInput}
            className="wb-project-search"
            label={browsingExamples ? '搜索示例' : '搜索项目'}
            placeholder={browsingExamples ? '搜索示例…' : '搜索名称或类型…'}
            value={browsingExamples ? exampleQuery : query}
            onChange={browsingExamples ? setExampleQuery : setQuery}
            shortcut
          />
          <p className="wb-sidebar-label">工作区</p>
          <nav className="wb-project-nav" aria-label="项目分类">
            <button
              type="button"
              aria-current={section === 'projects' ? 'page' : undefined}
              onClick={() => setSection('projects')}
            >
              <FolderKanban size={17} aria-hidden="true" />
              <span>项目</span>
              <b>{shelf.projects.length}</b>
            </button>
            <button
              type="button"
              aria-current={section === 'drafts' ? 'page' : undefined}
              onClick={() => setSection('drafts')}
            >
              <FileClock size={17} aria-hidden="true" />
              <span>草稿</span>
              <b>{shelf.drafts.length}</b>
            </button>
            {examples.length > 0 && (
              <button
                type="button"
                aria-current={browsingExamples ? 'page' : undefined}
                onClick={() => setSection('examples')}
              >
                <LayoutTemplate size={17} aria-hidden="true" />
                <span>装配示例</span>
              </button>
            )}
          </nav>
          <p className="wb-sidebar-label wb-sidebar-label-secondary">本地保存</p>
          <div className="wb-sidebar-note">
            <span className="wb-sidebar-note-mark">
              <img src={brandMark} alt="" />
            </span>
            <span>
              <b>仅此设备</b>
              <small>草稿保存在本机浏览器</small>
            </span>
          </div>
          <div className="wb-sidebar-spacer" />
          <a
            className="wb-sidebar-source"
            href="https://github.com/DavidHDev/react-bits"
            target="_blank"
            rel="noreferrer"
          >
            部分素材来自 React Bits <ArrowUpRight size={14} aria-hidden="true" />
          </a>
        </aside>

        {browsingExamples ? (
          <div className="wb-dashboard-main">
            <ExampleGallery
              examples={matchingExamples}
              allExamples={examples}
              onOpen={onOpenExample}
              onClear={clearSearch}
              standalone
            />
          </div>
        ) : (
          <section className="wb-dashboard-main" aria-label="个人项目">
            <div className="wb-dashboard-topbar">
              <h1>{section === 'trash' ? '已删除' : section === 'drafts' ? '草稿' : '我的项目'}</h1>
              <div className="wb-dashboard-actions">
                <div className="wb-view-toggle" role="group" aria-label="项目显示方式">
                  <button
                    type="button"
                    aria-pressed={view === 'list'}
                    aria-label="列表视图"
                    onClick={() => setView('list')}
                  >
                    <List size={17} />
                  </button>
                  <button
                    type="button"
                    aria-pressed={view === 'grid'}
                    aria-label="网格视图"
                    onClick={() => setView('grid')}
                  >
                    <Grid2X2 size={17} />
                  </button>
                </div>
                <button
                  className="wb-primary wb-new-project"
                  type="button"
                  aria-label="新建项目"
                  title="新建项目"
                  onClick={onCreate}
                >
                  <Plus size={17} /> <span>新建项目</span>
                </button>
              </div>
            </div>

            <div className="wb-dashboard-tabs">
              <button
                type="button"
                aria-current={section !== 'trash' ? 'page' : undefined}
                onClick={() => setSection(section === 'drafts' ? 'drafts' : 'projects')}
              >
                最近
              </button>
              <button
                type="button"
                aria-current={section === 'trash' ? 'page' : undefined}
                onClick={() => setSection('trash')}
              >
                <Trash2 size={14} /> 已删除 <span>{shelf.trash.length}</span>
              </button>
              {importAction}
            </div>

            <div className="wb-dashboard-section-heading">
              <div>
                <h2>{section === 'trash' ? '已删除的项目' : section === 'drafts' ? '继续你的草稿' : '最近打开'}</h2>
                <p>{section === 'trash' ? '移入已删除的项目可随时恢复。' : '每个项目都会自动保存在这台设备上。'}</p>
              </div>
              <span className="wb-project-total">{filtered.length} 个项目</span>
            </div>

            {startWithExamples && exampleGallery}
            {filtered.length ? (
              <div className={`wb-project-grid ${view === 'list' ? 'is-list' : ''}`}>
                {filtered.map(({ project }, index) => (
                  <ProjectShelfCard
                    key={project.id}
                    item={project}
                    index={index}
                    onOpen={open}
                    onDelete={moveToTrash}
                    onRestore={restore}
                  />
                ))}
              </div>
            ) : (
              <div className={`wb-dashboard-empty${startWithExamples ? ' is-starter' : ''}`}>
                {!startWithExamples && (
                  <span className="wb-empty-icon">
                    <FolderKanban size={23} />
                  </span>
                )}
                <h3>
                  {hasProjectQuery
                    ? '没有匹配的项目'
                    : section === 'trash'
                      ? '这里还没有已删除的项目'
                      : section === 'drafts'
                        ? '还没有草稿'
                        : startWithExamples
                          ? '从空白项目开始'
                          : '从一个新项目开始'}
                </h3>
                <p>
                  {hasProjectQuery
                    ? '试试其他项目名称或类型，也可以组合多个关键词。'
                    : section === 'trash'
                      ? '移入已删除的项目会显示在这里。'
                      : startWithExamples
                        ? '按自己的需求选择组件、编排页面。'
                        : '新建工作区后，组件选择、页面布局和装配进度会保存在这里。'}
                </p>
                {!hasProjectQuery && section !== 'trash' && (
                  <button className="wb-primary" type="button" onClick={onCreate}>
                    <Plus size={16} />
                    {startWithExamples ? ' 新建空白项目' : ' 新建项目'}
                  </button>
                )}
                {hasProjectQuery && (
                  <button type="button" onClick={clearSearch}>
                    清除搜索
                  </button>
                )}
              </div>
            )}
            <p className="wb-dashboard-notice" role="status">
              {notice}
            </p>
            {shelf.projects.length > 0 && !startWithExamples && exampleGallery}
          </section>
        )}
      </div>
    </main>
  );
}
