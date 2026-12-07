import { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';

export default function ExampleGallery({ examples, allExamples = examples, onOpen, onClear, standalone = false }) {
  const Title = standalone ? 'h1' : 'h2';
  const CardTitle = standalone ? 'h2' : 'h3';
  const [filter, setFilter] = useState('全部');
  const filters = ['全部', ...new Set(allExamples.map(example => example.projectType))];
  const visibleExamples = filter === '全部' ? examples : examples.filter(example => example.projectType === filter);
  function clearExampleFilters() {
    setFilter('全部');
    onClear?.();
  }
  return (
    <section className={`wb-examples${standalone ? ' is-standalone' : ''}`} aria-labelledby="wb-examples-title">
      <header className="wb-example-heading">
        <div>
          <Title id="wb-examples-title">装配示例</Title>
          <p>每次打开都会创建一份可编辑的本地草稿。</p>
        </div>
        {standalone && (
          <span role="status">
            {visibleExamples.length} / {allExamples.length} 个示例
          </span>
        )}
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
                  {example.projectType} <span aria-hidden="true">·</span> {example.pageCount} 页{' '}
                  <span aria-hidden="true">·</span> {example.assetCount} 项资产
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
          <button type="button" onClick={clearExampleFilters}>
            {filter === '全部' ? '清除搜索' : '清除搜索和筛选'}
          </button>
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
