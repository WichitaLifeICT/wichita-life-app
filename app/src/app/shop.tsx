import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';

import { Brand } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { track } from '@/lib/analytics';
import { openLink } from '@/lib/links';
import { isShopHandle, SHOP_URL, shopProductUrl } from '@/lib/shop';

/**
 * /shop opens the Wichita Life shop, and /shop?product=<handle> one product: a push staff sent with
 * "When tapped, open: the shop" lands here. The shop is Shopify's site, so it opens in the in-app browser,
 * and closing it leaves you on Explore (where the shop row is). On the website it just goes to the shop.
 */
export default function Shop() {
  const theme = useTheme();
  const { product, from } = useLocalSearchParams<{ product?: string; from?: string }>();

  useEffect(() => {
    const handle = isShopHandle(product) ? product : undefined;
    const url = handle ? shopProductUrl(handle) : SHOP_URL;
    track('shop_opened', { from: from === 'push' ? 'push' : 'link', ...(handle ? { product: handle } : {}) });
    if (Platform.OS === 'web') {
      window.location.assign(url);
      return;
    }
    openLink(url).finally(() => router.replace('/explore'));
  }, [product, from]);

  return (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: theme.background }}>
      <ActivityIndicator color={Brand.blue} />
    </View>
  );
}
