import { useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Clock3, FileClock, FolderKanban, Grid2X2, LayoutTemplate, List, Plus, RotateCcw, Trash2 } from 'lucide-react';
import brandMark from '../../assets/front-series-mark.svg';
import { STAGES } from './workbenchConstants.js';
import BitsSearchField from './BitsSearchField.jsx';
import './projectDashboard.css';

function savedLabel(value) {
  const time = typeof value === 'number' ? value : Date.parse(value || '');
  if (!Number.isFinite(time) || time <= 0) return '本地草稿';
  const minutes = Math.max(0, Math.floor((Date.now() - time) / 60_000));
  if (minutes < 1) return '刚刚保存';
  if (minutes < 60) return `${minutes} 分钟前保存`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前保存`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} 天前保存`;
  return new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' }).format(time);
}

function ProjectCover({ index }) {
  const scenes = ['editor', 'landing', 'library', 'canvas'];
  const scene = scenes[index % scenes.length];

  return (
    <span className={`wb-project-cover wb-cover-tone-${index % 4}`} aria-hidden="true">
      <span className={`wb-cover-window wb-cover-scene-${scene}`}>
        <span className="wb-cover-chrome">
          <i />
          <i />
          <i />
          <b />
        </span>
        <span className="wb-cover-workspace">
          <span className="wb-cover-rail">
            <i />
            <i />
            <i />
            <i />
          </span>
          <span className="wb-cover-page">
            <span className="wb-cover-heading">
              <i />
              <i />
            </span>
            <span className="wb-cover-feature">
              <i />
              <i />
              <i />
            </span>
            <span className="wb-cover-modules">
              <i />
              <i />
              <i />
            </span>
          </span>
        </span>
      </span>
    </span>
  );
}

function ProjectProgress({ stage }) {
  const current = Math.max(0, Math.min(STAGES.length - 1, Number(stage) || 0));
  return (
    <span
      className="wb-project-progress"
      role="progressbar"
      aria-valuemin="0"
      aria-valuemax={STAGES.length - 1}
      aria-valuenow={current}
      aria-label={`项目进度：${STAGES[current]}`}
    >
      {STAGES.map((label, index) => (
        <i
          key={label}
          data-state={index < current ? 'done' : index === current ? 'current' : 'pending'}
          title={label}
        />
      ))}
    </span>
  );
}

