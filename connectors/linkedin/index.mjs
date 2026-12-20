import { defineConnector } from '../../src/connectors/define.mjs';
import descriptor from './descriptor.mjs';

// Every flow is a playbook Claude runs in the user's signed-in Chrome; there is no code adapter.
export default defineConnector({ descriptor, base: import.meta.url });
