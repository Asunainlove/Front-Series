import { uuid } from './uuid.js';

export const newWorkspaceId = () => 'wb-' + uuid();
export const validWorkspaceId = value => typeof value === 'string' && /^wb-[a-f0-9-]{36}$/.test(value);
