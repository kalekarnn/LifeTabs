import { TrendingUp } from 'lucide-react';
import { DiscoveryCard, type SpecializedDiscoveryCardProps } from './DiscoveryCard';

export function TrendingTopicCard(props: SpecializedDiscoveryCardProps) {
  return (
    <div className="relative">
      <TrendingUp
        className="w-3.5 h-3.5 text-emerald-400/70 absolute right-4 top-4 pointer-events-none hidden"
        aria-hidden="true"
      />
      <DiscoveryCard {...props} />
    </div>
  );
}
