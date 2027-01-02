import { SafeAreaView } from 'react-native-safe-area-context';

import { EatPicker } from '@/components/eat-picker';
import { BackBar, Screen } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { useWebTitle } from '@/lib/web-title';

/** Where should I eat? on its own, with the food filters open: where Today's card sends Filter by food. */
export default function EatScreen() {
  const theme = useTheme();
  useWebTitle('Where should I eat?');
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <BackBar />
      <Screen>
        <EatPicker filters />
      </Screen>
    </SafeAreaView>
  );
}
