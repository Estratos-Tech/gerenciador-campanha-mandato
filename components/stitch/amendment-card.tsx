import type { ComponentProps } from 'react';
import { AmendmentResultCard } from '../../app/amendment-result-card';
import './amendment-card.css';

export type StitchAmendmentCardProps = Omit<ComponentProps<typeof AmendmentResultCard>, 'stitchLayout' | 'collapsible'>;

/** Canonical complete card: identity, metrics, actions, disclosures and operations table. */
export function StitchAmendmentCard(props: StitchAmendmentCardProps) {
  return <AmendmentResultCard {...props} stitchLayout collapsible />;
}
