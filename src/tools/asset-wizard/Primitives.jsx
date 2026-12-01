import { useContext, useState } from 'react';
import BitsSearchField from './BitsSearchField.jsx';
import { PageSearchContext } from './PageSearchContext.js';

function Form({ subscribe, value }) {
  const [message, setMessage] = useState('');
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const pageSearch = useContext(PageSearchContext);
  const matches = submitted && pageSearch
    ? pageSearch.pages.filter(page => [page.name, ...page.slots.map(slot => slot.name)].some(text => text.toLocaleLowerCase().includes(submitted.toLocaleLowerCase())))
    : [];
  function changeQuery(next) {
    setQuery(next);
    setSubmitted('');
    setMessage('');
  }
  return (
    <form
      className="wb-native-form"
      onSubmit={e => {
        e.preventDefault();
        const input = e.currentTarget.elements.entry.value.trim();
        if (!subscribe && pageSearch) setSubmitted(input);
        else setMessage(input ? (subscribe ? '预览：未发送订阅请求' : `预览搜索：${input}`) : '');
      }}
    >
      {subscribe ? <input
        name="entry"
        type="email"
        required
        aria-label="电子邮箱"
        placeholder="name@example.com"
      /> : <BitsSearchField label="搜索内容" value={query} onChange={changeQuery} name="entry" required placeholder={value} />}
      <button>{subscribe ? value : '搜索'}</button>
      <small aria-live="polite">{message}</small>
      {submitted && pageSearch && (
        <div className="wb-search-results" aria-label="页面搜索结果" role="region">
          <small role="status">{matches.length ? `找到 ${matches.length} 个页面` : '没有匹配的页面'}</small>
          {matches.map(page => <button key={page.id} type="button" onClick={() => pageSearch.openPage(page.id)}>{page.name}</button>)}
        </div>
      )}
    </form>
  );
}
export function Primitive({ asset }) {
  if (asset.sourceId === 'local/heading') return <h2 className="wb-native-title">{asset.props.text}</h2>;
  if (asset.sourceId === 'local/search') return <Form value={asset.props.placeholder} />;
  if (asset.sourceId === 'local/subscribe') return <Form subscribe value={asset.props.buttonText} />;
  return null;
}
export function Motion({ asset, children }) {
  return (
    <div
      className={asset.sourceId === 'local/fade' ? 'wb-motion-fade' : 'wb-motion-rise'}
      style={{ animationDuration: `${asset.props.durationMs}ms` }}
    >
      {children}
    </div>
  );
}
