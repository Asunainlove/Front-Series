// Both components discard scalar React children. Their items prop carries the editor's saved text.
export function withAuthoredContent(sourceId, props) {
  if (typeof props?.children !== 'string') return props;
  if (sourceId === 'Components/CardSwap' && props.children.trim())
    return { ...props, items: [{ title: props.children }] };
  if (sourceId === 'Components/Folder') return { ...props, items: [props.children] };
  return props;
}
