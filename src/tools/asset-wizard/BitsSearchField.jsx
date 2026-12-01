import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import SpotlightCard from '../../content/Components/SpotlightCard/SpotlightCard.jsx';
import './bitsSearchField.css';

const shortcutFields = new WeakMap();

function focusSearch(event) {
  if (event.defaultPrevented || event.repeat || event.isComposing || event.keyCode === 229) return;
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'k') return;
  const target = event.target;
  if (target.isContentEditable || target.closest?.('input, textarea, select, [role="textbox"], [role="combobox"]'))
    return;

  const doc = event.currentTarget;
  const dialog =
    target.closest?.('dialog[open], [role="dialog"], [aria-modal="true"]') ?? doc.querySelector('dialog:modal');
  for (const input of shortcutFields.get(doc)) {
    if ((dialog && !dialog.contains(input)) || input.closest('[hidden], [inert], [aria-hidden="true"]')) continue;
    input.focus();
    if (doc.activeElement === input) {
      event.preventDefault();
      return;
    }
  }
}

// A page may render a primary search and several embedded search assets.
function registerShortcut(input) {
  const doc = input.ownerDocument;
  if (!shortcutFields.has(doc)) {
    shortcutFields.set(doc, new Set());
    doc.addEventListener('keydown', focusSearch);
  }
  const fields = shortcutFields.get(doc);
  fields.add(input);
  return () => {
    fields.delete(input);
    if (!fields.size) {
      doc.removeEventListener('keydown', focusSearch);
      shortcutFields.delete(doc);
    }
  };
}

/**
 * @typedef {{ label: string, value: string, onChange: (nextValue: string) => void,
 *   placeholder?: string, shortcut?: boolean, landmarkLabel?: string, className?: string,
 *   name?: string, required?: boolean, ref?: import('react').Ref<HTMLInputElement> }} BitsSearchFieldProps
 */

/** @param {BitsSearchFieldProps} props */
export function BitsSearchField({
  label,
  value,
  onChange,
  placeholder = '',
  shortcut = false,
  landmarkLabel = label,
  className = '',
  name,
  required = false,
  ref
}) {
  const inputRef = useRef(null);
  const composing = useRef(false);
  const [compositionText, setCompositionText] = useState(null);
  const text = compositionText ?? value;

  useImperativeHandle(ref, () => inputRef.current, []);
  useEffect(() => {
    if (shortcut) return registerShortcut(inputRef.current);
  }, [shortcut]);

  function clear() {
    composing.current = false;
    setCompositionText(null);
    onChange('');
    inputRef.current?.focus();
  }

  function handleKey(event) {
    // The site-wide search dialog also listens for '/'. Keep it available as query text.
    if (event.key === '/') event.stopPropagation();
    if (event.key !== 'Escape') return;
    if (composing.current || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) {
      event.stopPropagation();
      return;
    }
    if (text && !event.defaultPrevented) {
      event.preventDefault();
      event.stopPropagation();
      clear();
    }
  }

  return (
    <SpotlightCard
      className={`bits-search-field ${className}`.trim()}
      role="search"
      aria-label={landmarkLabel}
      spotlightColor="var(--wb-accent, #c0ea96)"
      spotlightSize={145}
      intensity={0.13}
      proximity={0}
      flare={false}
    >
      <label className="bits-search-field__entry">
        <Search className="bits-search-field__icon" size={18} aria-hidden="true" />
        <input
          className="bits-search-field__input"
          ref={inputRef}
          type="search"
          aria-label={label}
          aria-keyshortcuts={shortcut ? 'Control+K Meta+K' : undefined}
          name={name}
          required={required}
          placeholder={placeholder}
          value={text}
          onCompositionStart={event => {
            composing.current = true;
            setCompositionText(event.currentTarget.value);
          }}
          onCompositionEnd={event => {
            composing.current = false;
            setCompositionText(null);
            const next = event.currentTarget.value;
            if (next !== value) onChange(next);
          }}
          onChange={event => {
            const next = event.currentTarget.value;
            if (composing.current || event.nativeEvent.isComposing) setCompositionText(next);
            else if (next !== value) onChange(next);
          }}
          onKeyDown={handleKey}
        />
        {shortcut && !text && (
          <kbd className="bits-search-field__hint" aria-hidden="true">
            Ctrl/⌘ K
          </kbd>
        )}
      </label>
      {text && (
        <button
          className="bits-search-field__clear"
          type="button"
          aria-label="清除搜索词"
          title="清除搜索词 (Esc)"
          onClick={clear}
        >
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </SpotlightCard>
  );
}

export default BitsSearchField;
