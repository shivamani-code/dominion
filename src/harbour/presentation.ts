import {closeDetail} from './closeup.ts';

// All four cosmetic stages share this query-only comparison switch.
// Callers in shared code must additionally require a live Harbour scene.
export const harbourPresentation=closeDetail&&new URLSearchParams(location.search).get('harbourPresentation')!=='0';

