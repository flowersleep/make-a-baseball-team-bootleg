/** Steam entry: no provider, SDK, model endpoint, network operation, or credential access. */
import type { NewsItem } from '../../league/news';
import type { ProviderId, StoryModel, StoryOutcome } from '../types';
import type { RewriteSettings } from '../writer';

export const PROVIDERS = Object.freeze({}) as Record<ProviderId, StoryModel>;
export async function rewrite(_item: NewsItem, _settings: RewriteSettings): Promise<StoryOutcome> {
  return { ok: false, error: 'unknown', message: '이 배포판은 게임 안의 기사 템플릿을 사용합니다.' };
}
