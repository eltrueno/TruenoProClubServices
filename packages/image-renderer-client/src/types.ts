export type RenderType = 'player-achievement' | 'match-summary';

export interface RenderJob {
  type: RenderType;
  data: Record<string, unknown>;
}
