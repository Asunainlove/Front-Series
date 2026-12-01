import { Check } from 'lucide-react';
import { useId, useState } from 'react';
import { warmCandidates } from './catalog.js';
import { projectTypeOptions } from './projectTypes.js';

export default function ProjectSetup({ project, send }) {
  const [name, setName] = useState(project.name);
  const [type, setType] = useState(project.type);
  const typeId = useId();
  const types = projectTypeOptions(project.type);
  function chooseType(next) {
    setType(next);
    void warmCandidates('component');
  }
  return (
    <form
      className="wb-setup"
      onSubmit={e => {
        e.preventDefault();
        send({ type: 'start', name, projectType: type });
      }}
    >
      <label className="wb-project-name">
        项目名称
        <input
          required
          maxLength="120"
          placeholder="例如：工作室作品集"
          value={name}
          onChange={e => setName(e.target.value)}
        />
      </label>
      <fieldset className="wb-project-types">
        <legend>项目类型</legend>
        <div className="wb-project-type-grid">
          {types.map(([value, description, Icon], index) => {
            const id = `${typeId}-${index}`;
            return (
              <label key={value} className="wb-project-type-card">
                <input
                  type="radio"
                  name="projectType"
                  value={value}
                  required
                  checked={type === value}
                  aria-label={`选择项目类型：${value}`}
                  aria-describedby={`${id}-description`}
                  onChange={() => chooseType(value)}
                />
                <Icon size={18} aria-hidden="true" />
                <span className="wb-project-type-copy">
                  <b id={`${id}-name`}>{value}</b>
                  <small id={`${id}-description`}>{description}</small>
                </span>
                <Check className="wb-project-type-check" size={15} aria-hidden="true" />
              </label>
            );
          })}
        </div>
      </fieldset>
      <button className="wb-primary" disabled={!name.trim() || !type}>
        进入组件选择 →
      </button>
    </form>
  );
}
