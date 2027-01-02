import { SafeAreaView } from 'react-native-safe-area-context';

import { ActivityPicker } from '@/components/activity-picker';
import { BackBar, Screen } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { useWebTitle } from '@/lib/web-title';

/** The what-to-do randomizer on its own, with the type filters open: where Today's card sends Filter by type. */
export default function ThingsToDoScreen() {
  const theme = useTheme();
  useWebTitle('What should we do?');
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <BackBar />
      <Screen>
        <ActivityPicker filters />
      </Screen>
    </SafeAreaView>
  );
}
