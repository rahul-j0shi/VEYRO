import { defineConnector } from '../../src/connectors/define.mjs';
import descriptor from './descriptor.mjs';
import adapter from './adapter.mjs';

export default defineConnector({ descriptor, adapter, base: import.meta.url });
