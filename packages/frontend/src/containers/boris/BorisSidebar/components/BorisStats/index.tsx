import { BorisUsageStats } from '~/types/boris';

import { BorisStatsBackend } from './components/BorisStatsBackend';
import { BorisStatsGit } from './components/BorisStatsGit';

interface Props {
  stats: BorisUsageStats;
  isLoading: boolean;
}

const BorisStats = ({ stats, isLoading }: Props) => {
  return (
    <>
      <BorisStatsBackend stats={stats.backend} isLoading={isLoading} />
      <BorisStatsGit issues={stats.issues} isLoading={isLoading} />
    </>
  );
};

export { BorisStats };
