import { Icon } from './Icon';

/** Existing five-point difficulty. The official icon set has no hollow-star glyph. */
export function DifficultyStars({ value }: { value: number }) {
  return <>
    {Array.from({ length: value }, (_, i) => <Icon key={i} name="favorite" />)}
    <span class="star-scale" aria-hidden="true"> / 5</span>
  </>;
}