function ExampleGallery({ examples, allExamples = examples, onOpen, onClear, standalone = false }) {
  const Title = standalone ? 'h1' : 'h2';
  const CardTitle = standalone ? 'h2' : 'h3';
  const [filter, setFilter] = useState('全部');
  const filters = ['全部', ...new Set(allExamples.map(example => example.projectType))];
  const visibleExamples = filter === '全部' ? examples : examples.filter(example => example.projectType === filter);
  function clearExampleFilters() {
    setFilter('全部');
    onClear();
  }
  return (
    <section className={`wb-examples${standalone ? ' is-standalone' : ''}`} aria-labelledby="wb-examples-title">
      <header className="wb-example-heading">
        <div>
          <Title id="wb-examples-title">装配示例</Title>
          <p>每次打开都会创建一份可编辑的本地草稿。</p>
        </div>
        {standalone && <span role="status">{visibleExamples.length} / {allExamples.length} 个示例</span>}
      </header>
      {standalone && (
        <div className="wb-example-filters" role="group" aria-label="按项目类型筛选">
          <span>浏览方式</span>
          {filters.map(value => (
            <button
              key={value}
              className="wb-example-filter"
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {value}
            </button>
          ))}
        </div>
      )}
      {visibleExamples.length ? (
        <div className="wb-example-grid">
          {visibleExamples.map(example => (
            <article key={example.id} className={`wb-example wb-example--${example.id}`}>
              <div className="wb-example-visual">
                <img
                  className="wb-example-cover"
                  src={`${import.meta.env.BASE_URL}assets/workbench/${example.cover}`}
                  width="660"
                  height="330"
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
              </div>
              <div className="wb-example-copy">
                <p className="wb-example-meta">
                  {example.projectType} <span aria-hidden="true">·</span> {example.pageCount} 页 <span aria-hidden="true">·</span> {example.assetCount} 项资产
                </p>
                <CardTitle className="wb-example-title">{example.name}</CardTitle>
                <p>{example.description}</p>
              </div>
              <button className="wb-example-button" type="button" onClick={() => onOpen(example)}>
                {example.openLabel}
                <ArrowUpRight size={15} aria-hidden="true" />
              </button>
            </article>
          ))}
        </div>
      ) : (
        <div className="wb-dashboard-empty">
          <h2>没有匹配的示例</h2>
          <button type="button" onClick={clearExampleFilters}>{filter === '全部' ? '清除搜索' : '清除搜索和筛选'}</button>
        </div>
      )}
      {standalone && (
        <section className="wb-example-flow" aria-labelledby="wb-example-flow-title">
          <header>
            <div>
              <p className="wb-example-flow-kicker">从灵感到交付</p>
              <h2 id="wb-example-flow-title">示例会带你走完一遍工作流</h2>
            </div>
            <p>打开的是新草稿，不会改动原示例。</p>
          </header>
          <ol aria-label="从示例到交付的三个步骤">
            <li>
              <span aria-hidden="true">01</span>
              <div>
                <h3>检查素材</h3>
                <p>比较真实组件预览，保存需要的组件与动效。</p>
              </div>
            </li>
            <li>
              <span aria-hidden="true">02</span>
              <div>
                <h3>安排页面</h3>
                <p>添加语义槽位，为桌面、平板和手机调整布局。</p>
              </div>
            </li>
            <li>
              <span aria-hidden="true">03</span>
              <div>
                <h3>绑定并交付</h3>
                <p>明确绑定实现，在最终预览确认后导出 React 项目。</p>
              </div>
            </li>
          </ol>
        </section>
      )}
    </section>
  );
}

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
  const { active, deleted } = useMemo(
    () => ({
      active: drafts.filter(item => !item.deletedAt),
      deleted: drafts.filter(item => item.deletedAt)
    }),
    [drafts]
  );
  const filtered = useMemo(() => {
    const source =
      section === 'trash' ? deleted : section === 'drafts' ? active.filter(item => item.stage < 4) : active;
    const terms = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
    return source
      .filter(item => {
        const searchable = [item.name, item.projectType].filter(Boolean).join(' ').toLocaleLowerCase();
        return terms.every(term => searchable.includes(term));
      })
      .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
  }, [active, deleted, query, section]);
  const browsingExamples = section === 'examples';
  const exampleTerms = exampleQuery.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const matchingExamples = browsingExamples ? examples.filter(example => {
    const text = [example.name, example.projectType, example.description].join(' ').toLocaleLowerCase();
    return exampleTerms.every(term => text.includes(term));
  }) : examples;
  const exampleGallery = section === 'projects' && !query.trim() && examples.length > 0 && (
    <ExampleGallery examples={examples} onOpen={onOpenExample} />
  );
  const startWithExamples = section === 'projects' && !query.trim() && active.length === 0 && Boolean(exampleGallery);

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
            <i /> {status === '已保存到此浏览器' ? '已保存到此浏览器' : '本地工作区'}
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
              <b>{active.length}</b>
            </button>
            <button
              type="button"
              aria-current={section === 'drafts' ? 'page' : undefined}
              onClick={() => setSection('drafts')}
            >
              <FileClock size={17} aria-hidden="true" />
              <span>草稿</span>
              <b>{active.filter(item => item.stage < 4).length}</b>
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

        <section className="wb-dashboard-main" aria-label="个人项目" hidden={browsingExamples}>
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
              <Trash2 size={14} /> 已删除 <span>{deleted.length}</span>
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
              {filtered.map((item, index) => (
                <article className="wb-project-card" key={item.id}>
                  <button
                    className="wb-project-open"
                    type="button"
                    onClick={() => void open(item)}
                    disabled={Boolean(item.deletedAt)}
                  >
                    <ProjectCover index={index} />
                    <span className="wb-project-card-details">
                      <span className="wb-card-title-row">
                        <span className="wb-project-card-title" title={item.name || '未命名项目'}>
                          {item.name || '未命名项目'}
                        </span>
                        {!item.deletedAt && (
                          <span className={`wb-project-state ${item.stage >= 4 ? 'is-ready' : ''}`}>
                            {item.stage >= 4 ? '已完成' : '草稿'}
                          </span>
                        )}
                      </span>
                      <span className="wb-project-card-meta">
                        <Clock3 size={13} aria-hidden="true" />
                        <span>{savedLabel(item.updatedAt)}</span>
                        {item.projectType && <span className="wb-project-type-tag">{item.projectType}</span>}
                        {STAGES[item.stage] && <span>· {STAGES[item.stage]}</span>}
                      </span>
                      <ProjectProgress stage={item.stage} />
                    </span>
                  </button>
                  <div className="wb-project-card-actions">
                    {item.deletedAt ? (
                      <button type="button" onClick={() => void restore(item)}>
                        <RotateCcw size={14} /> 恢复
                      </button>
                    ) : (
                      <button
                        type="button"
                        aria-label={`删除 ${item.name || '未命名项目'}`}
                        onClick={() => void moveToTrash(item)}
                      >
                        <Trash2 size={14} /> 移入已删除
                      </button>
                    )}
                  </div>
                </article>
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
                {query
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
                {query
                  ? '试试其他项目名称或类型，也可以组合多个关键词。'
                  : section === 'trash'
                    ? '移入已删除的项目会显示在这里。'
                    : startWithExamples
                      ? '按自己的需求选择组件、编排页面。'
                      : '新建工作区后，组件选择、页面布局和装配进度会保存在这里。'}
              </p>
              {!query && section !== 'trash' && (
                <button className="wb-primary" type="button" onClick={onCreate}>
                  <Plus size={16} />
                  {startWithExamples ? ' 新建空白项目' : ' 新建项目'}
                </button>
              )}
              {query && (
                <button type="button" onClick={clearSearch}>
                  清除搜索
                </button>
              )}
            </div>
          )}
          <p className="wb-dashboard-notice" role="status">
            {notice}
          </p>
          {active.length > 0 && !startWithExamples && exampleGallery}
        </section>
        {browsingExamples && (
          <div className="wb-dashboard-main">
            <ExampleGallery examples={matchingExamples} allExamples={examples} onOpen={onOpenExample} onClear={clearSearch} standalone />
          </div>
        )}
      </div>
    </main>
  );
}
