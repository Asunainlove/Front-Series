import { Clock3, RotateCcw, Trash2 } from 'lucide-react';
import { STAGES } from './workbenchConstants.js';

let shortDate;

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
  shortDate ??= new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' });
  return shortDate.format(time);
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

export default function ProjectShelfCard({ item, index, onOpen, onDelete, onRestore }) {
  const complete = item.stage >= STAGES.length - 1;
  return (
    <article className="wb-project-card">
      <button
        className="wb-project-open"
        type="button"
        onClick={() => void onOpen(item)}
        disabled={Boolean(item.deletedAt)}
      >
        <ProjectCover index={index} />
        <span className="wb-project-card-details">
          <span className="wb-card-title-row">
            <span className="wb-project-card-title" title={item.name || '未命名项目'}>
              {item.name || '未命名项目'}
            </span>
            {!item.deletedAt && (
              <span className={`wb-project-state ${complete ? 'is-ready' : ''}`}>{complete ? '已完成' : '草稿'}</span>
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
          <button type="button" onClick={() => void onRestore(item)}>
            <RotateCcw size={14} /> 恢复
          </button>
        ) : (
          <button type="button" aria-label={`删除 ${item.name || '未命名项目'}`} onClick={() => void onDelete(item)}>
            <Trash2 size={14} /> 移入已删除
          </button>
        )}
      </div>
    </article>
  );
}
