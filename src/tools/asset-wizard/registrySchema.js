// The browser and the metadata generator share the tuple layout. Only non-default labels use an extra slot.
const types = ['text', 'number', 'boolean', 'select', 'color'];

export function compactSchema(schema) {
  return { ...schema, fields: schema.fields.map(field => {
    const type = types.indexOf(field.type);
    if (type < 0) throw Error('未知的 registry schema 字段类型 ' + field.type);
    const tuple = [field.key, type, field.initial];
    if (field.type === 'number') tuple.push(field.min, field.max, field.step);
    if (field.type === 'select') tuple.push(field.options);
    if (field.label !== field.key) tuple.push(field.label);
    return tuple;
  }) };
}

export function expandSchema(schema) {
  if (!schema || !Array.isArray(schema.fields)) return schema;
  return { ...schema, fields: schema.fields.map(([key, typeId, initial, ...extra]) => {
    const type = types[typeId];
    if (!type) throw Error('未知的 registry schema 字段类型 ' + typeId);
    const field = { key, label: key, type, initial };
    if (type === 'number') [field.min, field.max, field.step] = extra.splice(0, 3);
    if (type === 'select') field.options = [...extra.shift()];
    if (extra.length) [field.label] = extra;
    return field;
  }) };
}
