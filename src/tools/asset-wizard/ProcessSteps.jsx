import { Check } from 'lucide-react';
import { STAGES } from './model.js';

const compactLabels = ['设置', '组件', '动效', '布局', '交付'];

export default function ProcessSteps({ stage, unlocked, onVisit }) {
  return (
    <nav aria-label="主流程">
      <ol className="wb-steps">
        {STAGES.map((label, i) => {
          const current = stage === i;
          const done = unlocked > i;
          const available = i <= unlocked;
          return (
            <li key={label} data-status={current ? 'current' : done ? 'done' : available ? 'available' : 'pending'}>
              <button
                type="button"
                aria-label={label}
                title={label}
                aria-current={current ? 'step' : undefined}
                disabled={!available}
                onClick={() => {
                  if (!current) onVisit(i);
                }}
              >
                <span className="wb-step-index" aria-hidden="true">
                  {done && !current ? <Check size={14} /> : String(i + 1).padStart(2, '0')}
                </span>
                <span className="wb-step-label">{label}</span>
                <span className="wb-step-short" aria-hidden="true">{compactLabels[i]}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
