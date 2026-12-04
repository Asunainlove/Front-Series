import { Redo2, Undo2 } from 'lucide-react';
import brandMark from '../../assets/front-series-mark.svg';
import GradientText from '../../content/TextAnimations/GradientText/GradientText.jsx';
import { STAGES } from './model.js';
import ProcessSteps from './ProcessSteps.jsx';

const colors = ['#d9f9a5', '#ffcaab', '#b5efdc'];
const galleryTitles = { 1: '组件画廊', 2: '动效画廊' };
const hints = [
  '给项目命名，选择它的用途。',
  '点选封面试用组件，或展开配置保存版本。',
  '挑选独立动效，装配时再与组件组合。',
  '拖动画布上的槽位，或在检查器中选择并调整。',
  '检查组件是否正常渲染，然后导出设计。'
];

export function WorkspaceHeader({ state, status, onVisit, headerAction, onHome }) {
  return (
    <>
      <header className="wb-nav">
        <a className="wb-brand" href="/asset-wizard" aria-label="Front-Series 设计工作台主页" onClick={event => {
          if (!onHome || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          void onHome();
        }}>
          <img className="wb-brand-mark" src={brandMark} alt="" width="32" height="32" />
          <span className="wb-brand-copy">
            <b>Front-Series</b>
            <small>DESIGN WORKBENCH</small>
          </span>
        </a>
        <div className="wb-nav-actions">
          <span
            className="wb-storage"
            role="status"
            data-saved={status === '已保存到此浏览器' || status === '已备份到本地草稿'}
          >
            {status}
          </span>
          {headerAction}
        </div>
      </header>
      <div className="wb-mast">
        <div className="wb-project-banner">
          <div className="wb-project-identity">
            <h1>
              <GradientText colors={colors} animationSpeed={14}>
                Front-Series
              </GradientText>
            </h1>
            <p>
              {state.project.name || '独立开发的前端设计工作台'}
              {state.project.type && <span> / {state.project.type}</span>}
            </p>
            <small className="wb-origin-note">
              独立开发 · 部分预览组件与动效采用{' '}
              <a href="https://github.com/DavidHDev/react-bits" target="_blank" rel="noreferrer">
                React Bits
              </a>{' '}
              并注明上游来源。
            </small>
          </div>
          <dl className="wb-counts" aria-label="项目内容">
            <div>
              <dt>组件资产</dt>
              <dd>{state.componentAssets.length}</dd>
            </div>
            <div>
              <dt>动效资产</dt>
              <dd>{state.animationAssets.length}</dd>
            </div>
            <div>
              <dt>页面</dt>
              <dd>{state.pages.length}</dd>
            </div>
          </dl>
        </div>
        <ProcessSteps stage={state.stage} unlocked={state.unlocked} onVisit={onVisit} />
      </div>
    </>
  );
}

export function StageHeading({ session, titleRef }) {
  const { state, journal, future, send } = session;
  const title = state.schemaVersion !== 1 && galleryTitles[state.stage];
  return (
    <div className="wb-heading">
      <div>
        <h2 id="wb-stage-title" tabIndex={-1} ref={titleRef}>{title || STAGES[state.stage]}</h2>
        <p>
          {state.schemaVersion === 1 && galleryTitles[state.stage]
            ? '比较本地候选，保存需要的资产。'
            : hints[state.stage]}
        </p>
      </div>
      <div className="wb-toolbar" aria-label="操作历史" role="group">
        <button
          type="button"
          aria-label="撤销"
          title="撤销"
          disabled={!journal.length}
          onClick={() => send({ type: 'undo' })}
        >
          <Undo2 size={16} aria-hidden="true" />
          <span>撤销</span>
        </button>
        <button
          type="button"
          aria-label="重做"
          title="重做"
          disabled={!future.length}
          onClick={() => send({ type: 'redo' })}
        >
          <Redo2 size={16} aria-hidden="true" />
          <span>重做</span>
        </button>
      </div>
    </div>
  );
}
