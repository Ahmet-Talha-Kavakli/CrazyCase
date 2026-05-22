export type { CaseConfig, CaseOpeningInput, CaseOpeningResult, SkinPoolItem } from './types';
export { caseRoll } from './mapper';
export { CaseOpeningEngine, InMemoryCaseRegistry, type CaseRegistry } from './engine';
export { SEED_CASES, SEED_CASES_BY_ID, SEED_CASES_BY_SLUG } from './cases';
export const gameType = 'case-opening';
